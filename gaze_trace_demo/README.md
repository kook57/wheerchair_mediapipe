# MediaPipe 视线轨迹实验

用普通摄像头估计视线在预览窗口里的落点。完成九点校准后，窗口会显示一个圆点和最近约两秒的轨迹。预览使用仓库中的 MediaPipe 人脸模型。

## 启动预览 / Start the preview

在仓库根目录打开已安装视觉依赖的 Python 环境。预览共用仓库的人脸模型和摄像头模块。

```powershell
python -m pip install -r deploy/requirements-vision.txt
python .\gaze_trace_demo\preview.py
```

Windows 启动器 `.\gaze_trace_demo\start_gaze_trace.bat` 使用当前终端的 Python。

Run these commands from the repository root. The preview uses the shared face model. Serial output to the OLED is opt-in.

## 使用

1. 点一下窗口，坐稳并正对摄像头。
2. 依次看向九个校准圆点，每看准一个按一次空格。程序等 0.15 秒后开始采样，继续看着圆点，直到它切换。
3. 校准后移动视线，观察圆点和轨迹。按 `C` 重新校准，`X` 清除轨迹，`Q` 或 `Esc` 退出。

默认使用摄像头 `0`。有多个摄像头时，在命令末尾加 `--camera 1` 切换。头部姿势、摄像头或窗口位置变化后，请重新校准。

盯住一点时，自适应滤波会压低落点抖动。视线快速移动时，滤波会加快跟随。眨眼等短暂漏检时，界面最多保留上次落点 0.20 秒，轨迹在漏检处断开。[1 Euro Filter 原论文与实现](https://gery.casiez.net/1euro/)

## 通过串口发给 STM32

用 3.3 V USB 转 TTL 模块，把模块的 TXD 接 STM32 的 PA10，GND 共地。烧录 [STM32F103C8T6 接收工程](../firmware/gaze_receiver/README.md) 后，在仓库根目录运行以下命令。把 `COM3` 改成设备管理器显示的端口。

```powershell
python .\gaze_trace_demo\preview.py --serial-port COM3
```

串口使用 115200、8N1。校准后程序最多每秒发送 20 次，用 `G,480,338` 这样的 ASCII 行表示 **960×640 预览窗口内的像素坐标**。原点在窗口左上角，X 向右，Y 向下，每行以 LF 换行。实际落点范围是 X 为 30–930、Y 为 122–554。校准、眨眼或追踪丢失时发送 `G,---,---`，即使预览短暂保留旧点，STM32 也能收到无效标记。

默认只在电脑上预览。启用串口后，STM32 把收到的预览像素坐标映射到 OLED。

## 文件 / Files

| 文件 | 用途 |
| --- | --- |
| `start_gaze_trace.bat` | 使用当前 Python 环境启动预览 |
| `preview.py` | 打开窗口、处理按键、显示校准目标和轨迹 |
| `tracking.py` | 计算虹膜偏移、拟合屏幕坐标、平滑并缓存轨迹 |
| `gaze_serial.py` | 打包并发送落点或无效标记 |
| [接收工程](../firmware/gaze_receiver/README.md) | STM32 串口接收和 OLED 显示 |
