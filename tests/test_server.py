"""通过 Flask 测试客户端验证两种请求格式，用模拟或假串口验证运动边界。"""

from datetime import datetime, timedelta

import pytest

from hardware.serial_link import WheelchairLink
from server import COMMAND_HISTORY_LIMIT, IDLE_STOP_SECONDS, RemoteControl, create_app
from test_serial_link import make_link, movement_letters


@pytest.mark.parametrize(("action", "number", "letter"), [
    ("STOP", 0, "S"), ("BACKWARD", 1, "B"), ("FORWARD", 2, "F"),
    ("RIGHT", 3, "R"), ("LEFT", 4, "L"),
])
def test_both_http_formats_use_the_same_motion(action, number, letter):
    control = RemoteControl(WheelchairLink())
    client = create_app(control).test_client()
    monitor = client.post("/wheelchair/control", json={"command": number})
    legacy = client.post("/api/control", json={"action": action})

    assert monitor.status_code == legacy.status_code == 200
    assert monitor.json == legacy.json
    assert monitor.json["status"] == "success"
    assert monitor.json["simulated"] is True
    assert client.get("/api/status").json["intent"] == letter


@pytest.mark.parametrize(("path", "payload"), [
    ("/api/control", []), ("/api/control", {"action": True}),
    ("/api/control", {"action": "UP"}), ("/wheelchair/control", {"command": True}),
    ("/wheelchair/control", {"command": 2.0}), ("/wheelchair/control", {}),
])
def test_rejects_invalid_payloads_without_motion(path, payload):
    control = RemoteControl(WheelchairLink())
    reply = create_app(control).test_client().post(path, json=payload)
    assert reply.status_code == 400
    assert control.status().send_count == 0


def test_missing_remote_updates_stop_motion_before_any_moving_heartbeat():
    link, port = make_link()
    now = 0.0
    control = RemoteControl(link, real_hardware=True, clock=lambda: now)
    client = create_app(control).test_client()

    assert client.post("/api/control", json={"action": "FORWARD"}).status_code == 200
    now = 0.5
    assert client.post("/wheelchair/control", json={"command": 2}).status_code == 200
    now = IDLE_STOP_SECONDS + 0.1
    control.poll()
    assert movement_letters(port) == ["F"]
    now = 2.0
    control.poll()
    assert movement_letters(port) == ["F", "S"]
    control.close()
    assert port.closed
    assert client.post("/api/control", json={"action": "FORWARD"}).status_code == 503


def test_low_battery_and_disconnection_are_not_reported_as_success():
    link, port = make_link(b"BATTERY:10,189\n")
    control = RemoteControl(link, real_hardware=True)
    client = create_app(control).test_client()
    assert client.get("/api/battery").json["batteryInfo"] == {"percentage": 10, "voltage": 18.9}
    reply = client.post("/api/control", json={"action": "FORWARD"})
    assert reply.status_code == 409
    assert movement_letters(port) == ["S"]

    link.close()
    reply = client.post("/wheelchair/control", json={"command": 0})
    assert reply.status_code == 503
    assert reply.json["simulated"] is False


def test_only_the_selected_client_can_control():
    control = RemoteControl(WheelchairLink())
    client = create_app(control, client_ip="192.0.2.10").test_client()
    assert client.get("/ping").status_code == 200
    assert client.post("/wheelchair/control", json={"command": 2}).status_code == 403
    assert control.status().send_count == 0
    reply = client.post("/wheelchair/control", json={"command": 2},
                        environ_overrides={"REMOTE_ADDR": "192.0.2.10"})
    assert reply.status_code == 200


def test_command_history_requires_login_and_separates_requests_from_timeout_stops():
    now = 0.0
    control = RemoteControl(WheelchairLink(), clock=lambda: now)
    client = create_app(control).test_client()
    assert client.get("/api/command-history").status_code == 401
    with client.session_transaction() as session:
        session["web_username"] = "history-test"
    assert client.get("/api/command-history").json["commands"] == []

    assert client.post("/api/control", json={"action": "UP"}).status_code == 400
    assert client.post("/api/control", json={"action": "LEFT"}).status_code == 200
    now = 0.1
    assert client.post("/wheelchair/control", json={"command": 0}).status_code == 200
    now = 0.2
    assert client.post("/wheelchair/control", json={"command": 2}).status_code == 200
    now = 0.2 + IDLE_STOP_SECONDS + 0.01
    control.poll()
    control.poll()

    response = client.get("/api/command-history")
    assert response.headers["Cache-Control"] == "no-store"
    commands = response.json["commands"]
    assert [(item["intent"], item["source"]) for item in commands] == [
        ("S", "timeout"), ("F", "monitor"), ("S", "monitor"), ("L", "api"),
    ]
    assert all(item["simulated"] for item in commands)
    assert all(datetime.fromisoformat(item["timestamp"]).utcoffset() == timedelta(0) for item in commands)


def test_command_history_keeps_only_the_latest_entries():
    control = RemoteControl(WheelchairLink())
    control.command("F")
    for _ in range(COMMAND_HISTORY_LIMIT):
        control.command("S")
    history = control.history()
    assert len(history) == COMMAND_HISTORY_LIMIT
    assert {entry.intent for entry in history} == {"S"}
