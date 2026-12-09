# wheerchair_mediapipe

眼控轮椅原型。`main` 整合两条开发分支，包含微信小程序、Flask 网页和设备服务、Java 账号服务、MediaPipe 视觉程序，以及 STM32 和 Arduino 固件。视觉和设备服务默认使用模拟。

The `main` branch of this eye-controlled wheelchair prototype integrates both development branches and includes a WeChat mini-program, Flask web and device services, a Java account service, MediaPipe demos, and STM32 and Arduino firmware. The vision demos and device service default to simulation.

## 从这里开始 / Start here

| 要做什么 / Task | 入口 / Entry point |
|---|---|
| 部署各端、统一配置 / Deploy and configure components | [部署指南 / Deployment guide](deploy/README.md) |
| 查找 MySQL、端口、串口和主控设置 / Find MySQL, port, serial, and controller settings | [配置示例 / Configuration example](deploy/settings.example.json) |
| 了解交互设计与历史记录 / Read the design and project history | [项目文档 / Project notes](docs/PROJECT.md) |
| 检查摄像头 / Check the camera | [摄像头预览 / Camera preview](src/camera/camera_preview.py) |
| 查看人脸和手部关键点 / Inspect face and hand landmarks | [关键点预览 / Landmark preview](src/vision/landmarks_preview.py) |
| 演示视线与眨眼交互 / Run the gaze and blink demo | [主程序 / Demo entry point](src/interaction/gaze_blink_confirm_demo.py) |
| 模拟连续驾驶、后退与急停 / Simulate continuous steering, reverse and emergency stops | [连续驾驶说明 / Continuous gaze preview](docs/PROJECT.md#连续驾驶演示--continuous-gaze-preview) |
| 预览二维视线落点与轨迹 / Preview 2D gaze points and trails | [视线轨迹实验 / Gaze trace demo](gaze_trace_demo/README.md) |
| 测试 SSD1309 点屏与串口落点 / Test the OLED and UART gaze receiver | [STM32 点屏 / Screen test](firmware/screen_stm32/README.md) · [视线接收 / Gaze receiver](firmware/gaze_receiver/README.md) |
| 同屏检测手部与眼睛并演示方向指令 / Preview hands and eyes with direction commands | [手眼预览 / Hand and eye preview](src/interaction/hand_eye_preview.py) |
| 用键盘测试方向指令 / Test direction commands from the keyboard | [键盘模式 / Keyboard mode](docs/PROJECT.md#键盘模式--keyboard-mode) |
| 了解网页、设备接口和指令记录 / Inspect the dashboard, device API, and command history | [网页和设备服务 / Web and device services](#网页和设备服务--web-and-device-services) |
| 编译 STM32 台架主控 / Build the STM32 bench controller | [STM32F103C8T6](firmware/stm32_wheelchair/README.md) |
| 接手仓库或修改代码 / Work on the repository | [AGENTS.md](AGENTS.md) |
| 查看许可 / Read the license | [MIT License](LICENSE) |

## 代码结构 / Code structure

| 源码 / Source | 在哪里跑 / Runs on | 语言与职责 / Language and role |
|---|---|---|
| [`apps/wechat-mini-program/`](apps/wechat-mini-program/) | 微信开发者工具或手机微信 / WeChat DevTools or mobile WeChat | JS、WXML、WXSS。账号走 Java，地图和天气走 Flask，远控使用轮椅侧设备接口 / Java handles accounts, Flask supplies maps and weather, and the wheelchair-side API handles remote commands. |
| [`apps/accounts/`](apps/accounts/) | 开发电脑或服务器 / Dev PC or server | Java、Spring Boot。处理账号和 JWT，使用 MySQL 存取用户数据 / Accounts and JWTs, with user data in MySQL. |
| [`src/server.py`](src/server.py)、[`src/web_auth.py`](src/web_auth.py)、[`src/templates/`](src/templates/)、[`src/static/`](src/static/) | Flask 跑在电脑或服务器，页面跑在浏览器 / Flask on a PC or server, UI in the browser | Python、HTML、JS、CSS。网页、会话、状态查询和指令记录。网页登录与注册转交 Java / Dashboard, sessions, status, and command history. Flask forwards login and registration to Java. |
| [`src/server.py`](src/server.py)、[`src/hardware/`](src/hardware/) | 轮椅侧电脑或香橙派 / Wheelchair-side PC or Orange Pi | Python。设备 HTTP 接口接收指令，串口层处理协议、心跳和电池回包 / Device HTTP commands, serial protocol, heartbeats, and battery replies. |
| [`src/camera/`](src/camera/)、[`src/vision/`](src/vision/)、[`src/interaction/`](src/interaction/)、[`models/`](models/) | 接摄像头的电脑 / Camera host | Python、MediaPipe、ONNX。读帧、检测关键点、判断注视和眨眼、预览手势，确认后可发串口指令 / Frame input, landmarks, gaze and blink, gesture preview, and confirmed serial commands. |
| [`gaze_trace_demo/`](gaze_trace_demo/) | 接摄像头的电脑 / Camera host | Python。九点校准、视线轨迹与可选的 OLED 坐标输出 / Nine-point calibration, gaze trails, and optional coordinate output to the OLED. |
| [`firmware/`](firmware/) | STM32F103C8T6 或 Arduino / STM32F103C8T6 or Arduino | C、C++。含轮椅主控、SSD1309 点屏和视线坐标接收工程 / Wheelchair controllers, SSD1309 display test, and gaze receiver. |
| [`deploy/`](deploy/)、[`tests/`](tests/) | 部署或开发电脑 / Deployment or dev host | Python、JSON。统一配置、启动各组件和运行离线测试 / Shared configuration, component launcher, and offline tests. |

```text
微信小程序 / WeChat ─────────────────► Java 账号 / Accounts ──► MySQL
浏览器 / Browser ──► Flask 网页 / Web ──┘
微信小程序 / WeChat ──► Flask 数据接口 / Data API ──► 腾讯地图 / Tencent Maps · 心知天气 / Seniverse

小程序或 HTTP 客户端 / Client ──► 设备端 Flask ──┐
摄像头 / Camera ──► 视觉程序 / Vision ───────────┴─► 串口 / Serial ──► STM32 / Arduino
```

网页和设备服务复用 `src/server.py`，分别由 `web` 和 `device` 启动。网页在自己的 Flask 进程中模拟设备状态和指令记录。小程序默认演示地图、天气和设备数据，可按[部署指南](deploy/README.md#小程序预览)启用原版地图与天气接口、手机定位与轨迹、设备状态查询、远控和微信一键登录。紧急联系人页支持微信拨号。配置串口后，轮椅侧设备服务或视觉程序可在台架上发指令，同一串口由一个进程占用。

The `web` and `device` commands run the same Flask script. The web profile uses its own simulated device state and command history. By default, the mini-program shows demo maps, weather, and device data. The [deployment guide](deploy/README.md#小程序预览) covers live data, phone tracking, device queries, remote commands, and WeChat sign-in. The emergency contacts page supports phone calls. The device service or vision demo can send serial commands on the bench once configured, with one process per serial port.

## 原版功能迁移状态 / Original feature migration

- **暂缓人脸身份识别。** 原版 RetinaFace/ArcFace 身份验证和依赖它解锁的手势直接控制留在原源码。当前的 MediaPipe 关键点和 ONNX 手势预览继续用于眼动交互与显示。
- iTracker 的源码与权重受原研究许可约束，留在原目录供本地实验。原版眼控鼠标入口缺少坐标和标注方法，当前可用的眼动预览见[运行入口](#从这里开始--start-here)。
- 微信一键登录接入现有 Java/MySQL。原版的微信云数据库、仅有验证码校验的原型、模拟求助消息和健康数据建表稿留在原目录。

- **Face identity verification is deferred.** The original RetinaFace/ArcFace identity checks and gesture actuation that depends on them remain in the original source. MediaPipe landmarks and the ONNX gesture preview continue to support gaze interaction and visualization.
- The iTracker source and weights remain in the original folder under their research license. The original eye-mouse entry point is missing its coordinate and annotation methods. The current gaze previews are listed under [Start here](#从这里开始--start-here).
- WeChat sign-in uses the Java/MySQL account service. The original cloud database, verification-code prototype, simulated SOS messages, and draft health schema remain in the original folder.

## 分支 / Branches

| 分支 / Branch | 用途 / Purpose |
|---|---|
| `main` | 本仓库的集成分支 / Integration branch |
| `feature_chen` | 从本仓库 `main` 建立的 Chen 开发主线 / Chen's development branch based on this repository's `main` |
| `feature_huang` | 连续眼控驾驶、后退和急停 / Continuous gaze driving, reversing, and emergency stop |

项目文档中的 `chen` 指原仓库的历史分支。`feature_chen` 的起点是本仓库的 MediaPipe 代码。

The `chen` branch mentioned in the project notes refers to the original repository. The `feature_chen` branch starts from the MediaPipe code in this repository.

## 视觉演示与离线测试 / Vision demos and offline tests

Windows 上可使用已有的 Conda 或 venv 环境。若使用已配置的 `mul_pro`，先运行 `conda activate mul_pro`。在新环境中安装依赖可参考下方命令。

On Windows, use an existing Conda environment or venv. If `mul_pro` is already set up, run `conda activate mul_pro` first. Use the following command to install dependencies in a fresh environment.

```powershell
python -m pip install -r deploy/requirements-vision.txt -r deploy/requirements-web.txt pytest
```

在仓库根目录运行主演示或离线测试。主演示默认打开摄像头，也可用 `--video` 播放已有的 MP4。录像模式只使用屏幕模拟，播放完自动退出。离线测试无需摄像头，缺少可用录像时会跳过使用本地录像的测试。`pytest` 仅用于测试。

Run the demo or the offline tests from the repository root. The demo opens the camera by default and accepts an MP4 file through `--video`. Video playback uses on-screen simulation and exits at the end. The offline tests run without a camera and skip the test that uses a local recording when none is available. `pytest` is only needed for tests.

在交互式终端启动主眼动演示、手眼预览或独立串口键盘测试时，按回车选模拟，输入 `2` 后填写主控板串口号即可实际发送。录像模式和显式指定 `--serial-port`（独立键盘测试使用 `--port`）时会跳过菜单。

When starting the main gaze demo, hand and eye preview, or standalone keyboard serial test in an interactive terminal, press Enter for simulation or enter `2` and supply the controller's serial port. Video playback and an explicit `--serial-port` (`--port` for the standalone test) skip the menu.

指定主板串口时，主眼动和手眼预览默认按 `ardino_demo.ino` 的 `motor-test` 协议发送。若要让模拟也使用这套指令，请明确指定 `--firmware motor-test`。

The gaze and hand-eye demos use the `ardino_demo.ino` `motor-test` protocol by default when a serial port is specified. Pass `--firmware motor-test` to use the same command set in simulation.

手眼预览默认读取仓库中的 [`models/gesture_best.onnx`](models/gesture_best.onnx)，权重来自 `gaze_wheelchair_pack` 的 `retinaface_arcface/best.onnx`。可用 `--gesture-model` 指定其他兼容权重。手势结果用于显示和日志，串口控制来自眼动确认或键盘。

The hand-eye preview loads the bundled [`models/gesture_best.onnx`](models/gesture_best.onnx) from `gaze_wheelchair_pack/retinaface_arcface/best.onnx`. Use `--gesture-model` to select other compatible weights. The preview displays and logs gestures. Confirmed eye movements or keyboard input drive the serial control path.

```powershell
python .\src\interaction\gaze_blink_confirm_demo.py
python .\src\interaction\gaze_blink_confirm_demo.py --video "C:\path\to\recording.mp4"
python .\src\interaction\hand_eye_preview.py
python .\src\interaction\hand_eye_preview.py --video "C:\path\to\recording.mp4"
python .\src\interaction\hand_eye_preview.py --keyboard --firmware motor-test
python -m pytest -q .\tests
```

## 网页和设备服务 / Web and device services

网页默认在 `http://127.0.0.1:5000/`。第一次运行按[部署指南](deploy/README.md#本机跑通账号和网页)初始化本地配置、MySQL 及 Java 账号服务，再运行 `python deploy/run.py web`。仅检查 Flask 是否启动，可访问 `GET /ping`。

The dashboard defaults to `http://127.0.0.1:5000/`. Follow the [deployment guide](deploy/README.md#本机跑通账号和网页) to set up local configuration, MySQL, and the Java account service, then run `python deploy/run.py web`. Use `GET /ping` to check Flask uptime.

登录后可查看设备状态、电池和指令记录，使用围栏示意、百度地图路线链接、紧急联系人和显示设置。联系人和显示偏好保存在当前浏览器。指令记录保存在当前 Flask 进程的内存中，最多 100 条，包含已接受的 HTTP 指令和超时自动停车，重启后清空。

After login, the dashboard shows device status, battery, and command history, along with a geofence preview, Baidu Maps route links, emergency contacts, and display settings. Contacts and display preferences stay in the browser. Each Flask process keeps up to 100 accepted HTTP commands and automatic timeout stops in memory, clearing them on restart.

设备端的兼容接口、串口配置和联调状态见[设备服务与指令记录](deploy/README.md#设备服务与指令记录)。

See [Device service and command history](deploy/README.md#设备服务与指令记录) for the device API, serial settings, and verification status.
