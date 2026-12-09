"""急停准确率的改进测试（2026-12-02 新增）。

背景：实测"连眨三下急停"准确率偏低。定位到两个真因：
  1. landmarks 为 None 时 update() 提前 return，急停统计断流
     —— 而"低头用力闭眼"恰恰最容易让 MediaPipe 丢脸，于是最像急停的姿态反而统计不到
  2. EMERGENCY_MAX_CLOSED = 0.50 把紧张时 0.5~0.8 秒的闭合排除在外

对应的三条改进：
  A. _check_long_closure() 在 update() 最开头调用，丢脸也生效
  B. 新增"持续闭眼 ≥ 0.40 秒无条件急停"通道
  C. EMERGENCY_MAX_CLOSED 放宽到 0.80

这里钉住：真能停、且不该停的时候不停。
"""
import gaze_blink_confirm_demo as demo

from test_gaze_continuous import Rig, CENTER_IRIS, LID_OPEN, DT


class Rig3(Rig):
    """支持"持续闭眼指定时长"和"闭眼时直接丢脸"两种急停场景。"""

    def close_eyes(self, seconds, iris=CENTER_IRIS):
        """保持闭眼一段时间（模拟用力闭眼不动）。"""
        return self.hold(seconds, iris, 0.0)

    def close_eyes_face_lost(self, seconds):
        """闭眼闭到 MediaPipe 直接找不到脸（landmarks=None）。"""
        return self.step_none(max(1, int(round(seconds / DT))))

    def reopen(self, seconds=0.6, iris=CENTER_IRIS):
        return self.hold(seconds, iris, LID_OPEN)


def make_rig_running():
    """造一个"已经起步在前进"的场景，这样急停的停下动作才好观察。"""
    r = Rig3()
    r.calibrate()
    r.hold(0.4, CENTER_IRIS, LID_OPEN)
    r.blink(CENTER_IRIS)          # 方向+眨眼起步
    r.commands.clear()
    return r


def test_long_closure_triggers_emergency_stop():
    """持续闭眼 0.5 秒（超过 0.40 阈值）→ 必须急停，不需要连眨三下。"""
    r = make_rig_running()
    issued = r.close_eyes(0.55)
    assert "停" in issued, f"长闭眼应触发急停，实际下发 {issued}"
    assert r.detector._latched_stop is True


def test_short_blink_does_not_trigger_long_closure():
    """正常眨眼（约 0.1 秒）不能被长闭眼通道误判成急停。"""
    r = make_rig_running()
    assert r.detector._latched_stop is False
    r.close_eyes(0.10)
    assert r.detector._latched_stop is False, "一次自然眨眼不该触发长闭眼急停"


def test_long_closure_works_even_when_face_lost():
    """闭眼闭到丢脸 → 长闭眼统计仍要生效（改进 A 的核心）。

    原实现里 landmarks=None 直接 return，这条路径完全统计不到。
    """
    r = make_rig_running()
    r.close_eyes(0.15)                    # 先闭眼（此时还能看见脸）
    r.close_eyes_face_lost(0.55)          # 闭到丢脸，并继续超时
    assert r.detector._emergency_until > float("-inf"), "丢脸期间长闭眼通道必须触发"
    assert r.detector._latched_stop is True


def test_medium_closure_also_counts_as_quick_blink():
    """0.4~0.5 秒的闭合既要计入快速眨眼、又会触发长闭眼急停（两条通道重叠）。

    这是**有意的**设计：急停方向上两条通道同时生效没有危害（都是停车）。
    用 _close_serial（单调递增的"闭合完成"计数）而不是 _quick_closes 的长度，
    因为急停触发时 _quick_closes 会被 clear()，长度不可靠。
    """
    r = make_rig_running()
    before = r.detector._close_serial
    r.close_eyes(0.45)                    # 刚过 0.40，也短于 0.50 的计数上限
    # 先确认：闭到这里长闭眼通道已经把它停了（_emergency_until 被推后）
    assert r.detector._emergency_until > r.t - 1.0, (
        f"0.45 秒应触发长闭眼急停，实际提示：{r.detector._message}"
    )
    assert "持续闭眼" in r.detector._message, (
        f"停车原因应是长闭眼，实际：{r.detector._message}"
    )
    r.reopen(0.10)                        # _close_serial 在"睁开那一刻"才递增
    assert r.detector._close_serial > before, "0.45 秒闭合应计入快速眨眼"


def test_slow_blink_below_long_threshold_does_not_stop():
    """0.30 秒的"偏慢眨眼"不该触发**长闭眼**急停 —— 这是 0.40 阈值的意义所在。

    注意：连续驾驶模式下"行驶中眨眼 = 停车"是另一条规则（见 _handle_blink_toggle），
    所以这里不能断言 _latched_stop 为 False，只能断言停车原因不是"持续闭眼"。
    """
    r = make_rig_running()
    before = r.detector._close_serial
    r.close_eyes(0.30)
    r.reopen(0.10)
    assert r.detector._close_serial > before, "0.30 秒应计入快速眨眼"
    assert "持续闭眼" not in r.detector._message, (
        f"0.30 秒短于 0.40，不该由长闭眼通道停车，实际提示：{r.detector._message}"
    )


def test_very_long_closure_not_counted_as_blink():
    """超长闭眼（2.0 秒，远超 0.50 计数上限）不该计入快速眨眼，避免误刷三连眨计数。"""
    r = make_rig_running()
    before = r.detector._close_serial
    r.close_eyes(2.00)
    r.reopen(0.10)
    assert r.detector._close_serial == before, "超长闭眼不应计入快速眨眼"
