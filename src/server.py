"""手机远控入口，接收原 server.py 与小程序监控页的 HTTP 请求。

cli() 打开 WheelchairLink，再由 serve() 轮询并运行 HTTP 服务。
create_app() 解析请求 → RemoteControl 校验、处理停车超时 → WheelchairLink 下发意图。
状态与电池接口读取同一个串口链路的快照，指令记录接口读取最近的控制事件。
导入模块不打开网络或串口。
"""

from argparse import ArgumentParser
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from ipaddress import ip_address
from threading import Lock
from time import perf_counter

from flask import Flask, jsonify, make_response, redirect, render_template, request, session, url_for
from werkzeug.serving import make_server

from hardware.serial_link import LinkStatus, WheelchairLink
from mobile_services import setup_mobile_services
from web_auth import setup_web_auth


IDLE_STOP_SECONDS = 0.7
POLL_INTERVAL_SECONDS = 0.05
COMMAND_HISTORY_LIMIT = 100
ACTIONS = {"FORWARD": "F", "BACKWARD": "B", "LEFT": "L", "RIGHT": "R", "STOP": "S"}
MONITOR_COMMANDS = {0: "STOP", 1: "BACKWARD", 2: "FORWARD", 3: "RIGHT", 4: "LEFT"}


@dataclass(frozen=True)
class CommandRecord:
    """一条通过控制层校验的请求或一次超时停车。"""

    timestamp: str
    intent: str
    source: str
    simulated: bool


class RemoteControl:
    """串行处理 HTTP 指令和串口轮询，并在手机停止发指令时停车。"""

    def __init__(self, link: WheelchairLink, *, real_hardware: bool = False, clock=perf_counter):
        self._link = link
        self._real_hardware = real_hardware
        self._clock = clock
        self._lock = Lock()
        self._history: deque[CommandRecord] = deque(maxlen=COMMAND_HISTORY_LIMIT)
        self._stop_at: float | None = None
        self._closed = False
        self._status = link.update(clock())

    @property
    def simulated(self) -> bool:
        """区分主动选择模拟与实际串口掉线。"""
        return not self._real_hardware

    def status(self) -> LinkStatus:
        """供 HTTP 查询读取最近一次轮询的设备状态。"""
        with self._lock:
            return self._status

    def history(self) -> list[CommandRecord]:
        """按最新在前返回指令记录的快照。"""
        with self._lock:
            return list(reversed(self._history))

    def _record(self, letter: str, source: str) -> None:
        """在控制锁内追加记录，避免在下发或停车时等待存储 I/O。"""
        self._history.append(CommandRecord(
            timestamp=datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            intent=letter,
            source=source,
            simulated=self.simulated,
        ))

    def poll(self) -> None:
        """在没有 HTTP 请求时仍处理停车超时及固件回包。"""
        with self._lock:
            if not self._closed:
                self._poll(self._clock())

    def _poll(self, now: float, *, stopping: bool = False) -> None:
        timed_out = self._stop_at is not None and now >= self._stop_at
        was_moving = self._status.intent not in {"", "S"}
        if stopping or timed_out:
            self._link.set_intent("S", now=now)
            self._stop_at = None
        self._status = self._link.update(now)
        if timed_out and not stopping and was_moving and (self.simulated or self._status.connected):
            self._record("S", "timeout")

    def command(self, letter: str, *, source: str = "api") -> tuple[int, str]:
        """在一次加锁的调用内验证设备状态并下发指令。"""
        with self._lock:
            if self._closed:
                return 503, "控制服务已关闭"

            now = self._clock()
            # 收到停止时先停车，避免轮询顺便重发上一次运动指令。
            self._poll(now, stopping=letter == "S")
            if self._real_hardware and not self._status.connected:
                return 503, self._status.last_error or "未连接到 Arduino，请检查串口"
            if letter != "S" and self._status.is_low_battery:
                return 409, "电池电压过低，请充电后重试"

            if letter != "S":
                self._link.set_intent(letter, now=now)
                self._status = self._link.update(now)
                if self._real_hardware and not self._status.connected:
                    return 503, self._status.last_error or "串口已断开，请检查接线"
                if self._status.is_low_battery:
                    return 409, "电池电压过低，请充电后重试"
                self._stop_at = now + IDLE_STOP_SECONDS

            self._record(letter, source)
            return 200, "已记录模拟指令" if self.simulated else "串口指令已下发"

    def close(self) -> None:
        """服务退出时拒绝新指令，停车并释放串口。"""
        with self._lock:
            self._closed = True
            try:
                self._link.set_intent("S", now=self._clock())
            finally:
                self._link.close()


def create_app(control: RemoteControl, *, client_ip: str | None = None) -> Flask:
    """注册只读监控页面、查询接口与原有控制接口。"""
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 1024
    setup_web_auth(app)
    setup_mobile_services(app)

    def control_response(code: int, message: str, *, action: str | None = None):
        success = code == 200
        return jsonify(success=success, status="success" if success else "error", message=message,
                       action=action, simulated=control.simulated), code

    @app.errorhandler(413)
    def oversized_request(_error):
        return control_response(413, "控制请求过大，请检查 JSON")

    @app.get("/")
    def dashboard():
        """登录后以同源页面显示查询接口的状态。"""
        if "web_username" not in session:
            return redirect(url_for("accounts.login"))
        response = make_response(render_template("dashboard.html", username=session["web_username"]))
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/ping")
    def ping():
        return jsonify(success=True, message="服务器正常运行", timestamp=datetime.now().isoformat())

    @app.get("/api/status")
    def status():
        snapshot = control.status()
        return jsonify(success=True, connected_to_arduino=snapshot.connected,
                       simulated=control.simulated, mode=snapshot.mode, intent=snapshot.intent,
                       low_battery=snapshot.is_low_battery, last_error=snapshot.last_error,
                       firmware_message=snapshot.firmware_message, timestamp=datetime.now().isoformat())

    @app.get("/api/battery")
    def battery():
        reading = control.status().battery
        info = None if reading is None else {"percentage": reading[0], "voltage": reading[1]}
        return jsonify(success=True, batteryInfo=info, timestamp=datetime.now().isoformat())

    @app.get("/api/location")
    def location():
        return jsonify(success=False, message="GPS 功能已禁用", timestamp=datetime.now().isoformat())

    @app.get("/api/command-history")
    def command_history():
        """登录后读取最近的指令记录。"""
        if "web_username" not in session:
            return jsonify(success=False, message="请先登录"), 401
        response = jsonify(success=True, commands=control.history())
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.post("/api/control")
    @app.post("/wheelchair/control")
    def submit_command():
        if client_ip is not None and request.remote_addr != client_ip:
            return control_response(403, "该地址未授权发出控制指令")
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return control_response(400, "请求体需要是 JSON 对象")

        monitor_request = request.path == "/wheelchair/control"
        if monitor_request:
            value = data.get("command")
            action = MONITOR_COMMANDS.get(value) if type(value) is int else None
        else:
            value = data.get("action")
            action = value.strip().upper() if isinstance(value, str) else None
        if action not in ACTIONS:
            return control_response(400, "请发送有效的 action 或 command")

        code, message = control.command(ACTIONS[action], source="monitor" if monitor_request else "api")
        return control_response(code, message, action=action)

    return app


def serve(app: Flask, control: RemoteControl, host: str, port: int) -> None:
    """线程处理 HTTP 请求，主循环定时维护串口状态。"""
    with make_server(host, port, app, threaded=True) as server:
        server.timeout = POLL_INTERVAL_SECONDS
        print(f"HTTP 服务已启动：{host}:{server.server_port}，{control.status().mode}", flush=True)
        while True:
            control.poll()
            server.handle_request()


def cli() -> None:
    """默认本机模拟，显式指定端口时使用修订版 Arduino 固件。"""
    parser = ArgumentParser(description="轮椅手机控制 HTTP 服务")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认 127.0.0.1")
    parser.add_argument("--port", type=int, default=5000, help="HTTP 端口，默认 5000")
    parser.add_argument("--serial-port", help="修订版轮椅固件的串口，例如 COM3；省略时模拟")
    parser.add_argument("--client-ip", type=ip_address, help="允许发送控制指令的手机 IP")
    args = parser.parse_args()
    real_hardware = args.serial_port is not None
    if real_hardware and args.client_ip is None and args.host not in {"127.0.0.1", "::1", "localhost"}:
        parser.error("在局域网控制实车时，请用 --client-ip 指定手机 IP")

    link = WheelchairLink(args.serial_port, firmware="wheelchair")
    link.open()
    if real_hardware and not link.connected:
        link.close()
        raise SystemExit(link.last_error)

    control = RemoteControl(link, real_hardware=real_hardware)
    client_ip = None if args.client_ip is None else str(args.client_ip)
    try:
        serve(create_app(control, client_ip=client_ip), control, args.host, args.port)
    except KeyboardInterrupt:
        pass
    finally:
        control.close()


if __name__ == "__main__":
    cli()
