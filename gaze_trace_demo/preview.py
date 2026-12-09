"""用摄像头在独立窗口预览二维视线。

启动时 main() 打开摄像头并加载 Face Landmarker。
每帧调用 read_face_frame() → iris_offset() → GazeTrace.update() → render()，
再读取按键。指定串口时向显示板发送坐标。数据流为 BGR 图像 → 眼部关键点 → 二维偏移 → 画布落点与轨迹。
"""

import argparse
from pathlib import Path
import sys
import time

import cv2
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from camera.video_input import open_camera
from common.paths import FACE_MODEL
from common.preview_ui import chinese_font, pressed_key, window_is_alive
from vision.mediapipe_video import create_face_landmarker, read_face_frame

from tracking import GazeTrace, Point, TARGETS, TRAIL_SECONDS, iris_offset


WINDOW = "MediaPipe Gaze Trace"
WIDTH, HEIGHT = 960, 640
PLOT_LEFT, PLOT_TOP, PLOT_RIGHT, PLOT_BOTTOM = 30, 122, 930, 554


def canvas_point(point: Point) -> tuple[int, int]:
    """将画布归一化坐标转换成窗口像素。"""
    x, y = point
    return round(PLOT_LEFT + x * (PLOT_RIGHT - PLOT_LEFT)), round(PLOT_TOP + y * (PLOT_BOTTOM - PLOT_TOP))


def draw_trace(canvas, trace: GazeTrace, now: float) -> None:
    """绘制渐隐的轨迹和当前落点，遇到缺失帧时断开连线。"""
    previous = None
    for at, point in trace.trail:
        if point is None:
            previous = None
            continue
        pixel = canvas_point(point)
        if previous is not None:
            fade = 1 - min((now - at) / TRAIL_SECONDS, 1.0)
            color = (round(65 + 165 * fade), round(60 + 140 * fade), round(34 + 35 * fade))
            cv2.line(canvas, previous, pixel, color, 3, cv2.LINE_AA)
        previous = pixel

    if trace.point is not None:
        pixel = canvas_point(trace.point)
        cv2.circle(canvas, pixel, 13, (237, 215, 93), 1, cv2.LINE_AA)
        cv2.circle(canvas, pixel, 5, (255, 237, 166), -1, cv2.LINE_AA)


def render(trace: GazeTrace, now: float, has_signal: bool) -> np.ndarray:
    """为校准或追踪状态绘制画布和当前操作提示。"""
    canvas = np.full((HEIGHT, WIDTH, 3), (26, 22, 17), dtype=np.uint8)
    cv2.rectangle(canvas, (PLOT_LEFT, PLOT_TOP), (PLOT_RIGHT, PLOT_BOTTOM), (37, 31, 22), -1)
    for split in (1 / 3, 2 / 3):
        cv2.line(canvas, canvas_point((split, 0)), canvas_point((split, 1)), (57, 48, 37))
        cv2.line(canvas, canvas_point((0, split)), canvas_point((1, split)), (57, 48, 37))
    cv2.rectangle(canvas, (PLOT_LEFT, PLOT_TOP), (PLOT_RIGHT, PLOT_BOTTOM), (80, 65, 46), 1)

    if trace.weights is not None:
        draw_trace(canvas, trace, now)
        if has_signal:
            instruction = "移动视线，观察落点和轨迹"
        elif trace.point is not None:
            instruction = "双眼信号暂失，短暂保留上次落点"
        else:
            instruction = "暂未检测到有效双眼信号，请睁眼并面向摄像头"
    elif trace.calibration_failed:
        instruction = "校准未通过。保持头部稳定，按 C 重试"
    else:
        index = len(trace.calibration_samples)
        pixel = canvas_point(TARGETS[index])
        cv2.circle(canvas, pixel, 22, (64, 132, 183), 1, cv2.LINE_AA)
        cv2.circle(canvas, pixel, 6, (106, 209, 255), -1, cv2.LINE_AA)
        step = f"校准 {index + 1}/{len(TARGETS)}"
        if trace.started_at is not None:
            cv2.ellipse(canvas, pixel, (22, 22), -90, 0, 360 * trace.progress, (106, 209, 255), 3, cv2.LINE_AA)
            message = "请盯住圆点" if trace.progress == 0.0 else "采样中，请继续盯住圆点"
            instruction = f"{step} · {message}"
        elif trace.retry_target:
            instruction = f"{step} · 有效画面不足，看着圆点再按一次空格"
        else:
            instruction = f"{step} · 看向圆点，然后按空格"

    text_image = Image.fromarray(cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(text_image)
    draw.text((30, 23), "视线轨迹", font=chinese_font(34), fill=(234, 243, 251))
    draw.text((31, 78), instruction, font=chinese_font(21), fill=(185, 210, 230))
    signal = "双眼信号有效" if has_signal else "等待双眼信号"
    signal_color = (125, 228, 181) if has_signal else (255, 199, 115)
    draw.text((930, 38), signal, font=chinese_font(18), fill=signal_color, anchor="ra")
    draw.text((31, 582), "空格  采样     C  重新校准     X  清除轨迹     Q  退出", font=chinese_font(18), fill=(160, 182, 203))
    return cv2.cvtColor(np.asarray(text_image), cv2.COLOR_RGB2BGR)


def main() -> None:
    """启动摄像头预览，处理校准、清屏与退出按键。"""
    parser = argparse.ArgumentParser(description="MediaPipe 二维视线轨迹预览")
    parser.add_argument("--camera", type=int, default=0, help="摄像头编号，默认 0")
    parser.add_argument("--serial-port", metavar="COM", help="发送视线坐标的串口，例如 COM3")
    args = parser.parse_args()

    cap = open_camera(
        args.camera, 960, 540,
        error_message=f"无法打开摄像头 {args.camera}，请检查摄像头权限、编号和其他应用占用。",
    )
    transmitter = None
    try:
        if args.serial_port:
            from gaze_serial import BAUDRATE, GazeSerial

            transmitter = GazeSerial(args.serial_port)
            print(f"视线坐标串口 {args.serial_port}，{BAUDRATE} 波特", flush=True)
        detector = create_face_landmarker(FACE_MODEL)
        trace = GazeTrace()
        started = time.perf_counter()
        key_available_at = 0.0
        cv2.namedWindow(WINDOW, cv2.WINDOW_AUTOSIZE)
        while True:
            frame, now, landmarks = read_face_frame(cap, detector, started, clock=time.perf_counter)
            height, width = frame.shape[:2]
            offset = iris_offset(landmarks, width, height)
            trace.update(now, offset)
            if transmitter is not None:
                # 预览允许短暂保留旧位置。串口只发送这帧有效眼部信号对应的落点。
                position = canvas_point(trace.point) if offset is not None and trace.point is not None else None
                transmitter.send(now, position)
            cv2.imshow(WINDOW, render(trace, now, offset is not None))

            key, key_available_at = pressed_key(now, key_available_at, immediate_keys="q\x1b")
            if key in ("q", "\x1b") or not window_is_alive(WINDOW):
                break
            if key == " ":
                trace.begin_sample(now)
            elif key == "c":
                trace.reset()
            elif key == "x":
                trace.clear_trace()
    finally:
        cap.release()
        cv2.destroyAllWindows()
        if transmitter is not None:
            transmitter.close()


if __name__ == "__main__":
    main()
