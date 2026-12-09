"""眼部关键点 → 虹膜偏移 → 九点校准 → 屏幕落点与短轨迹。

入口每帧先调用 iris_offset()，再把结果交给 GazeTrace.update()。
校准时 update() 汇总同一目标的样本，采集完毕调用 fit_calibration()。
追踪时 update() 投影、平滑落点并维护轨迹。按键触发 begin_sample()、
reset() 和 clear_trace()。本模块只处理数据。
"""

from collections import deque
from math import hypot, tau
from statistics import median

import numpy as np

from vision.eye_geometry import LEFT_EYE, LEFT_IRIS, RIGHT_EYE, RIGHT_IRIS


Point = tuple[float, float]
TARGETS = (
    (0.50, 0.50),
    (0.14, 0.15), (0.50, 0.15), (0.86, 0.15),
    (0.14, 0.50), (0.86, 0.50),
    (0.14, 0.85), (0.50, 0.85), (0.86, 0.85),
)
SAMPLE_SETTLE_SECONDS = 0.15
SAMPLE_SECONDS = 0.65
MIN_SAMPLES = 6
TRAIL_SECONDS = 1.8
SIGNAL_HOLD_SECONDS = 0.20
# 1 Euro 自适应低通，速度单位为归一化画布坐标每秒。
MIN_CUTOFF_HZ = 0.9
VELOCITY_CUTOFF_HZ = 1.0
SPEED_GAIN = 3.5
GAZE_GAIN = 0.85  # 以画布中心为基准，缩短横向和纵向位移。


def iris_offset(landmarks, width: int, height: int) -> Point | None:
    """由双眼关键点得到局部横纵偏移。闭眼或眼部跨度不足时返回 None。"""
    if landmarks is None or len(landmarks) <= max(RIGHT_IRIS):
        return None

    offsets = []
    for contour_indices, iris_indices in ((LEFT_EYE, LEFT_IRIS), (RIGHT_EYE, RIGHT_IRIS)):
        indices = (*contour_indices, *iris_indices)
        points = np.array([(landmarks[i].x * width, landmarks[i].y * height) for i in indices])
        if not np.isfinite(points).all():
            return None

        left, right = sorted((points[0], points[3]), key=lambda point: point[0])
        across = right - left
        span = np.linalg.norm(across)
        if span < 12:
            return None
        opening = (np.linalg.norm(points[1] - points[5]) + np.linalg.norm(points[2] - points[4])) / (2 * span)
        if opening < 0.12:
            return None

        # 以眼角连线作为局部横轴，减小画面宽高比和轻微歪头带来的误差。
        horizontal = across / span
        vertical = np.array([-horizontal[1], horizontal[0]])
        offset = (points[6:].mean(axis=0) - (left + right) / 2) / span
        offsets.append((offset @ horizontal, offset @ vertical))

    x, y = np.mean(offsets, axis=0)
    return float(x), float(y)


def fit_calibration(samples: list[Point]) -> np.ndarray | None:
    """将九组虹膜偏移拟合到画布归一化坐标。偏移不足或拟合偏差过大时返回 None。"""
    features = np.asarray(samples)
    design = np.column_stack((features, np.ones(len(samples))))
    if np.any(np.ptp(features, axis=0) < (0.012, 0.007)):
        return None
    weights, _, rank, _ = np.linalg.lstsq(design, np.asarray(TARGETS), rcond=None)
    mean_error = np.linalg.norm(design @ weights - TARGETS, axis=1).mean()
    return weights if rank == 3 and mean_error <= 0.14 else None


def low_pass_alpha(cutoff_hz: float, elapsed: float) -> float:
    scaled_time = tau * cutoff_hz * elapsed
    return scaled_time / (1.0 + scaled_time)


class GazeTrace:
    """管理单次会话的校准样本、当前落点与带时间戳的轨迹。"""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        """丢弃当前校准和轨迹，从第一个目标开始。"""
        self.calibration_samples: list[Point] = []
        self.weights: np.ndarray | None = None
        self.started_at: float | None = None
        self.progress = 0.0
        self.calibration_failed = False
        self.retry_target = False
        self._frames: list[Point] = []
        self.trail: deque[tuple[float, Point | None]] = deque(maxlen=240)
        self._recent_points: deque[Point] = deque(maxlen=3)
        self.clear_trace()

    def clear_trace(self) -> None:
        """清除已绘下的轨迹及平滑历史，保留校准结果。"""
        self.trail.clear()
        self._reset_filter()

    def _reset_filter(self) -> None:
        self._recent_points.clear()
        self.point: Point | None = None
        self._last_sample: tuple[float, Point] | None = None
        self._velocity: Point = (0.0, 0.0)

    def begin_sample(self, now: float) -> None:
        """开始记录当前目标的多帧数据。"""
        if self.weights is not None or self.started_at is not None or self.calibration_failed:
            return
        self.started_at = now
        self.progress = 0.0
        self.retry_target = False
        self._frames.clear()

    def update(self, now: float, offset: Point | None) -> None:
        """每帧推进当前校准，或把眼部偏移转换成可绘制的落点。"""
        if self.weights is None:
            self._collect_sample(now, offset)
            return

        while self.trail and now - self.trail[0][0] > TRAIL_SECONDS:
            self.trail.popleft()
        timed_out = self._last_sample is not None and now - self._last_sample[0] > SIGNAL_HOLD_SECONDS
        if offset is None or timed_out:
            if self.trail and self.trail[-1][1] is not None:
                self.trail.append((now, None))
            self._recent_points.clear()
        if timed_out:
            self._reset_filter()
        if offset is None:
            return

        calibrated_point = np.array((*offset, 1.0)) @ self.weights
        raw_x, raw_y = np.clip(0.5 + (calibrated_point - 0.5) * GAZE_GAIN, 0.0, 1.0)
        observed = (float(raw_x), float(raw_y))
        self._recent_points.append(observed)
        if len(self._recent_points) == self._recent_points.maxlen:
            # 三帧取中值，滤掉单帧异常，同时保留连续两帧以上的新方向。
            x_values, y_values = zip(*self._recent_points)
            observed = (median(x_values), median(y_values))
        self.point = self._filter_point(now, observed)
        self.trail.append((now, self.point))

    def _filter_point(self, now: float, observed: Point) -> Point:
        last_sample = self._last_sample
        self._last_sample = (now, observed)
        if last_sample is None or self.point is None:
            return observed

        last_at, (last_x, last_y) = last_sample
        elapsed = max(now - last_at, 0.001)
        x, y = observed
        vx, vy = self._velocity
        velocity_alpha = low_pass_alpha(VELOCITY_CUTOFF_HZ, elapsed)
        vx += velocity_alpha * ((x - last_x) / elapsed - vx)
        vy += velocity_alpha * ((y - last_y) / elapsed - vy)
        self._velocity = (vx, vy)

        alpha = low_pass_alpha(MIN_CUTOFF_HZ + SPEED_GAIN * hypot(vx, vy), elapsed)
        previous_x, previous_y = self.point
        return previous_x + alpha * (x - previous_x), previous_y + alpha * (y - previous_y)

    def _collect_sample(self, now: float, offset: Point | None) -> None:
        """采样结束后保存中位数。可用帧不足时保留当前目标供重试。"""
        if self.started_at is None:
            return
        sampling_elapsed = now - self.started_at - SAMPLE_SETTLE_SECONDS
        if sampling_elapsed < 0:
            return
        if offset is not None:
            self._frames.append(offset)
        self.progress = min(sampling_elapsed / SAMPLE_SECONDS, 1.0)
        if self.progress < 1.0:
            return

        self.started_at = None
        self.retry_target = len(self._frames) < MIN_SAMPLES
        if self.retry_target:
            return
        x, y = np.median(self._frames, axis=0)
        self.calibration_samples.append((float(x), float(y)))
        if len(self.calibration_samples) == len(TARGETS):
            self.weights = fit_calibration(self.calibration_samples)
            self.calibration_failed = self.weights is None
