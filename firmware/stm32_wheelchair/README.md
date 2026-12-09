# STM32F103C8T6 轮椅主控

这个工程用 STM32Cube HAL 移植 [Arduino 修订版](../wheelchair_controller/wheelchair_controller.ino) 的串口协议。电脑或香橙派上的 Python 继续以 9600、8N1 发送换行结尾的指令。方向、差速和电池回包可以沿用现有的 `wheelchair` 协议。

| 指令 | 行为 |
|---|---|
| `S` / `0` | 立即把两路输出置零。联锁闭合且电压正常时允许接收下一条运动指令。 |
| `F` / `1`、`B` / `2` | 前进、后退 |
| `L`、`R` | 原地左右转 |
| `3`、`4` | 左轮或右轮半速 |
| `GET_DATA` | 返回如 `BATTERY:83,240`，表示估计电量 83% 和 24.0 V。测量无效时返回 `Battery measurement unavailable`。 |

固件开机后先等安全输入有效及一次 `S`。急停输入断开、低电、采样失效、UART 故障或 3 秒收不到运动指令时，固件清除运动目标。恢复后需再发 `S`，随后才能重新运动。电池查询不会续运动超时。保留原固件的 70/255 和 35/255 占空比上限，使用约 5 秒线性升速。换向时先关闭输出，间隔至少 300 ms 后再升速。实车的机械停稳时间需要实测。

## 编译与台架接线

```powershell
pio run -d firmware/stm32_wheelchair
pio run -d firmware/stm32_wheelchair -e stm32f103c8_motor_fixture
```

`stm32f103c8_bench` 是默认环境，两路使能和占空比始终为零，可以先测串口和电池采样。`stm32f103c8_motor_fixture` 打开 PWM 输出，按下表对应到两块使用独立 RPWM/LPWM 的 BTS7960 模块。首次带输出测试用断开电机动力的台架和逻辑分析仪。暂未核对实物驱动模块和板上焊接。

| STM32 引脚 | 台架信号 |
|---|---|
| PA9 / PA10 | USART1 TX / RX，接 3.3 V USB 转串口的 RX / TX |
| PA6 / PA7 | TIM3 CH1 / CH2 → 左模块 RPWM / LPWM |
| PB0 / PB1 | TIM3 CH3 / CH4 → 右模块 RPWM / LPWM |
| PB12 / PB13 | 左 / 右模块使能，各控制本侧驱动的 R_EN、L_EN |
| PB14 | 急停辅助触点。闭合到 GND 才允许运动，开路或断线都停。 |
| PA0 | ADC1 电池分压采样 |

TIM3 的频率设为 20 kHz。驱动模块使能应有硬件下拉，在 MCU 复位、高阻或未供电时保持关闭。核对实际模块的输入门限和板载缓冲，必要时使用匹配的电平转换。PB14 只读取辅助触点，物理急停应独立切断驱动使能或动力。两路使能拉低后电机可能滑行，固件没有接入机械制动。

原 Arduino 的 1:5 分压适用 5 V ADC。25.2 V 电池经它分压仍约 5.04 V，会超过 STM32 PA0 的输入范围。本工程默认按 11:1 分压和 3300 mV 参考换算，25.2 V 对应约 2.29 V。确认整条测量链的电压范围，用万用表标定后再使用低电保护。代码以 19.0 V 落锁、19.5 V 恢复，电池百分比仅用作电压估计。

先用 ST-LINK 烧录默认台架环境。连上 USB 转串口后用 9600、8N1 验证 `GET_DATA` 和 `S`。对接本地 Flask 时使用 `python .\src\server.py --serial-port COMx`，以实际端口替换 `COMx`。在台架发出一次停止指令后再验证运动指令。独立手眼和键盘程序接这个主控时选择 `--firmware wheelchair`。

## 离线测试

```powershell
cc -std=c11 -Wall -Wextra -Werror -I include src/controller.c test/test_controller.c -o controller-test
```

在本目录编译后运行 `controller-test`。测试覆盖串口分帧、各方向映射、换向间隔、超时停车、低电迟滞、联锁恢复、串口错误及计时回绕。实板烧录、引脚波形、实际方向和停止距离需要台架验证。

[ST 芯片数据手册](https://www.st.com/resource/en/datasheet/stm32f103c8.pdf) · [PlatformIO 板卡设置](https://docs.platformio.org/en/latest/boards/ststm32/bluepill_f103c8.html) · [BTS7960 数据手册](https://www.infineon.com/assets/row/public/documents/10/57/infineon-bts7960-ds-en.pdf)
