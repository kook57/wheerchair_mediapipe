"""连续驾驶模式的合成数据回归测试（2026-12-01 按用户实测反馈定的规则）。

用"假人脸"按 30fps 一帧一帧喂给 GazeBlinkDetector，验证下面这几条**行为契约**：

  1. 校准完成、视线乱扫 → 车不能自己动（必须"方向 + 眨眼"才起步）
  2. 看着左边眨眼 → 左转起步
  3. 起步后看右边 → 直接右转，**不需要眨眼**
  4. 转向中视线回正 → 立即停车，**不是**继续前进
  5. 停车后视线在中间 → 依然不动（前进必须眨眼）
  6. 中间 + 眨眼 → 前进；前进中保持中间 → 不会自己停
  7. 1.2 秒内连眨 3 次 → 任何状态都强制停车
  8. 停车状态下"恐慌连眨"不能把车开出去（起步有 0.3 秒确认窗口）

为什么要有这份测试：这些规则是肉眼在轮椅上试出来的，改一行参数就可能退化，
用合成数据把它们钉死，改完立刻能知道有没有破坏用户要的手感。
"""
import pytest

from gaze_continuous_demo import GazeBlinkDetector

FPS = 30.0
DT = 1.0 / FPS
EYE_WIDTH = 0.06          # 假眼睛的宽度（归一化坐标）
LID_OPEN = 0.05           # 睁眼时上下眼睑间距 → EAR = 0.05/0.06 = 0.83
CENTER_IRIS = 0.5         # 虹膜在眼角之间的位置：0.5 = 正前方
LEFT_IRIS = 0.30          # ≈ -29°
RIGHT_IRIS = 0.70         # ≈ +29°

LEFT_CORNERS = (33, 133)
RIGHT_CORNERS = (362, 263)
EYE_INDICES = ([33, 160, 158, 133, 153, 144], [362, 385, 387, 263, 373, 380])


class Point:
    """假关键点：判定逻辑只读 .x / .y。"""

    __slots__ = ("x", "y")

    def __init__(self, x: float, y: float) -> None:
        self.x, self.y = x, y


def _place_eye(points, indices, iris_indices, x0: float, iris_ratio: float, lid: float) -> None:
    """摆一只眼睛：6 个轮廓点 + 5 个虹膜点。lid=0 表示闭眼。"""
    p0, p1, p2, p3, p4, p5 = indices
    points[p0] = Point(x0, 0.5)
    points[p1] = Point(x0 + EYE_WIDTH * 0.25, 0.5 - lid / 2)
    points[p2] = Point(x0 + EYE_WIDTH * 0.75, 0.5 - lid / 2)
    points[p3] = Point(x0 + EYE_WIDTH, 0.5)
    points[p4] = Point(x0 + EYE_WIDTH * 0.75, 0.5 + lid / 2)
    points[p5] = Point(x0 + EYE_WIDTH * 0.25, 0.5 + lid / 2)
    for index in iris_indices:
        points[index] = Point(x0 + iris_ratio * EYE_WIDTH, 0.5)


def build_face(iris: float = CENTER_IRIS, lid: float = LID_OPEN):
    """造一副 478 点假人脸：双眼 + 鼻尖 + 两侧脸颊（头部偏转恒为 0）。"""
    points = [Point(0.5, 0.5) for _ in range(478)]
    points[234] = Point(0.30, 0.5)          # 左脸颊边缘
    points[454] = Point(0.70, 0.5)          # 右脸颊边缘
    points[1] = Point(0.50, 0.45)           # 鼻尖：正中 → head_yaw() = 0
    _place_eye(points, EYE_INDICES[0], [468, 469, 470, 471, 472], 0.30, iris, lid)
    _place_eye(points, EYE_INDICES[1], [473, 474, 475, 476, 477], 0.64, iris, lid)
    return points


class Rig:
    """把"按帧推进 + 记录下发的指令"包起来，测试里只写行为，不写时间戳。"""

    def __init__(self) -> None:
        self.detector = GazeBlinkDetector(0.0)
        self.t = 0.0
        self.commands: list[str] = []      # 依次下发的指令（"停" 也算）

    def step(self, frames: int, iris: float = CENTER_IRIS, lid: float = LID_OPEN) -> list[str]:
        issued = []
        for _ in range(frames):
            self.t += DT
            status = self.detector.update(self.t, build_face(iris, lid))
            if status.command:
                self.commands.append(status.command)
                issued.append(status.command)
        return issued

    def hold(self, seconds: float, iris: float = CENTER_IRIS, lid: float = LID_OPEN) -> list[str]:
        return self.step(max(1, int(round(seconds / DT))), iris, lid)

    def step_none(self, frames: int) -> list[str]:
        """喂 landmarks=None，模拟识别不到人脸。"""
        issued = []
        for _ in range(frames):
            self.t += DT
            status = self.detector.update(self.t, None)
            if status.command:
                self.commands.append(status.command)
                issued.append(status.command)
        return issued

    def calibrate(self) -> None:
        """校准 3 秒（看正中间），然后清空指令记录，测试从"已停车"开始。"""
        self.hold(3.2)
        assert self.detector._center is not None, "校准没完成，后面全是无效测试"
        self.commands.clear()

    def blink(self, iris: float = CENTER_IRIS) -> list[str]:
        """一次自然眨眼：睁 0.15s → 闭 0.10s → 睁开 0.50s。

        后面那 0.50 秒不是闲的：起步要过 0.35 秒确认窗才会真正下发指令，
        不把这段等满，测试会误判成"眨眼没用"。刹车是立刻下发的，不受影响。
        返回整个过程里下发的指令。
        """
        issued = self.hold(0.15, iris, LID_OPEN)
        issued += self.step(3, iris, 0.0)
        issued += self.hold(0.50, iris, LID_OPEN)
        return issued

    def panic_blinks(self, count: int = 3, iris: float = CENTER_IRIS) -> None:
        """恐慌连眨：每 0.15 秒闭合一次，密集到正常眨眼状态机都来不及计数。"""
        for _ in range(count):
            self.step(1, iris, 0.0)
            self.step(3, iris, LID_OPEN)

    @property
    def message(self) -> str:
        return self.detector._message

    @property
    def latched(self) -> bool:
        return self.detector._latched_stop


# ---------------------------- 1) 不会自己动 ----------------------------


def test_calibration_leaves_chair_stopped():
    rig = Rig()
    rig.calibrate()
    assert rig.latched is True
    assert rig.commands == []


def test_gaze_sweep_alone_never_starts_chair():
    """校准完后随便看左看右看中间，只要不眨眼，车一步都不能动。"""
    rig = Rig()
    rig.calibrate()
    assert rig.hold(0.6, LEFT_IRIS) == []
    assert rig.hold(0.6, RIGHT_IRIS) == []
    assert rig.hold(0.6, CENTER_IRIS) == []
    assert rig.latched is True


# ---------------------------- 2) 方向 + 眨眼起步 ----------------------------


def test_look_left_then_blink_starts_left():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, LEFT_IRIS)
    assert rig.commands == []                 # 只是看，不会动
    assert "左转" in rig.blink(LEFT_IRIS)
    assert rig.latched is False


def test_look_right_then_blink_starts_right():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, RIGHT_IRIS)
    issued = rig.blink(RIGHT_IRIS)
    assert issued == ["右转"]


def test_center_then_blink_starts_forward():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    assert rig.blink(CENTER_IRIS) == ["前进"]


# ---------------------------- 3) 起步后直接换向 ----------------------------


def test_turn_to_other_side_needs_no_blink():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, LEFT_IRIS)
    rig.blink(LEFT_IRIS)
    rig.commands.clear()

    # 从"左转行驶中"改为看右边：不需要眨眼
    assert rig.hold(0.6, RIGHT_IRIS) == ["右转"]
    # 再改回左边：同样不需要眨眼
    assert rig.hold(0.6, LEFT_IRIS) == ["左转"]


# ---------------------------- 4) 回正即停 ----------------------------


def test_returning_to_center_while_turning_stops():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, LEFT_IRIS)
    rig.blink(LEFT_IRIS)
    rig.commands.clear()

    assert rig.hold(0.6, CENTER_IRIS) == ["停"]
    assert rig.latched is True
    # 停住之后视线还在中间 → 绝不能再下发"前进"
    assert rig.hold(1.0, CENTER_IRIS) == []


def test_turning_left_does_not_creep_forward():
    """左转过程中视线一直在左侧，指令里不能出现"前进"把车顶出去。"""
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, LEFT_IRIS)
    rig.blink(LEFT_IRIS)
    rig.commands.clear()
    rig.hold(2.0, LEFT_IRIS)
    assert "前进" not in rig.commands


# ---------------------------- 5) 前进需要眨眼 ----------------------------


def test_forward_requires_blink_after_stop():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, LEFT_IRIS)
    rig.blink(LEFT_IRIS)
    rig.hold(0.6, CENTER_IRIS)                 # 回正 → 停
    assert rig.latched is True
    rig.commands.clear()
    assert rig.hold(1.0, CENTER_IRIS) == []    # 光回正不会前进
    assert rig.blink(CENTER_IRIS) == ["前进"]


def test_forward_keeps_running_while_centered():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)
    rig.commands.clear()
    assert rig.hold(2.0, CENTER_IRIS) == []    # 前进中保持中间 → 不停
    assert rig.latched is False


def test_blink_while_driving_stops():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)
    rig.commands.clear()
    assert "停" in rig.blink(CENTER_IRIS)
    assert rig.latched is True


# ---------------------------- 6) 紧急连眨 ----------------------------


def test_panic_blinks_force_stop_while_driving():
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)
    rig.commands.clear()
    rig.panic_blinks(3)
    assert "停" in rig.commands
    assert rig.latched is True


def test_panic_blinks_cannot_start_a_parked_chair():
    """停车状态下恐慌连眨（用户最容易做的动作）绝不能把车开出去。

    允许下发"停"（重复叫停无害，反而更安全），但绝不能出现任何行驶指令。
    """
    rig = Rig()
    rig.calibrate()
    rig.panic_blinks(3)
    assert [c for c in rig.commands if c != "停"] == [], f"恐慌连眨竟下发了 {rig.commands}"
    assert rig.latched is True


def test_single_blink_still_starts_after_cooldown():
    """急停冷却结束后，正常单次眨眼要能重新起步（否则人会被锁死）。"""
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)
    rig.panic_blinks(3)
    assert rig.latched is True
    rig.commands.clear()
    rig.hold(1.6, CENTER_IRIS)                 # 等过冷却
    assert rig.blink(CENTER_IRIS) == ["前进"]


# ---------------------------- 9) 丢脸的两种处理 ----------------------------


def test_long_face_loss_parks_the_chair_and_latches():
    """人低头/转头超过 0.3 秒 → 必须停车并锁住。

    不锁住的后果：脸回来那一刻车按旧方向自己冲出去，人根本没眨眼。
    """
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)
    rig.commands.clear()

    assert "停" in rig.step_none(12)           # 0.4 秒丢脸
    assert rig.latched is True
    # 脸回来了，什么都不眨眼 → 车不能动
    rig.commands.clear()
    assert rig.hold(1.0, CENTER_IRIS) == []
    # 眨眼才重新起步
    assert rig.blink(CENTER_IRIS) == ["前进"]


def test_short_face_loss_does_not_stop():
    """1~2 帧的偶发丢脸（低置信度时很常见）不能当成刹车，否则车会莫名停。"""
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)
    rig.commands.clear()

    assert rig.step_none(1) == []
    assert rig.hold(0.3, CENTER_IRIS) == []
    assert rig.latched is False


# ---------------------------- 10) 角度换算 ----------------------------


@pytest.mark.parametrize("iris, expected", [
    (CENTER_IRIS, "前进"),
    (LEFT_IRIS, "左转"),
    (RIGHT_IRIS, "右转"),
])
def test_angle_thresholds_map_to_directions(iris, expected):
    rig = Rig()
    rig.calibrate()
    rig.hold(0.6, iris)
    assert rig.detector._raw_choice == expected


def test_small_drift_inside_deadzone_is_forward():
    """3° 的自然漂移不能算转向（否则整天自己左右打方向）。"""
    rig = Rig()
    rig.calibrate()
    rig.hold(0.6, CENTER_IRIS + 3.0 / 145.0)
    assert rig.detector._raw_choice == "前进"


@pytest.mark.parametrize("deg", [8.0, 10.0, 11.0])
def test_glancing_does_not_turn(deg):
    """【新增 2026-12-02 按实机反馈】"稍微偏一点就转"太灵敏，正前方容错区已加宽。

    实机上眼睛轻瞟一下屏幕边上（约 8~11°）以前正好卡在 15° 阈值附近来回跳，
    体感就是"稍微偏一点车就转"。现在阈值提到 22°、正前区 12°，这一带必须稳判"前进"。
    11° 这个点是特意取的：老的归一化阈值 SIDE_THRESHOLD=0.075 恰好折合 10.9°。
    """
    rig = Rig()
    rig.calibrate()
    rig.hold(0.6, CENTER_IRIS + deg / 145.0)
    assert rig.detector._raw_choice == "前进", f"{deg}° 的轻微瞟视不该触发转向"


def test_turn_threshold_is_not_single_sided():
    """回差必须存在：转向阈值要明显高于回正阈值，否则边界上会左右乱切。"""
    import gaze_continuous_demo as demo
    assert demo.TURN_ANGLE_DEG > demo.DEADZONE_DEG
    assert demo.TURN_ANGLE_DEG - demo.DEADZONE_DEG >= 8.0, (
        f"回差带太窄（{demo.TURN_ANGLE_DEG - demo.DEADZONE_DEG}°），阈值附近会来回抖"
    )


# ---------------------------- 8) 响应速度 ----------------------------


def _latency_ms(rig: Rig, iris: float, limit: int = 40) -> float | None:
    """从"眼睛切到 iris"到"第一条指令下发"用了多少毫秒。"""
    rig.commands.clear()
    start = rig.t
    for _ in range(limit):
        if rig.step(1, iris):
            return (rig.t - start) * 1000.0
    return None


def test_turn_latency_under_250ms():
    """转向指令的纯软件延迟必须压住 250ms。

    用户实测的痛点是"想左转但距离不够，撞上去了"——这部分延迟是能省下来的，
    之前虹膜平滑 5 帧 + 稳定 0.15 秒叠起来要 300ms。以后谁再往上加参数，这条会红。
    """
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, CENTER_IRIS)
    rig.blink(CENTER_IRIS)                     # 前进
    ms = _latency_ms(rig, RIGHT_IRIS)
    assert ms is not None, "40 帧内都没下发右转"
    assert ms <= 250, f"转向延迟 {ms:.0f} ms，太慢"


def test_return_to_center_stop_latency_under_250ms():
    """回正停车同样是安全相关，必须快。"""
    rig = Rig()
    rig.calibrate()
    rig.hold(0.5, LEFT_IRIS)
    rig.blink(LEFT_IRIS)                       # 左转
    ms = _latency_ms(rig, CENTER_IRIS)
    assert ms is not None, "40 帧内都没停下"
    assert ms <= 250, f"回正停车延迟 {ms:.0f} ms，太慢"
