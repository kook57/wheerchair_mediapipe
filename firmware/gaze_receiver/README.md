# STM32F103C8T6 视线坐标接收

用 Keil 打开 [GazeReceiver.uvprojx](GazeReceiver.uvprojx)，编译并通过 ST-LINK 烧录。工程使用 STM32F10x 标准外设库和 ARMCC 5，串口收到的视线由 SSD1309 显示成圆点。编译产物在 Objects/GazeReceiver.hex。

接收工程复用 [Screen_STM32](../screen_stm32/README.md) 的 SSD1309 驱动、CMSIS 和标准外设库。

## 接线 / Wiring

| 模块 | 信号 | STM32F103C8T6 |
|---|---|---|
| USB 转 TTL（3.3 V 信号） | TXD | PA10，USART1 RX |
| USB 转 TTL | GND | GND |
| SSD1309 | SCL | PA5 |
| SSD1309 | SDA | PA7 |
| SSD1309 | CS | PB9 |
| SSD1309 | DC | PB7 |
| SSD1309 | RES | PB8 |
| SSD1309 | VCC / GND | 3.3 V / GND |

STM32 另行供电时，串口模块只需接 TXD 和 GND。屏幕按四线 SPI 模式接线。[屏幕引脚定义](../screen_stm32/Hardware/SSD1309.h)

## 看效果

OLED 的分辨率为 128×64，X 为 0–127，Y 为 0–63。[gaze_grid_ui.h](src/gaze_grid_ui.h) 在 X=42、85 和 Y=21、42 画线，将屏幕分成 3×3。上电后先显示九格，收到视线坐标后在格线上叠画落点。

在电脑端启动[视线预览](../../gaze_trace_demo/README.md)并加上 `--serial-port COM3`，用实际端口替换 `COM3`。完成九点校准后，屏幕显示收到的落点。接收器把预览窗口的绘图区 X 30–930、Y 122–554 映射到 OLED，四周留有画点空间。收到无效标记或超过 300 ms 未收到有效帧时，屏幕只显示九宫格。

也可先用串口工具以 115200、8N1 每 100 ms 发送一次 `G,480,338`，并选择追加换行。OLED 应在中间显示圆点。程序按 USART1 中断收包，在主循环刷新屏幕。

这个工程适合单独测试坐标和屏幕。两份可移植的协议解析文件是 [gaze_packet.c](src/gaze_packet.c) 和 [gaze_packet.h](src/gaze_packet.h)。
