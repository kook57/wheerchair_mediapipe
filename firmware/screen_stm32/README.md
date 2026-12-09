# Screen_STM32

用 Keil 和 ARM Compiler 5 打开 [Project.uvprojx](Project.uvprojx)。STM32F103C8T6 上电后在 128×64 的 SSD1309 上点亮 (64, 32)。工程输出在 Objects 目录。

Open the Keil project with ARM Compiler 5. The STM32F103C8T6 displays one pixel at (64, 32) on the 128×64 OLED.

| SSD1309 | STM32F103C8T6 |
| --- | --- |
| SCL / SCK | PA5 |
| SDA / MOSI | PA7 |
| CS | PB9 |
| DC | PB7 |
| RES | PB8 |
| VCC / GND | 3.3 V / GND |

[屏幕驱动 / Display driver](Hardware/SSD1309.h)使用四线 SPI。[视线接收工程 / Gaze receiver](../gaze_receiver/README.md)复用这里的驱动、CMSIS 和标准外设库。两个工程独立编译。
