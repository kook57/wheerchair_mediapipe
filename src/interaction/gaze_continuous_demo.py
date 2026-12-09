"""初建的连续驾驶、后退和急停演示，默认使用屏幕模拟。

main() 用共用摄像头与 MediaPipe 模块读取 BGR 帧和人脸关键点，
GazeBlinkDetector.update() 产生状态与可选动作，WheelchairLink 处理协议，
show_status() 绘制当前状态。低电、丢脸和急停的判断保留在各自的处理层。
"""

import argparse
from collections import deque
from dataclasses import dataclass
from pathlib import Path
import math
import sys
import time

import cv2
import numpy as np
from PIL import Image, ImageDraw

# 本项目各脚本独立运行（没有包结构），把 src/ 加进搜索路径以引入硬件接口
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from camera.video_input import open_camera
from common.paths import FACE_MODEL
from common.preview_ui import chinese_font, pressed_key, window_is_alive
from hardware.serial_link import WheelchairLink
from vision.eye_geometry import LEFT_CORNERS, LEFT_EYE, LEFT_IRIS, RIGHT_CORNERS, RIGHT_EYE, RIGHT_IRIS
from vision.mediapipe_video import create_face_landmarker, read_face_frame

# ---- 运行参数 ----
CAMERA_INDEX = 0                                     # 【已核实 2026-12-01】0 号可开（640x480），1~3 号打不开
WIDTH, HEIGHT = 960, 540
CALIBRATION_SECONDS = 3.0                            # 校准时长：这段时间请看屏幕正中间
CALIBRATION_MIN_SAMPLES = 10                         # 样本下限：帧率过低时样本太少，标尺不可靠
# 【只对 confirm 模式生效】下列两个参数是旧"归一化偏移分区"判定的遗留，
# DRIVE_MODE == "continuous"（当前默认）时**完全不会被读取**，调它不会有任何效果。
# 连续模式请改下面的 TURN_ANGLE_DEG / DEADZONE_DEG。
SIDE_THRESHOLD = 0.075                               # 虹膜偏移超过它才算"看左/看右"（仅 confirm 模式）
SELECT_STABLE_SECONDS = 0.06                         # 方向稳定多久才动作
                                                     # 实测摄像头只有 15fps（67ms/帧），这里再大就等于白扔一整帧

# ---- 驾驶模式（【修订 2026-12-01】按使用反馈重做）----
# "continuous" = 注视即行驶：方向稳定就立刻下发，转向不需要眨眼；
#                眼球看回正前方时，眨眼才当作 启动/停止 的开关。
# "confirm"    = 原逻辑：每次换方向都要 稳定 + 眨一次眼 才算数。
DRIVE_MODE = "continuous"
# 连续模式启动时先处于"已停车"，眨一次眼才开始行驶（防止一校准完车就自己动）。
REQUIRE_START_BLINK = True

# ---- 角度制转向判定 ----
# 用"视线相对正前方的偏转角(度)"判方向，比归一化偏移直观、好调。
# 眼球部分：虹膜在眼角之间的归一化位置 × 系数换算成度。
#   眼角宽约 30mm、眼球半径约 12mm → 虹膜挪 1mm ≈ 4.8°，归一化 1.0 ≈ 145°
EYE_OFFSET_TO_DEG = 145.0
# 头部部分：转头时眼珠会回中，只看虹膜会漏判，把头偏也折算成度补上。
HEAD_YAW_TO_DEG = 90.0
HEAD_YAW_WEIGHT = 0.6        # 头部权重：0=只看眼球；1=全信头部
# 【调整 2026-12-02 按实机反馈】原来 15/8，用户反馈"稍微偏一点就转"，正前方容错区太窄。
# 改为 22/12（温和档）：稍微瞟一眼不再触发转向，但真正转头看侧面仍然能转。
# 回差仍保留 10° 宽度 —— 比原来的 7° 更宽，方向在边界附近更不容易来回跳。
TURN_ANGLE_DEG = 22.0        # 偏转超过它 → 进入转向
DEADZONE_DEG = 12.0          # 小于它 → 判定为"看正前方/已回正"
                             # 两个值不同构成回差，避免在边界来回抖

# ---- 后退模式（【新增 2026-12-02】）----
# 触发方式：低头超过阈值 + 一次眨眼 → 在"前进模式"和"后退模式"之间切换。
# 为什么不复用"连眨三下"：三连眨已经是急停。让同一动作既急停又切后退，
# 紧急时连眨三下本来想停车，结果挂上倒挡往后窜——这是最坏的一种失败。
# 所以后退用"低头"这个独立的姿态，三连眨继续只做急停。
HEAD_PITCH_BASE = None       # 校准得到的"平视"基准；None = 还没校准
# 【标定 2026-12-02 真机三轮实测】
#   第 1 轮：平视抖动 |rel| ≤ 0.018（12 秒静坐）
#   第 2 轮：低头深（下巴贴胸口）rel 到 +0.20
#   第 3 轮：低头浅（自然低头）rel 最大只到 0.0514、P90 0.0337
#   第 4 轮：平视抖动 |rel| ≤ 0.0097（这一轮最干净）
# 结论：人"自然低头"和"深低头"能差 4 倍，阈值必须按**浅低头**定，否则大部分时候切不动。
# 取 0.04：高于最干净那轮平视抖动(0.0097) 4 倍，也高于较保守那轮(0.018) 2.2 倍；
# 同时低于浅低头峰值 0.0514，留出约 28% 余量。代价是正常低头看手机也算"低头"，可接受。
PITCH_DOWN_THRESHOLD = 0.04  # 低头超过它算"低头"（归一化量，正值=低头，见 head_pitch()）
PITCH_RELEASE = 0.025        # 回差：低于它才算"抬起头"；必须高于平视抖动峰值(0.018)才有意义
MODE_TOGGLE_MIN_INTERVAL = 1.0  # 两次模式切换的最小间隔，防止低头眨眼被连判两次
BACKING_SPEED_NOTE = "满速（固件 B 指令用 FULL_SPEED=70，与前进相同）"

# ---- 紧急连眨停车 ----
# 原来的眨眼判定有 0.3 秒不应期，疯狂眨眼时多次闭合会被合并成一次 → 停不下来。
# 这里单开一条通道：短时间内连续快速闭合达到次数阈值，直接强制停车，
# 不管当时在看哪个方向、也不管停车锁是什么状态。
EMERGENCY_WINDOW = 1.2       # 统计窗口（秒）
EMERGENCY_BLINKS = 3         # 窗口内快速眨眼达到这次数 → 立刻强制停车
EMERGENCY_MAX_CLOSED = 0.50  # 只把闭眼短于它的算作"快速眨眼"（用于三连眨计数）
                             # 【说明 2026-12-02】本来想放宽到 0.80 以接住"紧张时偏重的眨眼"，
                             # 但既然长闭眼兜底定为 0.40 秒，0.40 以上会直接急停，
                             # 放宽这个上限已经不起作用（还容易让人误以为它在生效），所以维持 0.50。
EMERGENCY_LONG_CLOSED = 0.40 # 【新增 2026-12-02】持续闭眼超过它 → 无条件当急停
                             # 为什么是 0.40：自然眨眼 0.10~0.20 秒，0.40 是它的 2~3 倍，
                             # 意图明确、不易误触；而紧张时人用力闭眼停住，通常就在 0.5 秒上下。
                             # 这正是"连眨三下"抓不到、却最像急停的姿态——所以单独给一条通道。
                             # 取 0.40 而不是更大：紧急场景下"早停一拍"永远优于"晚停一拍"。
EMERGENCY_COOLDOWN = 1.5     # 急停后这段时间忽略眨眼，防止连眨又把它启动
BLINK_TOGGLE_MIN_INTERVAL = 0.60  # 两次"启动/停止"切换的最小间隔，防止一次连眨来回切
# 起步确认窗：停车时眨眼不立刻走，等这么久没有新的闭眼才真正放行。
# 为什么要它：恐慌时人就是连眨——如果第一下眨眼就把车开出去，等于把"急停"变成"窜车"。
# 代价只是起步慢 0.35 秒；转向、刹车都不受这个窗口影响（那两件事越快越好）。
START_CONFIRM_DELAY = 0.35
CLOSE_RATIO, REOPEN_RATIO = 0.78, 0.88               # 闭眼线 / 睁眼线（相对睁眼基线的百分比）
MIN_CLOSED_SECONDS, MAX_CLOSED_SECONDS = 0.04, 0.80  # 一次自然眨眼的闭眼时长范围
MIN_OPEN_SECONDS, REFRACTORY_SECONDS = 0.10, 0.30    # 需要稳定睁眼多久 / 两次计数的最小间隔
GAZE_SMOOTHING_FRAMES = 2                            # 虹膜位置平滑：最近几帧取平均
                                                     # 原为 5 帧；实测摄像头只有 15fps，5 帧 = 333ms 的滞后，
                                                     # 光这一项就够撞上了。抖动本来有 15°/8° 回差兜着，2 帧够用
EAR_SMOOTHING_FRAMES = 3                             # 眼睛开合值平滑：最近几帧取平均（只用于显示，眨眼判定用原始值）

# ---- 硬件链路（协议与安全机制见 src/hardware/serial_link.py 和 README）----
FACE_LOST_STOP_SECONDS = 2.0 # 人脸连续丢失这么久 → 主动发"停"（固件的 3 秒超时是兜底）
FACE_LOST_LATCH_SECONDS = 0.30  # 连续模式下丢脸超过这么久 → 当刹车处理，并锁住（要重新眨眼才能起步）

# ---- 路径与窗口 ----
WINDOW = "Gaze Select + Blink Confirm | Q quit | C recalibrate | I invert | screen demo only"
# ============================ 1) 判定逻辑（纯逻辑） ============================


def distance(a, b):
    """两个关键点之间的平面距离（忽略 z）。只被下面的 eye_aspect_ratio() 调用。"""
    return math.hypot(a.x - b.x, a.y - b.y)


def eye_aspect_ratio(landmarks, indices):
    """单只眼睛的开合比：上下眼睑平均距离 ÷ 眼角宽度。闭眼时趋近 0。

    调用关系：被 average_ear() 调用（左眼、右眼各一次）；内部调用 distance()。
    """
    p0, p1, p2, p3, p4, p5 = [landmarks[i] for i in indices]
    horizontal = distance(p0, p3)
    return 0.0 if horizontal < 1e-6 else (distance(p1, p5) + distance(p2, p4)) / (2 * horizontal)


def average_ear(landmarks):
    """双眼平均开合比：取平均可以抵消轻微侧头带来的差异。

    调用关系：被 GazeBlinkDetector.update() 每帧调用一次；
    内部调用 eye_aspect_ratio() 两次。产出的数就是判断"有没有眨眼"的依据。
    """
    return (eye_aspect_ratio(landmarks, LEFT_EYE) + eye_aspect_ratio(landmarks, RIGHT_EYE)) / 2


def gaze_score(landmarks):
    """虹膜在眼睛水平方向上的平均归一化位置：0 = 贴左眼角，1 = 贴右眼角。

    调用关系：被 GazeBlinkDetector.update() 每帧调用一次；它决定了"左转 / 前进 / 右转"。
    内部只用关键点的 x 坐标，不画图、也不做判断（判断在状态机里）。
    """
    ratios = []
    for iris, corners in ((LEFT_IRIS, LEFT_CORNERS), (RIGHT_IRIS, RIGHT_CORNERS)):
        iris_x = sum(landmarks[i].x for i in iris) / len(iris)
        a, b = landmarks[corners[0]].x, landmarks[corners[1]].x
        if abs(a - b) > 1e-5:
            ratios.append((iris_x - min(a, b)) / abs(a - b))
    return sum(ratios) / len(ratios) if ratios else None


def head_yaw(landmarks):
    """头部左右偏转的归一化量：0 = 正对摄像头，正值 = 偏向画面右侧。

    【新增 2026-12-01】只看虹膜有个硬伤：人转头看侧面时眼珠会回中，虹膜偏移变小
    甚至判不出方向。用鼻尖(1) 相对两侧脸颊边缘(234, 454)中点的水平偏移补上这一块。
    这是粗略近似（不含俯仰与距离补偿），够用。
    调用关系：被 GazeBlinkDetector.update() 每帧调用一次；纯计算，不画图。
    """
    lx, rx = landmarks[234].x, landmarks[454].x
    span = abs(lx - rx)
    if span < 1e-5:
        return None
    return (landmarks[1].x - (lx + rx) / 2.0) / span


def head_pitch(landmarks):
    """头部俯仰的归一化量：0 = 平视，正值 = 低头。用于"低头切后退"。

    【新增 2026-12-02】和 head_yaw 同一套思路，只是换到垂直方向：
    用鼻尖(1) 的 y 相对鼻根(168) 的 y 偏移，再除以两眼的水平距离做尺度归一化
    （这样人坐得远近不影响结果）。
    为什么要单独算：低头时虹膜几乎不动，gaze_score/head_yaw 都看不出变化，
    只有鼻尖的垂直位置会明显往下走。

    【修正 2026-12-02 实测标定】符号必须取负，否则低头永远判定不出来。
    摄像头画面是"对面看你"的视角：抬头/低头时鼻尖相对鼻根的 y 差是**变小**的
    （实测平视 +0.45 → 低头 −0.20 相对基准），所以 (nose_tip.y - nose_root.y)
    低头取负值。取负之后"正值 = 低头"才和下方 PITCH_DOWN_THRESHOLD 的语义一致。

    调用关系：被 GazeBlinkDetector.update() 每帧调用一次；纯计算，不画图。
    """
    nose_root = landmarks[168]
    nose_tip = landmarks[1]
    eye_span = abs(landmarks[234].x - landmarks[454].x)
    if eye_span < 1e-5:
        return None
    # 取负：让"低头"变成正值，与阈值/注释的方向约定一致（见上面的实测说明）
    return -(nose_tip.y - nose_root.y) / eye_span


@dataclass(frozen=True)
class GazeBlinkStatus:
    """一帧的判定结果快照，供界面显示。

    调用关系：由 GazeBlinkDetector._status() 产出 → 被 main() 接住 → 交给 show_status()。
    它只是"数据袋子"，自身不含任何逻辑。
    """

    state: str            # 四个状态里的哪一个：校准 / 选择方向 / 等待眨眼 / 确认成功
    message: str          # 屏幕上第三行显示的提示语
    score: float | None   # 本帧的虹膜位置（没人脸时是 None）
    ear: float | None     # 本帧的眼睛开合值（没人脸时是 None）
    active: str | None    # 该高亮哪张卡片：左转 / 前进 / 右转 / None
    calibration_progress: float | None = None  # 校准进度 0~1（仅校准状态有值）
    stability_progress: float | None = None    # 方向稳定进度 0~1（仅选择方向状态有值）
    # ---- 以下为【新增 2026-12-01】连续驾驶所需 ----
    command: str | None = None      # 本帧要发给固件的指令（"左转"/"前进"/"右转"/"停"/None=不变）
    offset: float | None = None     # 虹膜相对正视基准的偏移（调试用，正=右 负=左）
    threshold: float | None = None  # 当前左右判定阈值（配合 offset 调参用）
    ear_ratio: float | None = None  # 当前开合值 / 睁眼判定线（<1 接近闭眼，调试用）
    angle: float | None = None      # 视线相对正前方的偏转角（度，正=右 负=左）
    quick_blinks: int = 0           # 最近统计窗口内的快速眨眼次数（紧急停车用）
    # ---- 以下为【新增 2026-12-02】后退模式 ----
    reverse_mode: bool = False      # True = 后退模式，False = 前进模式
    pitch: float | None = None      # 头部俯仰的归一化量（相对校准基准，正=低头）
    head_down: bool = False         # 本帧是否判定为"低头"（已过回差判断）


class GazeBlinkDetector:
    """视线选择 + 眨眼确认的四状态机。原来散在 main() 里的状态，现在全在这个对象里。

    调用关系：main() 在启动时建一个；之后每帧调 update()；
    按 C 调 reset()，按 I 调 toggle_invert()。update() 内部按状态分派：
      校准没完成 → _update_calibration()
      选择方向 / 等待眨眼 → _update_selection()
      确认成功    → 纯计时，时间到就回选择方向
    每种情况的最后都由 _status() 打包成 GazeBlinkStatus 返回。

    用法：`GazeBlinkDetector(time.perf_counter())`，之后每帧调用
    `update(now, landmarks)`；没检测到人脸时传 None。
    注意它只依赖关键点对象上的 .x / .y 两个属性，不 import cv2 或 mediapipe，
    所以测试时可以喂"只有 x、y 的假点"。
    """

    def __init__(
        self,
        now: float,
        *,
        calibration_seconds: float = CALIBRATION_SECONDS,
        calibration_min_samples: int = CALIBRATION_MIN_SAMPLES,
        side_threshold: float = SIDE_THRESHOLD,
        select_stable_seconds: float = SELECT_STABLE_SECONDS,
        close_ratio: float = CLOSE_RATIO,
        reopen_ratio: float = REOPEN_RATIO,
        min_closed_seconds: float = MIN_CLOSED_SECONDS,
        max_closed_seconds: float = MAX_CLOSED_SECONDS,
        min_open_seconds: float = MIN_OPEN_SECONDS,
        refractory_seconds: float = REFRACTORY_SECONDS,
        gaze_smoothing_frames: int = GAZE_SMOOTHING_FRAMES,
        ear_smoothing_frames: int = EAR_SMOOTHING_FRAMES,
        drive_mode: str = DRIVE_MODE,
        turn_angle_deg: float = TURN_ANGLE_DEG,
        deadzone_deg: float = DEADZONE_DEG,
        head_yaw_weight: float = HEAD_YAW_WEIGHT,
        emergency_window: float = EMERGENCY_WINDOW,
        emergency_blinks: int = EMERGENCY_BLINKS,
        emergency_max_closed: float = EMERGENCY_MAX_CLOSED,
    ) -> None:
        self._drive_mode = drive_mode
        self._turn_angle_deg = turn_angle_deg
        self._deadzone_deg = deadzone_deg
        self._head_yaw_weight = head_yaw_weight
        self._emergency_window = emergency_window
        self._emergency_blinks = emergency_blinks
        self._emergency_max_closed = emergency_max_closed
        self._calibration_seconds = calibration_seconds
        self._calibration_min_samples = calibration_min_samples
        self._side_threshold = side_threshold
        self._select_stable_seconds = select_stable_seconds
        self._close_ratio = close_ratio
        self._reopen_ratio = reopen_ratio
        self._min_closed_seconds = min_closed_seconds
        self._max_closed_seconds = max_closed_seconds
        self._min_open_seconds = min_open_seconds
        self._refractory_seconds = refractory_seconds
        # 平滑用的滚动队列：最近几帧虹膜位置、最近几帧开合值
        self._gaze_history: deque[float] = deque(maxlen=gaze_smoothing_frames)
        self._ear_history: deque[float] = deque(maxlen=ear_smoothing_frames)
        self._yaw_history: deque[float] = deque(maxlen=ear_smoothing_frames)  # 头部偏转平滑
        self._quick_closes: deque[float] = deque()   # 快速闭眼的时刻，用于紧急停车统计
        self._invert = False  # 按 I 切换：左右方向是否反转
        self.reset(now)

    def reset(self, now: float) -> None:
        """回到校准起点。构造时和按 C 重新校准时都走这里，避免两处手抄不一致。"""
        self._calibration_started = now          # 校准阶段的起始时间
        self._gaze_values: list[float] = []      # 校准期间攒的虹膜位置
        self._ear_values: list[float] = []       # 校准期间攒的开合值
        self._yaw_values: list[float] = []       # 校准期间攒的头部偏转
        # 三个"标尺"，校准完成后才有值：
        #   _center      = 正视时虹膜该在的位置
        #   _close_line  = 闭眼判定线（低于它算闭眼）
        #   _reopen_line = 睁眼判定线（高于它算睁开）
        self._center: float | None = None
        self._close_line: float | None = None
        self._reopen_line: float | None = None
        self._yaw_center: float | None = None    # 正对摄像头时头部偏转的基准值
        self._gaze_history.clear()
        self._ear_history.clear()
        self._yaw_history.clear()
        self._quick_closes.clear()
        self._last_angle: float | None = None    # 本帧视线偏转角（度）
        self._emergency_until = float("-inf")    # 急停冷却结束时刻
        self._last_toggle = float("-inf")        # 上次"启动/停止"切换时刻
        # 紧急通道专用的独立闭合检测（不受不应期/睁眼稳定时间影响）
        self._raw_closed = False
        self._raw_closed_since: float | None = None
        # ---- 状态机的全部状态（本程序的"记忆"）----
        #   _state         : 现在是四个状态里的哪一个
        #   _raw_choice    : 这一帧视线落在哪个方向（会抖）
        #   _stable_choice : 稳定够久、已经确认过的方向（用来高亮卡片）
        #   _pending       : 已经选中、正等着眨眼确认的方向
        self._state, self._raw_choice, self._stable_choice, self._pending = "校准", "前进", None, None
        # 四个时间戳（方向稳定的起点 / 睁眼起点 / 闭眼起点 / 确认成功时刻）+ 是否闭着眼
        self._direction_since = self._open_since = self._closed_since = self._confirm_started = None
        self._is_closed = False
        self._last_blink = float("-inf")  # 上次计数时刻；负无穷让第一次眨眼不受不应期限制
        # ---- 【新增 2026-12-01】连续驾驶所需 ----
        #   _latched_stop : True = 已停车，必须再眨一次眼才恢复行驶（当刹车用）
        #   _command      : 本帧要下发的指令，main() 每帧读一次后清空
        self._latched_stop = REQUIRE_START_BLINK
        self._command: str | None = None
        self._last_offset: float | None = None   # 本帧虹膜偏移，界面调参显示用
        self._last_pitch: float | None = None    # 本帧俯仰（相对平视基准），界面调参显示用
        self._active_dir: str | None = None      # 当前正在执行的方向（None = 没在走）
        # 起步确认窗：_pending_start_at 不为 None = 已收到起步眨眼，正在等 0.35 秒静默
        self._pending_start_at: float | None = None
        self._pending_start_dir: str | None = None
        self._close_serial = 0                   # 累计"闭眼完成"次数（单调递增，用来判断窗口里有没有新的闭合）
        self._arm_serial = 0                     # 挂起起步时的 _close_serial 快照
        self._face_lost_since: float | None = None  # 开始丢失人脸的时刻（连续模式丢脸 = 刹车）
        # ---- 【新增 2026-12-02】后退模式 ----
        #   _reverse       : 当前是不是后退模式（前进模式下这个字段一直是 False）
        #   _pitch_center  : 校准得到的"平视"基准，低头判断相对它
        #   _head_down     : 本帧是否判定为低头（带自己的回差，不受其他状态影响）
        self._reverse = False
        self._pitch_center: float | None = None
        self._head_down = False
        self._pitch_history: deque[float] = deque(maxlen=EAR_SMOOTHING_FRAMES)
        self._last_mode_toggle = float("-inf")
        self._message = "请睁眼看屏幕正中间，正在校准"

    # ---- 【新增 2026-12-02】低头 / 后退模式 ----

    def _update_head_down(self) -> None:
        """带自己的回差判断"是否低着头"。

        回差理由和转向一样：pitch 在阈值附近抖一下，模式会来回切，车一会儿前进一会儿后退。
        所以"低头"要越过 PITCH_DOWN_THRESHOLD 才成立，退出要落到 PITCH_RELEASE 以下。
        """
        pitch = self._last_pitch
        if pitch is None:
            return
        if not self._head_down and pitch >= PITCH_DOWN_THRESHOLD:
            self._head_down = True
        elif self._head_down and pitch <= PITCH_RELEASE:
            self._head_down = False

    def _toggle_reverse_mode(self, now: float) -> None:
        """低头 + 眨眼 → 切换 前进/后退 模式。切换时一定先停车。

        为什么先停：行驶中直接从"前进"翻成"后退"，固件会走"先减速停稳再翻转方向"，
        但人的心理预期是"立刻换挡"。先明确停住、再按模式起步，人的手感更可预期。
        """
        if now - self._last_mode_toggle < MODE_TOGGLE_MIN_INTERVAL:
            return
        self._last_mode_toggle = now
        self._reverse = not self._reverse
        mode = "后退" if self._reverse else "前进"
        self._stop_now(f"已切到{mode}模式：抬头看方向 + 眨眼起步")
        self._message = f"已切到{mode}模式：抬头看方向 + 眨眼起步"

    def _direction_name(self, gaze_dir: str) -> str:
        """把"左转/前进/右转"按当前模式翻译成真正要下发的方向。

        前进模式：左转→左转，前进→前进，右转→右转
        后退模式：左转→右转（倒车时车头朝左打），前进→后退，右转→左转
        为什么要反：倒车时方向盘往左打，车尾是往右走的。人坐在车上倒车时
        "往左看"想的是"车头往左偏"，对应的是右轮倒转更多，即固件的 R。
        """
        if not self._reverse:
            return gaze_dir
        return {"左转": "右转", "右转": "左转", "前进": "后退"}.get(gaze_dir, "停")

    def toggle_invert(self) -> None:
        self._invert = not self._invert
        self._message = "左右方向已反转" if self._invert else "左右方向已恢复"

    def update(self, now: float, landmarks) -> GazeBlinkStatus:
        """吃一帧数据，返回本帧状态。landmarks 传 None 表示这帧没检测到人脸。"""
        self._command = None                     # 指令只在本帧有效，吃完即清
        # 【2026-12-02 急停准确率修复 ①】把"长闭眼兜底"放到最前面，丢脸也不影响。
        # 原来它藏在 _update_selection() 里，人脸一丢就直接 return 了，
        # 于是"低头闭眼很久"这种最像急停的姿态反而统计不到。
        self._check_long_closure(now)
        if landmarks is None:
            # 没人脸：不作任何判断，候选作废；但"校准"状态不打断（否则一转头就白校准了）
            if self._face_lost_since is None:
                self._face_lost_since = now
            lost_for = now - self._face_lost_since
            self._message = "未检测到人脸：已暂停，重新正对摄像头"
            # 【新增 2026-12-02 真机实测发现】丢脸时必须清掉俯仰值并撤销"低头"标志。
            # 不清的话 _last_pitch 会一直保持丢脸前的最后一帧：
            #   · 界面显示一个冻住的数字，让人以为是"没低头"或"一直低头"（实测出现过连续 4 秒不变的值）
            #   · 更危险的是 head_down 卡在 True —— 抬头时脸丢一下，回来第一下眨眼就直接切模式了
            # 清成 None 之后 _update_head_down() 会提前返回，head_down 保持丢脸前的值不动；
            # 这里再显式复位，保证"看不见脸 = 不算低头"这个更安全的一侧。
            self._last_pitch = None
            self._head_down = False
            # 【新增】连续模式下"丢脸"超过 0.3 秒当刹车用，并锁住。
            # 不这么做会出人命的场景：人一低头/转头 → 车停了 → 抬头回来看见脸 → 车自己冲出去。
            # 短暂的 1~2 帧丢失（< 0.1 秒，很常见）不算，否则车会莫名停。
            if (self._drive_mode == "continuous" and self._state != "校准"
                    and not self._latched_stop and lost_for >= FACE_LOST_LATCH_SECONDS):
                self._stop_now("丢失人脸超过 0.3 秒：已停车（重新看见后眨眼起步）")
                return self._status(score=None, ear=None,
                                    calibration_progress=None, stability_progress=None)
            if self._state != "校准":
                self._state, self._stable_choice, self._pending = "选择方向", None, None
            return self._status(score=None, ear=None,
                                calibration_progress=None, stability_progress=None)

        self._face_lost_since = None             # 脸回来了，丢脸计时清零

        score = gaze_score(landmarks)                 # 眼睛在看哪边
        current_ear = average_ear(landmarks)          # 眼睛张多开
        ear_raw = current_ear                         # 【新增】原始值：眨眼判定与校准基准都用它
        yaw_raw = head_yaw(landmarks)                 # 头朝哪边（【新增】）
        pitch_raw = head_pitch(landmarks)             # 【新增 2026-12-02】低头多少
        # 两个数各做一次"最近几帧平均"，把抖动抹掉
        if score is not None:
            self._gaze_history.append(score)
            score = sum(self._gaze_history) / len(self._gaze_history)
        self._ear_history.append(current_ear)
        current_ear = sum(self._ear_history) / len(self._ear_history)
        if yaw_raw is not None:
            self._yaw_history.append(yaw_raw)
            yaw = sum(self._yaw_history) / len(self._yaw_history)
        else:
            yaw = None
        # 眼球偏移 + 头部偏转 → 视线相对正前方的夹角（度）。没校准时算不出来。
        self._last_angle = self._gaze_angle(score, yaw)
        # 【新增 2026-12-02】俯仰：平滑后减去校准基准，更新"是否低头"
        if pitch_raw is not None:
            self._pitch_history.append(pitch_raw)
            pitch_smooth = sum(self._pitch_history) / len(self._pitch_history)
            if self._pitch_center is not None:
                self._last_pitch = pitch_smooth - self._pitch_center
                self._update_head_down()
        else:
            self._last_pitch = None

        # 进度条数据按"本帧进入时的状态"算：这样校准完成的那一帧也能看到 100% 满条
        calibration_progress = stability_progress = None
        if self._state == "校准":
            calibration_progress = min((now - self._calibration_started) / self._calibration_seconds, 1.0)
        elif self._state == "选择方向" and self._direction_since is not None:
            stability_progress = min((now - self._direction_since) / self._select_stable_seconds, 1.0)

        # ---- 按状态分派 ----
        # 【状态一：校准】攒够 3 秒且样本足够 → 算出三个"标尺"，转入选择方向
        if self._state == "校准" and score is not None:
            self._update_calibration(now, score, ear_raw, yaw)
        # 【状态二、三：选择方向 / 等待眨眼】视线偏移决定候选方向，顺便跑眨眼状态机
        # 【新增 2026-12-01】连续模式下行车中也持续跑这一段：状态仍是"确认成功"，
        # 但每帧都要重新判定视线，才能一眼看过去就换方向，不必眨眼。
        elif ((self._state in ("选择方向", "等待眨眼"))
              or (self._drive_mode == "continuous" and self._state == "确认成功")) \
                and self._center is not None:
            self._update_selection(now, score, current_ear, ear_raw)
        # 【状态四：确认成功】停 1.6 秒让人看清结果，然后自动回到"选择方向"
        # （仅 confirm 模式；连续模式停在这里表示"正在行驶"，不能自动跳走）
        elif (self._drive_mode == "confirm" and self._state == "确认成功"
              and self._confirm_started and now - self._confirm_started >= 1.6):
            self._state, self._stable_choice, self._pending, self._direction_since = "选择方向", None, None, now
            self._message = "请继续选择下一项方向"
        self._check_emergency_blinks(now)
        return self._status(score=score, ear=current_ear,
                            calibration_progress=calibration_progress,
                            stability_progress=stability_progress)

    def _gaze_angle(self, score, yaw):
        """把"虹膜偏移 + 头部偏转"折算成视线相对正前方的夹角（度，正=右侧）。

        【新增 2026-12-01】用户希望按角度判断，而且转头看侧面时也能被识别。
        眼球贡献 = 虹膜归一化偏移 × 145；头部贡献 = 头偏归一化值 × 90 × 权重。
        两个系数是几何近似（眼角宽 30mm、眼球半径 12mm），不是严格标定值，
        实际手感不对就调 EYE_OFFSET_TO_DEG / HEAD_YAW_TO_DEG。
        """
        if score is None or self._center is None:
            return None
        eye_deg = (score - self._center) * EYE_OFFSET_TO_DEG
        yaw_deg = 0.0
        if yaw is not None and self._yaw_center is not None and self._head_yaw_weight:
            yaw_deg = (yaw - self._yaw_center) * HEAD_YAW_TO_DEG * self._head_yaw_weight
        angle = eye_deg + yaw_deg
        return -angle if self._invert else angle

    def _check_long_closure(self, now: float) -> None:
        """长闭眼兜底急停：持续闭眼 ≥ EMERGENCY_LONG_CLOSED 就强制停车。

        【新增 2026-12-02】为什么需要第三条通道：
        "连眨三下"要求人还能有节奏地眨，但真正紧急/紧张时人的下意识反应是**用力闭眼不动**，
        不是数着拍子眨三下。原来的设计里这种姿态要么被 EMERGENCY_MAX_CLOSED 挡掉（闭得太久），
        要么被丢脸分支跳过（闭太狠以至于 MediaPipe 找不到眼睛，直接 landmarks=None）。
        所以这里只看"闭合已持续多久"，不看次数、不看节奏。

        为什么不误触：
          · 自然眨眼 0.10~0.20 秒，长闭眼阈值 0.40 秒是它的 2~3 倍
          · 抬头看路时眼睛是睁着的，不会触发
          · 只在"已经闭够时间"这一瞬间触发一次，之后走 1.5 秒冷却，不会反复刷

        调用关系：在 update() 最开头、判断 landmarks 之前调用 —— 这样丢脸时也生效。
        """
        if self._close_line is None:            # 还没校准，没有闭合判据
            return
        if not self._raw_closed or self._raw_closed_since is None:
            return
        if now < self._emergency_until:         # 冷却期内不重复触发
            return
        held = now - self._raw_closed_since
        if held < EMERGENCY_LONG_CLOSED:
            return
        self._quick_closes.clear()
        self._emergency_until = now + EMERGENCY_COOLDOWN
        self._stop_now(f"紧急停车（持续闭眼 {held:.2f} 秒）")

    def _check_emergency_blinks(self, now: float) -> None:
        """紧急连眨停车。

        原眨眼判定的 0.3 秒不应期会把"疯狂眨眼"里的多次闭合合并成一次，
        导致紧急情况下停不下来。这里单独统计"短促闭合"事件：
        统计窗口内达到次数阈值 → 无视方向、无视停车锁，直接强制停车。
        """
        if now < self._emergency_until:
            self._quick_closes.clear()           # 冷却期内不累计，防止自己把自己再触发
            return
        while self._quick_closes and now - self._quick_closes[0] > self._emergency_window:
            self._quick_closes.popleft()
        if len(self._quick_closes) < self._emergency_blinks:
            return
        # ---- 触发强制停车 ----
        self._quick_closes.clear()
        self._emergency_until = now + EMERGENCY_COOLDOWN
        self._stop_now(f"紧急停车（{EMERGENCY_WINDOW:.1f} 秒内连眨 {self._emergency_blinks} 次）")

    def _update_calibration(self, now: float, score: float, current_ear: float, yaw=None) -> None:
        """校准阶段：攒样本，够 3 秒且样本足够后算出标尺。

        【修订 2026-12-01】多采一路头部偏转基准，供角度制判定使用。
        """
        self._gaze_values.append(score)
        self._ear_values.append(current_ear)
        if yaw is not None:
            self._yaw_values.append(yaw)
        elapsed = now - self._calibration_started
        self._message = f"校准中：请看正中间 {max(0, self._calibration_seconds - elapsed):.1f} 秒"
        if elapsed < self._calibration_seconds or len(self._gaze_values) < self._calibration_min_samples:
            return
        # _center = 正视时的虹膜位置；base = 睁眼时的开合值
        self._center = sum(self._gaze_values) / len(self._gaze_values)
        base = sum(self._ear_values) / len(self._ear_values)
        self._close_line, self._reopen_line = base * self._close_ratio, base * self._reopen_ratio
        # 【新增】头部偏转基准：正对摄像头时应该是 0，但戴眼镜/坐偏了会有偏差，减掉它
        self._yaw_center = (sum(self._yaw_values) / len(self._yaw_values)) if self._yaw_values else 0.0
        # 【新增 2026-12-02】俯仰基准：校准时的抬头/低头程度就是"平视"，后退模式相对它判断
        self._pitch_center = (sum(self._pitch_history) / len(self._pitch_history)) if self._pitch_history else 0.0
        if self._drive_mode == "continuous":
            self._state = "选择方向"
            self._message = ("校准完成：已停车。看方向 + 眨眼起步（中间=前进），左右看直接转，回正即停"
                             "｜低头+眨眼=切后退")
        else:
            self._state, self._message = "选择方向", "校准完成：看左转、前进或右转，稳定后等待眨眼"

    def _track_quick_closes(self, now: float, blink_ear: float) -> None:
        """独立的快速闭眼统计（紧急连眨停车的原料）。

        为什么不复用下面的眨眼状态机：那套有"不应期 0.3 秒 + 睁眼必须稳定 0.1 秒"
        两个门槛——正常眨眼需要它防抖，但**疯狂眨眼恰恰会被它全部挡掉**，
        于是急停永远触发不了。这里只看原始开合值的下降沿，多短的闭合都算数。
        """
        if self._close_line is None:
            return
        if blink_ear < self._close_line:
            if not self._raw_closed:
                self._raw_closed, self._raw_closed_since = True, now
        elif self._raw_closed:
            closed_for = now - self._raw_closed_since if self._raw_closed_since is not None else 0.0
            self._raw_closed, self._raw_closed_since = False, None
            if closed_for <= self._emergency_max_closed:
                self._quick_closes.append(now)
                self._close_serial += 1

    def _update_selection(self, now: float, score: float, current_ear: float, blink_ear: float | None = None) -> None:
        """选择方向 / 等待眨眼：先看视线选了哪个方向，再跑眨眼状态机。

        current_ear = 平滑后的开合值（只用于界面显示）；blink_ear = 原始开合值（眨眼判定用）。
        """
        if blink_ear is None:
            blink_ear = current_ear
        # 【新增】紧急通道的独立闭合统计：不依赖下面的眨眼状态机，
        # 因此不会被"不应期 / 睁眼稳定 0.1 秒"挡掉——疯狂眨眼才能真正被抓到。
        self._track_quick_closes(now, blink_ear)
        self._resolve_pending_start(now)   # 起步确认窗到期就放行，窗口里又闭眼就取消
        # offset = 相对正视基准的偏移量；按 I 反转时取负号
        offset = score - self._center if score is not None else 0.0
        if self._invert:
            offset = -offset
        # 偏移量越过阈值就判成左/右，否则算"前进"（中）——confirm 模式用这套
        new_choice = "左转" if offset < -self._side_threshold else "右转" if offset > self._side_threshold else "前进"
        self._last_offset = offset
        if self._drive_mode == "continuous":
            self._select_continuous(now)      # 连续模式改为按"偏转角度"判，内部自算
        elif self._state == "选择方向":
            if new_choice != self._raw_choice:
                # 方向变了 → 重新开始计时，候选清空
                self._raw_choice, self._direction_since, self._stable_choice = new_choice, now, None
            elif self._direction_since is not None and now - self._direction_since >= self._select_stable_seconds:
                # 同一方向稳定停留够久 → 定为候选，进入"等待眨眼"
                self._stable_choice, self._pending, self._state = self._raw_choice, self._raw_choice, "等待眨眼"
                self._message = f"已选择“{self._pending}”，请自然眨眼确认"

        # 眨眼状态机：仅在“等待眨眼”时才把一次眨眼当确认。
        # stable_open 三个条件：有睁眼起点、睁眼已满 0.1 秒、离上次计数已满 0.3 秒
        # 【修订 2026-12-01】改用**未平滑**的原始开合值做判定。
        # 原来喂的是 3 帧滑动平均，密集眨眼时峰值被削掉三分之一，
        # 经常压不到闭眼线以下 → 疯狂眨眼反而检测不到（这就是"急停没反应"的主因）。
        stable_open = (
            self._open_since is not None
            and now - self._open_since >= self._min_open_seconds
            and now - self._last_blink >= self._refractory_seconds
        )
        blink_confirmed = False
        if self._is_closed:
            # 本来闭着 → 现在睁开了：量一下这次闭了多久
            if blink_ear >= self._reopen_line:
                duration = now - self._closed_since if self._closed_since else 0.0
                self._is_closed, self._closed_since, self._open_since = False, None, now
                # 闭眼时长落在自然眨眼窗口内 → 记一次"可用的眨眼"
                if self._min_closed_seconds <= duration <= self._max_closed_seconds:
                    self._last_blink, blink_confirmed = now, True            # 否则持续闭眼，等待睁开。
        elif blink_ear >= self._reopen_line:
            # 睁着眼：记下"开始睁眼"的时刻（只在还没有的时候记一次）
            if self._open_since is None:
                self._open_since = now
        elif blink_ear < self._close_line and stable_open:
            # 掉到闭眼线以下，且刚才确实稳定睁着 → 进入闭眼候选
            self._is_closed, self._closed_since, self._open_since = True, now, None
        else:
            # 落在两条判定线之间的灰色地带 → 睁眼计时作废
            self._open_since = None

        # 【状态三 → 四】confirm 模式：只有"等待眨眼"期间的眨眼才被当作确认
        #   continuous 模式：眨眼 = 起步/刹车的唯一开关（见 _handle_blink_toggle）
        if blink_confirmed:
            if self._drive_mode == "continuous":
                self._handle_blink_toggle(now)
            elif self._state == "等待眨眼":
                self._state, self._confirm_started = "确认成功", now
                # 是否真的发往硬件看右上角链路状态（模拟/串口），状态机保持纯逻辑
                self._command = self._pending
                self._message = f"已确认“{self._pending}”"

    def _handle_blink_toggle(self, now: float) -> None:
        """连续模式里的眨眼：停着 → 挂起起步；行驶中 → 立刻刹车。

        【修订 2026-12-01 v2】刹车和起步要区别对待：
          · 刹车必须**立刻**生效（撞上去就是一瞬间的事），所以只受 0.6 秒最小间隔约束；
          · 起步**不能**立刻生效——恐慌时人就是连眨，第一下就把车开出去等于窜车。
            所以先挂起，等 START_CONFIRM_DELAY 秒内没有新的闭眼才真正放行。
        """
        # 一次连眨爆发里只认第一下，否则三下眨眼会变成 走→停→走 来回切
        if now - self._last_toggle < BLINK_TOGGLE_MIN_INTERVAL:
            return
        self._last_toggle = now
        # 【新增 2026-12-02】低头 + 眨眼 = 切换 前进/后退 模式（优先级最高）
        if self._head_down:
            self._toggle_reverse_mode(now)
            return
        # 急停刚触发（或刚被连眨触发过）→ 连眨的余波不能当起步用
        if now < self._emergency_until:
            self._message = "急停冷却中，稍等再眨眼起步"
            return
        if self._latched_stop:
            self._arm_start(now)
        else:
            self._stop_now("眨眼停车")

    def _arm_start(self, now: float) -> None:
        """挂起一次起步：方向按眨眼这一刻的视线定，START_CONFIRM_DELAY 秒后放行。"""
        self._pending_start_dir = self._direction_name(self._raw_choice or "前进")
        self._pending_start_at = now + START_CONFIRM_DELAY
        self._arm_serial = self._close_serial
        self._message = f"准备起步：{self._pending_start_dir}（保持睁眼 {START_CONFIRM_DELAY:.2f} 秒）"

    def _resolve_pending_start(self, now: float) -> None:
        """每帧检查挂起的起步：窗口内又闭了一次眼 → 取消；窗口到期 → 放行。"""
        if self._pending_start_at is None:
            return
        if self._raw_closed or self._close_serial != self._arm_serial:
            # 窗口里还有新的闭眼 → 这是连眨/误触，不是"起步命令"
            self._pending_start_at, self._pending_start_dir = None, None
            self._message = "检测到连眨：已取消起步（继续停车）"
            return
        if now < self._pending_start_at:
            return
        direction = self._pending_start_dir or "前进"
        self._pending_start_at, self._pending_start_dir = None, None
        self._do_start(direction)

    def _do_start(self, direction: str) -> None:
        """真正放行：按指定方向起步。direction 已经是翻译过的（后退模式下可能是"后退"）。"""
        self._latched_stop = False
        self._active_dir = direction
        self._stable_choice = direction
        self._command = direction
        self._state = "确认成功"            # 借用这个状态表示"正在行驶"，UI 会显示绿色卡片
        self._message = f"已起步：{direction}（左右看直接转，回正即停）"

    def _stop_now(self, message: str) -> None:
        """立即停车并上锁，之后必须再眨一次眼才能起步。"""
        self._latched_stop = True
        self._active_dir = None
        self._stable_choice, self._pending = None, None
        self._pending_start_at, self._pending_start_dir = None, None
        self._state = "选择方向"
        self._command = "停"
        self._message = message

    def _select_continuous(self, now: float) -> None:
        """连续模式的方向判定（【重写 2026-12-01：按用户描述的行为】）。

        规则：
          - 停着：什么都不做，只有眨眼能起步（方向由眨眼那一刻的视线决定）。
          - 行驶中换到另一侧 → 立刻换向，**不需要眨眼**。
          - 行驶中正在转向、视线回到中间 → **立即停车**（不是前进）。
          - 行驶中本来就在前进、视线保持中间 → 继续前进，不会自己停。
        偏转角带回差：≥ TURN_ANGLE_DEG 进入转向，≤ DEADZONE_DEG 算回正，
        中间地带维持原判，避免角度在阈值附近抖导致左右乱切。
        """
        angle = self._last_angle
        if angle is None:
            return
        if angle >= self._turn_angle_deg:
            gaze_dir = "右转"
        elif angle <= -self._turn_angle_deg:
            gaze_dir = "左转"
        elif abs(angle) <= self._deadzone_deg:
            gaze_dir = "前进"
        else:
            gaze_dir = self._raw_choice or "前进"    # 回差带：维持原判

        # 视线方向变了 → 重新计时（只是防抖，不需要眨眼确认）
        if gaze_dir != self._raw_choice:
            self._raw_choice, self._direction_since = gaze_dir, now
            return
        if self._direction_since is None or now - self._direction_since < self._select_stable_seconds:
            return
        if self._latched_stop:
            return                                   # 停着：等眨眼

        # 【新增 2026-12-02】后退模式：方向要先按模式翻译（左转/右转/前进 → 倒车含义）
        target = self._direction_name(gaze_dir)

        # 转向中把视线收回来 → 停车（用户要的是"回正即停"，不是"回正继续前进"）
        if gaze_dir == "前进" and self._active_dir not in ("前进", "后退"):
            self._stop_now("视线回正：已停车（眨眼前进）")
            return
        if target != self._active_dir:
            self._active_dir = target
            self._stable_choice = target
            self._command = target
            self._state = "确认成功"
            self._message = f"行驶中：{target}（左右直接转，回正即停）"

    def _status(self, score: float | None, ear: float | None,
                calibration_progress: float | None, stability_progress: float | None) -> GazeBlinkStatus:
        """把当前内部状态打包成 GazeBlinkStatus（界面唯一能读到的东西）。

        两个进度由 update() 按"本帧进入时的状态"算好传进来（详见那里的注释）。
        """
        # 高亮哪张卡片：等待眨眼/确认成功时高亮 pending，其余时候高亮已稳定的候选
        # （连续模式没有"等待眨眼"，直接高亮当前正在执行的方向）
        if self._drive_mode == "continuous":
            active = self._stable_choice
        else:
            active = self._pending if self._state in ("等待眨眼", "确认成功") else self._stable_choice
        return GazeBlinkStatus(
            state=self._state,
            message=self._message,
            score=score,
            ear=ear,
            active=active,
            calibration_progress=calibration_progress,
            stability_progress=stability_progress,
            command=self._command,
            offset=self._last_offset,
            threshold=self._side_threshold,
            ear_ratio=(ear / self._reopen_line) if (ear is not None and self._reopen_line) else None,
            angle=self._last_angle,
            quick_blinks=len(self._quick_closes),
            reverse_mode=self._reverse,
            pitch=self._last_pitch,
            head_down=self._head_down,
        )


# ============================ 2) 摄像头与画面 ============================


# ---- 界面配色（BGR）与几何常量 ----
PANEL_BG, PANEL_BORDER = (30, 30, 36), (90, 120, 160)   # 深色面板 + 蓝灰描边
STATE_COLORS = {                        # 每个状态一个指示灯颜色
    "校准": (60, 200, 255),             # 黄
    "选择方向": (120, 200, 120),        # 绿
    "等待眨眼": (40, 170, 255),         # 橙
    "确认成功": (90, 255, 130),         # 亮绿
}
BAR_BG = (62, 62, 70)                   # 进度条底槽
CARD_BG, CARD_BORDER = (45, 45, 52), (95, 95, 105)
CARD_CANDIDATE = (40, 180, 255)         # 琥珀色：已稳定候选
CARD_CONFIRM_FILL = (70, 170, 95)       # 绿色：等待眨眼 / 已确认
TEXT_VALUES, TEXT_MAIN, TEXT_HINT = (120, 255, 120), (255, 255, 255), (175, 175, 175)
CARD_RECTS = [("左转", 35, 390, 280, 515), ("前进", 340, 390, 585, 515), ("右转", 645, 390, 890, 515)]
PANEL_W, PANEL_H = 640, 164
BAR_X1, BAR_X2 = 70, 330


def _pil_text(frame, items):
    """一次 PIL 往返画完全部中文（旧版每帧最多 4 次 BGR↔RGB 转换，这里只做 1 次）。

    items = [(x, y, 文本, 字号, BGR颜色), ...]
    调用关系：被 render_overlay() 调用；内部调用 chinese_font()（带缓存）。
    """
    image = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(image)
    for x, y, text, size, color in items:
        draw.text((x, y), text, font=chinese_font(size), fill=(color[2], color[1], color[0]))
    return cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)


def _card_mode(status) -> str:
    """三张卡片该用哪种画法：none=普通 / candidate=琥珀候选 / confirmed=绿色已确认。"""
    if status.state in ("等待眨眼", "确认成功") and status.active:
        return "confirmed"
    if status.state == "选择方向" and status.active:
        return "candidate"
    return "none"


def _draw_panel(frame, status):
    """状态面板的底板、状态指示灯和两条进度条（文字统一在 _pil_text 里画）。"""
    color = STATE_COLORS.get(status.state, TEXT_MAIN)
    cv2.rectangle(frame, (0, 0), (PANEL_W, PANEL_H), PANEL_BG, -1)
    cv2.rectangle(frame, (0, 0), (PANEL_W, PANEL_H), PANEL_BORDER, 1)
    cv2.circle(frame, (26, 32), 8, color, -1)                     # 状态指示灯
    for y, progress in ((96, status.calibration_progress), (126, status.stability_progress)):
        cv2.rectangle(frame, (BAR_X1, y), (BAR_X2, y + 8), BAR_BG, -1)       # 进度条底槽
        if progress is not None:
            fill_w = int((BAR_X2 - BAR_X1) * max(0.0, min(1.0, progress)))
            if fill_w > 0:
                cv2.rectangle(frame, (BAR_X1, y), (BAR_X1 + fill_w, y + 8), color, -1)
    return frame


def _draw_cards(frame, status, now, mode):
    """底部三张卡片：普通 / 已稳定候选（琥珀边+顶部色条）/ 等待确认与已确认（绿底+呼吸灯+对勾）。"""
    pulse = 0.5 + 0.5 * math.sin(now * 6.0)                       # 呼吸灯相位
    for label, x1, y1, x2, y2 in CARD_RECTS:
        if label != status.active:
            cv2.rectangle(frame, (x1, y1), (x2, y2), CARD_BG, -1)
            cv2.rectangle(frame, (x1, y1), (x2, y2), CARD_BORDER, 2)
        elif mode == "confirmed":
            cv2.rectangle(frame, (x1, y1), (x2, y2), CARD_CONFIRM_FILL, -1)
            glow = tuple(int(c * (0.65 + 0.35 * pulse)) for c in (150, 255, 190))
            cv2.rectangle(frame, (x1, y1), (x2, y2), glow, 4)     # 边框随呼吸明暗
            if status.state == "确认成功":                        # 右上角对勾
                pts = np.array([(x2 - 52, y1 + 34), (x2 - 40, y1 + 46), (x2 - 16, y1 + 12)])
                cv2.polylines(frame, [pts], False, (255, 255, 255), 4)
        else:  # candidate
            cv2.rectangle(frame, (x1, y1), (x2, y2), CARD_BG, -1)
            cv2.rectangle(frame, (x1, y1), (x2, y2), CARD_CANDIDATE, 4)
            cv2.rectangle(frame, (x1, y1), (x2, y1 + 8), CARD_CANDIDATE, -1)  # 顶部色条
    return frame


def _draw_chips(frame, link_info):
    """右上角两枚角标的底板：帧率、硬件链路状态（模式/电量）。文字在 _pil_text 里画。"""
    cv2.rectangle(frame, (WIDTH - 120, 8), (WIDTH - 8, 40), PANEL_BG, -1)
    cv2.rectangle(frame, (WIDTH - 340, 8), (WIDTH - 128, 40), PANEL_BG, -1)
    return frame


def render_overlay(frame, status, now, fps, link_info):
    """把本帧全部界面元素画好并返回新帧（纯绘制：不 imshow、不碰任何状态，可单测）。

    调用关系：被 show_status() 调用（main 每帧一次）；
    内部调用 _draw_panel / _draw_cards / _draw_chips / _pil_text。
    """
    mode = _card_mode(status)
    frame = _draw_panel(frame, status)
    frame = _draw_cards(frame, status, now, mode)
    frame = _draw_chips(frame, link_info)

    # 【新增 2026-12-01】调参用的实时数值：
    #   偏转 = 视线相对正前方的夹角（度）；转向/回正 = 两个判定阈值；
    #   开合比 <0.88 算闭眼；连眨 = 紧急停车通道已累计的次数。
    ang_t = "--" if status.angle is None else f"{status.angle:+.1f}deg"
    ratio_t = "--" if status.ear_ratio is None else f"{status.ear_ratio:.2f}"
    # 【新增 2026-12-02】模式与俯仰：必须一眼看出现在挂在"后退"还是"前进"。
    # 挂错档位是这台车上最危险的失误之一，所以做成高对比的整块文字而不是角落小字。
    pitch_t = "--" if status.pitch is None else f"{status.pitch:+.3f}"
    mode_t = "后退模式" if status.reverse_mode else "前进模式"
    mode_c = (60, 60, 255) if status.reverse_mode else (120, 255, 120)
    if status.head_down:
        mode_t += "（低头中）"
    items = [
        (44, 18, f"当前状态：{status.state}", 24, STATE_COLORS.get(status.state, TEXT_MAIN)),
        (16, 52, f"偏转 {ang_t}  转向±{TURN_ANGLE_DEG:.0f} 回正±{DEADZONE_DEG:.0f}  开合比 {ratio_t}", 15, TEXT_VALUES),
        (16, 76, f"俯仰 {pitch_t}  低头阀 {PITCH_DOWN_THRESHOLD:.2f}", 15, TEXT_VALUES),
        (390, 76, mode_t, 16, mode_c),
        (16, 100, "校准", 15, TEXT_HINT),
        (16, 120, status.message, 18, TEXT_MAIN),
        (16, 142, f"Q 退出｜C 重新校准｜I 反转左右｜连眨 {status.quick_blinks}/{EMERGENCY_BLINKS}", 15, TEXT_HINT),
        (WIDTH - 108, 14, f"{fps:.0f} FPS", 18, TEXT_VALUES),
    ]
    hw_text, hw_color = "模拟模式", TEXT_HINT
    if link_info is not None:
        if link_info.connected:
            hw_text = f"{link_info.mode} 已发 {link_info.send_count}"
            if link_info.battery is not None:
                hw_text += f" 电 {link_info.battery[0]}% {link_info.battery[1]:.1f}V"
            hw_color = (60, 60, 255) if link_info.is_low_battery else (120, 255, 120)
        elif link_info.last_error:
            hw_text = "模拟（串口未连上）"
    items.append((WIDTH - 332, 14, hw_text, 16, hw_color))
    for label, x1, _, y1, _ in CARD_RECTS:
        tcolor = TEXT_MAIN
        if label == status.active:
            tcolor = (255, 255, 255) if mode == "confirmed" else CARD_CANDIDATE
        items.append((x1 + 90, y1 + 40, label, 40, tcolor))
    return _pil_text(frame, items)


# ============================ 3) 主流程 ============================


def draw_points(frame, landmarks) -> None:
    """把用到的关键点画成黄点，方便肉眼检查识别准不准。

    调用关系：被 main() 每帧调用（只在检测到人脸时）；只画图，不参与任何判定。
    """
    h, w = frame.shape[:2]
    for idx in LEFT_IRIS + RIGHT_IRIS + LEFT_EYE + RIGHT_EYE:
        p = landmarks[idx]
        cv2.circle(frame, (int(p.x * w), int(p.y * h)), 2, (0, 255, 255), -1)


def show_status(frame, status, now, fps, link_info) -> None:
    """渲染整帧界面（render_overlay）并推给窗口。被 main() 每帧调用。"""
    cv2.imshow(WINDOW, render_overlay(frame, status, now, fps, link_info))


def main() -> None:
    """运行连续驾驶预览，通过显式串口选项启用台架通信。"""
    parser = argparse.ArgumentParser(description="连续驾驶、后退和急停预览")
    parser.add_argument("--camera", type=int, default=CAMERA_INDEX, help="摄像头编号")
    parser.add_argument("--serial-port", metavar="PORT", help="连接修订版 Arduino 控制器的串口")
    args = parser.parse_args()

    cap = open_camera(args.camera, WIDTH, HEIGHT, error_message=f"无法打开摄像头 {args.camera}。")
    link = WheelchairLink(
        args.serial_port, firmware="wheelchair", trace_commands=True, defer_first_battery_poll=True,
    )
    try:
        detector = create_face_landmarker(
            FACE_MODEL, min_face_detection_confidence=0.35, min_tracking_confidence=0.35,
        )
        chinese_font(20)
        started = time.perf_counter()
        flow = GazeBlinkDetector(started)
        link.open()
        print(f"链路：{link.mode}" + (f"（{link.last_error}）" if link.last_error else ""))
        frame_count = 0
        key_available_at = 0.0
        face_lost_since = None

        while True:
            frame, now, landmarks = read_face_frame(cap, detector, started, clock=time.perf_counter)
            if landmarks is not None:
                draw_points(frame, landmarks)
                face_lost_since = None
            elif face_lost_since is None:
                face_lost_since = now
            status = flow.update(now, landmarks)

            # 丢脸超时或状态机要求停车时，先清除旧动作再发送心跳。
            intent = status.command
            if face_lost_since is not None and now - face_lost_since >= FACE_LOST_STOP_SECONDS:
                intent = "停"
            if intent == "停":
                link.set_intent(intent, now=now)
            link_info = link.update(now)
            if intent and intent != "停":
                link.set_intent(intent, now=now)

            frame_count += 1
            fps = frame_count / max(now - started, 0.001)
            show_status(frame, status, now, fps, link_info)
            if not window_is_alive(WINDOW):
                break
            key, key_available_at = pressed_key(now, key_available_at, immediate_keys="q\x1b")
            if key in ("q", "\x1b"):
                break
            if key == "c":
                flow.reset(now)
                link.set_intent("停", now=now)
            if key == "i":
                flow.toggle_invert()
    finally:
        link.close()
        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
