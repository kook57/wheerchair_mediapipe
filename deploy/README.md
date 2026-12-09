# 部署与配置 / Deployment and configuration

以下命令在仓库根目录执行。模块职责与调用关系见[根目录代码结构](../README.md#代码结构--code-structure)。

## 每一端在哪里跑

| 运行位置 | 源码或组件 | 启动入口 | 职责 |
|---|---|---|---|
| 微信开发者工具、手机微信 | [小程序 JS / WXML / WXSS](../apps/wechat-mini-program/) | `python deploy/run.py mini-program` 后导入该目录 | 账号走 Java。地图、天气、手机定位和设备连接按配置启用，默认演示。 |
| 手机或电脑浏览器 | [Flask 网页模板和 JS](../src/templates/) · [静态资源](../src/static/) | 浏览器打开 Flask 网页地址 | 登录后查看状态和指令记录，使用围栏预览、联系人等网页功能。 |
| 云服务器或开发电脑 | [Flask · Python](../src/server.py) | `python deploy/run.py web`，默认 `127.0.0.1:5000` | 提供网页、会话和模拟监控。登录和注册转给 Java。 |
| 云服务器或开发电脑 | [Spring Boot · Java](../apps/accounts/) | `accounts-build` 后运行 `accounts`，默认 `127.0.0.1:8080/api` | 处理账号注册、密码验证、JWT 和资料，使用 MySQL 保存数据。 |
| 数据库所在主机 | MySQL 8 | 启动 MySQL 服务，再运行 `mysql-init` | 保存用户及应用表，启动 Java 时由 Hibernate 创建或更新表结构。 |
| 轮椅侧的电脑或香橙派 | [Flask · Python](../src/server.py) | `python deploy/run.py device`，默认 `127.0.0.1:9600` | 兼容轮椅设备 HTTP 协议，配置串口后才把动作下发到主控。 |
| 接摄像头的电脑 | [MediaPipe / ONNX · Python](../src/interaction/hand_eye_preview.py) · [模型](../models/) | `python deploy/run.py vision` | 在本机处理摄像头或录像。配置实际串口后可把确认的指令发给主控。 |
| 接摄像头的电脑 | [连续驾驶演示](../docs/PROJECT.md#连续驾驶演示--continuous-gaze-preview) · [视线轨迹](../gaze_trace_demo/README.md) | 运行下方[独立演示](#视觉与固件) | 连续驾驶演示默认模拟。视线轨迹默认在电脑显示，可将坐标发送至 OLED。 |
| STM32 显示板 | [SSD1309 点屏](../firmware/screen_stm32/README.md) · [视线坐标接收](../firmware/gaze_receiver/README.md) | 使用 Keil 和 ARM Compiler 5 | 点屏工程显示固定像素。接收工程通过 115200、8N1 串口接收坐标，在九宫格上显示落点。 |
| 轮椅主控板 | [STM32F103C8T6 · C](../firmware/stm32_wheelchair/) · [Arduino · C++](../firmware/wheelchair_controller/) | STM32 用 `python deploy/run.py stm32` 编译，Arduino 用各自的工程 | 接收 9600、8N1 串口指令，处理电机输出、停车、低电保护和电池回包。 |

```text
微信小程序 ────────────────► Java 账号服务 ──► MySQL
浏览器 ──► Flask 网页 ─────► Java 账号服务

设备 HTTP 客户端 ──► 轮椅端 Flask ──┐
摄像头 ──► 本机 MediaPipe / ONNX ───┴─► USB 串口 ──► STM32 或 Arduino ──► 电机驱动
```

网页和轮椅端 Flask 是同一份代码的两个启动方式。云端网页的指令记录来自其所在的 Flask 进程。轮椅端的串口数据目前不会同步到云端。一个串口一次由一个进程占用。

## 统一配置文件

使用 Python 3.10 或以上版本。如果 Windows 上已有 `mul_pro` Conda 环境，先运行 `conda activate mul_pro`。以下命令生成本地配置，其中包含 MySQL 应用密码、Java JWT 签名密钥和 Flask 会话密钥，已有同名文件时会退出。

```powershell
python deploy/run.py init
```

站点、数据库和台架参数写在 `deploy/settings.local.json`。字段和默认值见 [settings.example.json](settings.example.json)。多主机部署时，每台主机可以使用各自的本地文件，通过 `python deploy/run.py --config <文件路径> <组件>` 指定。

| 配置段 | 需要配置什么 |
|---|---|
| `mysql` | 主机、端口、数据库名、应用账号和密码、SSL 模式。 `client` 可填 `mysql` 可执行文件路径，`account_host` 是 MySQL 用户名后的主机规则。 |
| `accounts` | Java 监听地址、端口、JWT 密钥和有效期、Maven 路径、`java_home`。微信登录使用可选的 `wechat_app_secret`。本地演示账号启用时，账号服务须监听回环。 |
| `web` | Flask 网页监听地址、端口、会话密钥、Java 账号服务 URL。URL 留空时由 `accounts` 推导。 |
| `device` | 轮椅端 HTTP 地址和端口、允许发指令的客户端 IP。真串口监听局域网地址时必须填写客户端 IP。 |
| `mini_program` | AppID、账号服务、地图天气代理和设备的 URL，以及各功能开关。默认游客预览使用本地 Java，真机使用微信后台已配置的 HTTPS 合法域名。 |
| `mobile_services` | Flask 持有的腾讯地图 Key、路线模式、心知天气 Key 和默认天气城市。 |
| `vision` | 摄像头编号、可选录像和手势 ONNX 路径。路径留空时使用指定摄像头和仓库里的模型。录像始终用模拟模式。 |
| `hardware` | 串口号和协议、STM32 环境、ADC 参考电压、分压比、左右电机极性。串口留空时用模拟。默认 STM32 台架环境关闭电机输出。 |

小程序的 `runtime.config.js`、`project.config.json` 都由启动器生成，只写入客户端可见的 URL、AppID 和预览选项。修改小程序配置后重新运行 `mini-program`。Git 跟踪示例，本地配置、生成配置和构建输出由 Git 忽略。

## 本机跑通账号和网页

准备 Python 3.10+、MySQL 8、Maven 和 JDK。Java 服务使用 JDK 8 构建和验证过。电脑上有多个 JDK 或 Maven 没有加到 PATH 时，设置 `accounts.java_home` 和 `accounts.maven`。先按上节初始化本地配置，确认 MySQL 已运行，并核对 `mysql` 配置段。

```powershell
python -m pip install -r deploy/requirements-web.txt
python deploy/run.py mysql-init
python deploy/run.py accounts-build
```

`mysql-init` 使用 MySQL 管理员创建数据库以及独立的应用账号，只授予该数据库的权限。运行时输入管理员密码。已有数据库和账号不会被覆盖，已有账号的密码要与本地配置相符。Java 启动后使用应用账号。

分别在两个终端启动 Java 和 Flask，然后在网页注册一个测试账号。

```powershell
python deploy/run.py accounts
```

```powershell
python deploy/run.py web
```

打开 `http://127.0.0.1:5000/`。 `/ping` 检查 Flask 是否运行。要用浏览器从开发电脑访问同配置的云端回环服务，可以用 SSH 转发，例如 `ssh -NT -L 127.0.0.1:5001:127.0.0.1:5000 user@server`，然后打开 `http://localhost:5001/`。

## 小程序预览

启动 Java 账号服务后，从仓库根目录生成微信开发者工具配置。

```powershell
python deploy/run.py mini-program
```

在微信开发者工具里选择「导入项目」，目录选 `apps/wechat-mini-program/`。编译后可以注册测试账号，也可以用同一套 Java/MySQL 中已有的网页账号登录。游客 AppID 与回环地址用于本机开发预览。手机真机预览需要填写正式 AppID，并在微信后台配置各已启用服务对应的 HTTPS 请求合法域名。

| 功能 | 怎样启用 |
|---|---|
| 地图和路线 | 启动 Flask 的 `web` 配置，填写服务端 `mobile_services.tencent_map_key`，小程序设 `map_api: true`，将 `services_url` 指向这个 Flask。默认算步行路线，设 `route_mode: "driving"` 可用原版的驾车模式。两种路线都按地图供应商的道路数据生成。 |
| 天气实况与预警 | 填写服务端 `mobile_services.seniverse_key`，小程序设 `weather_api: true`，共用 `services_url`。未启用手机定位或用户未授权时查 `weather_location`。湿度、风力和预警取决于心知天气接口权限。 |
| 手机定位与轨迹 | 设置 `phone_location: true`，在微信管理后台开通对应位置接口并按需授权。监控页可开启前台手机轨迹记录，轨迹留在页面内存。电子围栏同样用手机位置。 |
| 设备查询与按钮 | `device_url` 指向轮椅侧 Flask `device` 服务。开发联调可先用模拟设备，例如本机 `http://127.0.0.1:9600`。设备配置和接口见下节。 |
| 微信一键登录 | 填正式 `mini_program.app_id`，在 Java 主机填 `accounts.wechat_app_secret`，小程序设 `wechat_login: true`。Java 用微信登录凭证查身份，并把账号写入现有 MySQL。 |

修改配置后重启对应服务，再运行 `python deploy/run.py mini-program` 生成小程序配置并重新编译。腾讯地图、心知天气的 Key 与微信 AppSecret 只配置在服务主机。紧急联系人拨号使用微信原生拨号界面。发送位置、发送求助消息和短信验证码仍是原版演示或原型。

## 设备服务与指令记录

```powershell
python deploy/run.py device
Invoke-RestMethod http://127.0.0.1:9600/ping
Invoke-RestMethod http://127.0.0.1:9600/api/status
```

默认通过回环地址用模拟串口联调。轮椅侧 Flask 兼容 `POST /api/control` 传入 `{"action":"FORWARD"}`，以及 `POST /wheelchair/control` 传入 `{"command":2}`。约 0.7 秒未收到新的运动指令时会尝试停止。`GET /api/battery` 在收到主控回报后提供电量和电压，`GET /api/location` 当前返回 GPS 已禁用。

台架联调使用 `hardware.serial_port` 和 `hardware.serial_protocol`（设备端用 `wheelchair`）。监听局域网地址并启用实物串口时须设置 `device.allowed_client_ip`。控制接口与网页登录会话独立，供局域网或本机台架联调。小程序每次点击发送一条控制请求。

网页的 `GET /api/command-history` 需要登录。它返回当前 Flask 进程内最近 100 条已接受的控制请求和超时自动停车，包含来源和模拟标记。网页与设备进程各自保存记录，重启后清空。

## 视觉与固件

```powershell
python -m pip install -r deploy/requirements-vision.txt
python deploy/run.py vision
python deploy/run.py stm32
```

轮椅 STM32 主控编译需要 PlatformIO，默认输出在 `firmware/stm32_wheelchair/.pio/build/<环境>/firmware.bin`。产物包含本地配置中的 ADC 和电机极性设置。接线和台架验证见 [STM32 说明](../firmware/stm32_wheelchair/README.md)。

运行独立演示时，以下命令默认只在电脑上显示。

```powershell
python .\src\interaction\gaze_continuous_demo.py
python .\gaze_trace_demo\preview.py
```

连续驾驶演示接修订版 Arduino 主控时使用 9600 波特的 `wheelchair` 协议。视线轨迹接 OLED 时使用 115200 波特的坐标协议。接线、启动参数和烧录入口见对应工程说明。

## 验证状态

部署整理时已验证 Java/MySQL 的账号注册与登录、小程序账号请求、网页登录与设备服务模拟启动。STM32 的 `stm32f103c8_bench` 和 `stm32f103c8_motor_fixture` 两个环境均通过编译。小程序真机预览、STM32 烧录和实际电机与制动测试待验证。

两条开发分支合并时，Python 离线测试通过 162 项，另有 1 项因缺少可用录像而跳过。SSD1309 点屏和视线接收两个 Keil 工程均通过编译，原始电机测试与修订版控制器两个草图均通过 Arduino Uno 编译。Python 发送端到 C 坐标解析器已通过模拟串口测试。此次验证未烧录或连接实际硬件。

## English quick start

Use `python deploy/run.py init` to create a private local configuration, then edit `deploy/settings.local.json`. Start MySQL, run `mysql-init` and `accounts-build`, and run `accounts` and `web` in separate terminals. Use `mini-program` to generate the WeChat DevTools project configuration. Run `device` or `vision` on the hardware-side host, and use `stm32` to compile the controller firmware. The cloud web profile and default firmware build use simulated or disabled motor outputs.

Run `python ./src/interaction/gaze_continuous_demo.py` or `python ./gaze_trace_demo/preview.py` for the standalone on-screen demos. See the [screen test](../firmware/screen_stm32/README.md) and [gaze receiver](../firmware/gaze_receiver/README.md) for Keil builds and wiring. The revised Arduino controller uses 9600 baud. The OLED gaze receiver uses a separate coordinate protocol at 115200 baud.
