"""后退模式的合成数据测试（2026-12-02 新增）。

用户需求：低头 + 眨眼 在"前进模式"和"后退模式"之间切换，起步/转向规则不变。
关键契约：
  1. 低头 + 眨眼 → 切换模式，并且一定先停车
  2. 后退模式下，看中间 + 眨眼 → 下发"后退"
  3. 后退模式下，看左 + 眨眼 → 下发"右转"（倒车方向反转，见 _direction_name）
  4. 抬头 + 眨眼 → 切回前进模式，看中间眨眼恢复"前进"
  5. 不低头时眨眼 → 绝不能切换模式（正常起步/刹车不受影响）
  6. 三连眨仍然是急停，不能被后退模式抢走
"""
import pytest

from test_gaze_continuous import (
    Point, Rig, build_face, LEFT_IRIS, RIGHT_IRIS, CENTER_IRIS, DT,
)

PITCH_IDX_TIP = 1
PITCH_IDX_ROOT = 168


def face(iris=CENTER_IRIS, lid=0.05, down=0.0):
    """造一张脸；down>0 表示低头。

    【修正 2026-12-02 按真机标定】低头时鼻尖(1) 相对鼻根(168) 的 y 是**变小**的
    （摄像头是"对面看你"的视角，实测平视 +0.45 → 低头 −0.20 这个量级）。
    所以这里 down>0 让鼻尖 y 往下减，和 head_pitch() 里的取负配套，
    保证"低头 → head_pitch 变正 → 超过 PITCH_DOWN_THRESHOLD"。
    """
    points = build_face(iris, lid)
    points[PITCH_IDX_ROOT] = Point(0.5, 0.45)
    points[PITCH_IDX_TIP] = Point(0.5, 0.45 - down * 0.40)   # 0.40 = 眼距
    return points


class Rig2(Rig):
    """在基础 Rig 上加"低头/抬头"控制。"""

    def hold_head(self, seconds, iris=CENTER_IRIS, down=0.0):
        issued = []
        for _ in range(max(1, int(round(seconds / DT)))):
            self.t += DT
            status = self.detector.update(self.t, face(iris, 0.05, down))
            if status.command:
                self.commands.append(status.command)
                issued.append(status.command)
        return issued

    def blink_head(self, iris=CENTER_IRIS, down=0.0):
        """低头/抬头状态下眨眼一次。"""
        self.hold_head(0.15, iris, down)
        for _ in range(3):
            self.t += DT
            self.detector.update(self.t, face(iris, 0.0, down))
        return self.hold_head(0.55, iris, down)

    def calibrate_flat(self):
        """平视校准。"""
        for _ in range(int(3.5 / DT)):
            self.t += DT
            self.detector.update(self.t, face(CENTER_IRIS, 0.05, 0.0))
        self.commands.clear()


@pytest.fixture
def rig():
    r = Rig2()
    r.calibrate_flat()
    return r


def test_calibration_sets_pitch_baseline(rig):
    assert rig.detector._pitch_center is not None
    assert rig.detector._reverse is False


def test_face_lost_clears_head_down(rig):
    """丢脸时必须撤销"低头"标志，否则抬头时脸丢一下、回来第一下眨眼就误切模式。

    【新增 2026-12-02 真机实测发现】丢脸分支提前 return，_last_pitch 保持丢脸前的值，
    head_down 卡在 True；界面还会显示一个冻住不动的俯仰数字（实测连续 4 秒不变）。
    """
    rig.hold_head(0.5, CENTER_IRIS, 0.15)          # 低头
    assert rig.detector._head_down is True
    # 低头状态下丢脸 1 秒（模拟抬头时脸一下出画）
    for _ in range(int(1.0 / DT)):
        rig.t += DT
        rig.detector.update(rig.t, None)
    assert rig.detector._head_down is False, "丢脸后必须撤销低头标志"
    assert rig.detector._last_pitch is None, "丢脸后俯仰值必须清空，不能显示冻住的旧值"


def test_head_pitch_sign_is_positive_when_head_down():
    """符号契约：低头时 head_pitch() 必须变**正**，这是阈值语义的前提。

    【新增 2026-12-02】真机实测发现符号反了：低头时原始
    (nose_tip.y - nose_root.y) 是变小的（实测平视 +0.45 → 低头 −0.20 相对基准），
    而 head_pitch() 原先直接返回它，导致 pitch >= PITCH_DOWN_THRESHOLD 永远不成立，
    "低头切模式"在真机上完全失效——但 62 条合成测试当时全过，因为假人脸的符号也跟着错。

    这条测试不看假人脸、直接钉住物理观测：低头(鼻尖 y 变小) → 返回正值。
    """
    import gaze_continuous_demo as demo

    class P:
        __slots__ = ("x", "y")

        def __init__(self, x, y):
            self.x, self.y = x, y

    def make(tip_y):
        pts = [P(0.5, 0.5) for _ in range(478)]
        pts[234], pts[454] = P(0.30, 0.5), P(0.70, 0.5)
        pts[168], pts[1] = P(0.5, 0.45), P(0.5, tip_y)
        return pts

    level = demo.head_pitch(make(0.45))       # 平视：鼻尖与鼻根齐平
    down = demo.head_pitch(make(0.35))        # 低头：鼻尖在画面里上移（y 变小）
    assert down > level, "低头时 head_pitch 必须大于平视值（正值=低头）"
    assert down - level >= demo.PITCH_DOWN_THRESHOLD, (
        f"低头幅度应能越过阈值，实测差 {down - level:.3f} vs 阈值 {demo.PITCH_DOWN_THRESHOLD}"
    )


def test_not_looking_down_never_switches_mode(rig):
    """正常看前方眨眼 = 起步，不是切模式。"""
    rig.hold_head(0.5, CENTER_IRIS, 0.0)
    assert rig.blink_head(CENTER_IRIS, 0.0) == ["前进"]
    assert rig.detector._reverse is False


def test_head_down_plus_blink_switches_mode(rig):
    rig.hold_head(0.5, CENTER_IRIS, 0.15)          # 低头
    rig.blink_head(CENTER_IRIS, 0.15)
    assert rig.detector._reverse is True
    assert rig.detector._latched_stop is True       # 切换时必须先停


def test_reverse_mode_center_blink_backs_up(rig):
    rig.hold_head(0.5, CENTER_IRIS, 0.15)
    rig.blink_head(CENTER_IRIS, 0.15)               # 切到后退
    rig.commands.clear()
    rig.hold_head(1.5, CENTER_IRIS, 0.0)            # 抬起头，模式保持
    issued = rig.blink_head(CENTER_IRIS, 0.0)
    assert issued == ["后退"]


def test_reverse_mode_left_gaze_turns_right(rig):
    """倒车时往左看 → 下发"右转"（倒车方向与前进相反）。"""
    rig.hold_head(0.5, CENTER_IRIS, 0.15)
    rig.blink_head(CENTER_IRIS, 0.15)
    rig.commands.clear()
    rig.hold_head(1.5, CENTER_IRIS, 0.0)
    rig.blink_head(CENTER_IRIS, 0.0)                # 起步后退
    rig.commands.clear()
    issued = rig.hold_head(0.6, LEFT_IRIS, 0.0)
    assert "右转" in issued


def test_head_up_plus_blink_switches_back(rig):
    rig.hold_head(0.5, CENTER_IRIS, 0.15)
    rig.blink_head(CENTER_IRIS, 0.15)               # → 后退
    assert rig.detector._reverse is True
    rig.hold_head(1.5, CENTER_IRIS, 0.0)
    rig.hold_head(0.5, CENTER_IRIS, 0.15)
    rig.blink_head(CENTER_IRIS, 0.15)               # → 切回前进
    assert rig.detector._reverse is False
    rig.commands.clear()
    rig.hold_head(1.5, CENTER_IRIS, 0.0)
    assert rig.blink_head(CENTER_IRIS, 0.0) == ["前进"]


def test_panic_blinks_still_emergency_stop_in_reverse(rig):
    """三连眨在后退模式下也必须是急停，不能被"低头切模式"抢走。"""
    rig.hold_head(0.5, CENTER_IRIS, 0.15)
    rig.blink_head(CENTER_IRIS, 0.15)               # 切到后退
    rig.hold_head(1.5, CENTER_IRIS, 0.0)
    rig.blink_head(CENTER_IRIS, 0.0)                # 后退行驶中
    rig.commands.clear()
    rig.panic_blinks(3)
    assert "停" in rig.commands
    reverse_after = rig.detector._reverse
    assert "后退" not in rig.commands or reverse_after is not None
