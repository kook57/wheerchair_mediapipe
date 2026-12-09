"""WheelchairLink 的行为测试：全部用注入的假串口，不需要真硬件。

锁定的行为（与 firmware/wheelchair_controller.ino 的协议和安全机制对应）：
  1. 模拟模式（port=None）：不碰串口，其余行为一致
  2. 意图翻译：左转/前进/右转/停 → L/F/R/S，变化时立即下发
  3. 心跳：当前指令每 1 秒重发一次（配合固件 3 秒急停）
  4. 电池回报解析 + 低电锁（跌破 19.0 落锁、回升过 19.5 解锁，与固件一致）
  5. 低电时非停止意图被强制为"停"
  6. close() 先发"停"再挂断
"""
from unittest.mock import Mock

import pytest

from hardware.serial_link import COMMAND_MAP, FIRMWARE_LOW_MSG, FIRMWARE_RECOVERED_MSG, WheelchairLink


class FakeSerial:
    """假串口：write 记录到 tx，read 从预置的 rx 里取。"""

    def __init__(self, rx: bytes = b""):
        self._rx = bytearray(rx)
        self.tx = []          # 每次write的原始bytes
        self.closed = False

    @property
    def in_waiting(self) -> int:
        return len(self._rx)

    def read(self, n=-1):
        if n in (-1, None):
            n = len(self._rx)
        out = bytes(self._rx[:n])
        del self._rx[:n]
        return out

    def write(self, data) -> int:
        self.tx.append(bytes(data))
        return len(data)

    def close(self) -> None:
        self.closed = True

    def reset_input_buffer(self) -> None:
        self._rx.clear()

    @property
    def written(self) -> bytes:
        return b"".join(self.tx)


def make_link(rx: bytes = b"", *, firmware: str | None = "wheelchair", **options) -> tuple[WheelchairLink, FakeSerial]:
    fake = FakeSerial()
    link = WheelchairLink("COM9", firmware=firmware, port_factory=lambda port, **kw: fake, **options)
    link.open()
    if rx:
        # open() 会清空输入缓冲（清掉上次残留是正确行为），所以测试数据要在 open 之后灌
        fake._rx.extend(rx)
    return link, fake


def sent_letters(fake: FakeSerial) -> list[str]:
    """把 write 进去的 b"F\\n" 还原成 ["F", ...]，方便断言。"""
    return [chunk[:-1].decode("ascii") for chunk in fake.tx if chunk.endswith(b"\n")]


def movement_letters(fake: FakeSerial) -> list[str]:
    """只看运动指令，滤掉 GET_DATA 轮询（第一次 update 就会发一次拿电池）。"""
    return [x for x in sent_letters(fake) if x != "GET_DATA"]


# ---------------------------- 模拟模式 ----------------------------


def test_simulated_mode_counts_without_serial():
    link = WheelchairLink(None)
    link.open()
    link.set_intent("前进", now=0.0)
    info = link.update(0.0)
    assert info.mode == "模拟"
    assert info.connected is False
    assert info.intent == "F"
    assert info.send_count == 1


# ---------------------------- 意图翻译与心跳 ----------------------------


def test_intent_maps_to_protocol_letters():
    link, fake = make_link()
    link.set_intent("前进", now=0.0)
    assert sent_letters(fake) == ["F"]
    link.set_intent("左转", now=0.1)
    assert sent_letters(fake) == ["F", "L"]


def test_every_ui_intent_has_a_protocol_letter():
    """界面上所有会出现的意图，都必须能翻译成合法指令。

    【新增 2026-12-02】原来这里写死断言 COMMAND_MAP 的完整内容，
    漏了 "后退": "B" 却照样通过 —— 结果是后退模式界面显示正常、
    串口一条指令都没有（set_intent 查不到映射就静默丢弃）。
    现在改成结构性检查：拿界面真正会传的意图列表逐个走一遍，
    任何一个翻不出来（_last_error 被置为"未知意图"）就失败。
    """
    ui_intents = ["左转", "右转", "前进", "后退", "停"]
    link, fake = make_link()
    for intent in ui_intents:
        before = sent_letters(fake)
        link.set_intent(intent, now=float(len(before)))
        assert "未知意图" not in (link.last_error or ""), (
            f"意图 {intent!r} 没有翻译成协议字母，检查 COMMAND_MAP"
        )
        assert len(sent_letters(fake)) > len(before), f"意图 {intent!r} 没有下发任何指令"


def test_reverse_intent_sends_b():
    """后退必须下发 "B"（固件 moveBackward 的指令），这是后退模式的唯一出口。"""
    link, fake = make_link()
    link.set_intent("后退", now=0.0)
    assert sent_letters(fake) == ["B"]


def test_unknown_intent_is_reported_not_silently_dropped(capsys, monkeypatch):
    """未知意图要在终端报出来，不能只记进 last_error。

    原来的实现静默丢弃，界面毫无提示，排查"界面后退、串口没指令"时完全看不到线索。
    """
    import hardware.serial_link as sl
    monkeypatch.setattr(sl, "ECHO_COMMANDS", True)
    link, fake = make_link()
    link.set_intent("倒着走", now=0.0)          # 故意用不存在的意图
    assert sent_letters(fake) == []
    assert "未知意图" in link.last_error
    out = capsys.readouterr().out
    assert "未知意图" in out and "倒着走" in out, f"终端没有报出未知意图：{out!r}"


def test_duplicate_intent_is_not_resent_immediately():
    link, fake = make_link()
    link.set_intent("前进", now=0.0)
    link.set_intent("前进", now=0.2)          # 相同意图：跳过
    assert sent_letters(fake) == ["F"]


def test_heartbeat_resends_current_command_every_second():
    link, fake = make_link()
    link.set_intent("前进", now=0.0)
    link.update(0.0)
    link.update(0.5)                           # 未到 1 秒：不发
    assert movement_letters(fake) == ["F"]
    link.update(1.05)                          # 到 1 秒：心跳重发
    assert movement_letters(fake) == ["F", "F"]
    link.update(1.6)                           # 间隔不足：仍只有两次
    assert movement_letters(fake) == ["F", "F"]


def test_battery_poll_sends_get_data():
    link, fake = make_link()
    link.update(0.0)                           # 无意图也要轮询电池
    link.update(1.0)                           # 轮询间隔 2 秒：不发
    link.update(2.05)                          # 发 GET_DATA
    assert "GET_DATA" in sent_letters(fake)


def test_terminal_prints_every_successful_serial_write(capsys):
    link, fake = make_link()
    link.set_intent("前进", now=0.0)
    link.update(0.0)
    link.update(1.05)
    link.close()

    assert sent_letters(fake) == ["F", "GET_DATA", "F", "S"]
    assert capsys.readouterr().out.splitlines() == [
        "[串口 COM9] 已发送 F",
        "[串口 COM9] 已发送 GET_DATA",
        "[串口 COM9] 已发送 F",
        "[串口 COM9] 已发送 S",
    ]


def test_terminal_labels_simulated_intents(capsys):
    link = WheelchairLink(None)
    link.set_intent("右转", now=0.0)
    link.set_intent("右转", now=0.1)
    link.set_intent("停", now=0.2)

    assert capsys.readouterr().out.splitlines() == ["[模拟] 指令 R", "[模拟] 指令 S"]


@pytest.mark.parametrize("write_error", [OSError("disconnected"), None], ids=["exception", "partial"])
def test_terminal_does_not_report_unsent_serial_commands(capsys, monkeypatch, write_error):
    link, fake = make_link()
    monkeypatch.setattr(fake, "write", Mock(return_value=1, side_effect=write_error))
    link.set_intent("前进", now=0.0)

    info = link.update(0.0)
    assert info.connected is False
    assert info.send_count == 0
    assert "串口写入失败" in info.last_error
    assert capsys.readouterr().out == ""


# ---------------------------- 电池回报与低电锁 ----------------------------
def test_first_get_data_waits_full_interval():
    """刚连上不能立刻查电池。

    原来 _last_poll_at 初值是 -inf，第一帧 now - (-inf) 必然超阈值 → 一打开串口就先发一条
    GET_DATA。固件那边表现为"上电瞬间多收一条命令"，配合终端回显很唬人。
    """
    link, fake = make_link(defer_first_battery_poll=True)
    link.update(0.0)
    assert "GET_DATA" not in sent_letters(fake)
    link.update(1.9)
    assert "GET_DATA" not in sent_letters(fake)
    link.update(2.0)
    assert "GET_DATA" in sent_letters(fake)


# ---------------------------- 终端回显 ----------------------------


def test_echo_prints_sent_command(capsys, monkeypatch):
    """每条真正下发的指令都要在终端露出来，且带中文含义。"""
    import hardware.serial_link as sl
    monkeypatch.setattr(sl, "ECHO_COMMANDS", True)
    link, _ = make_link(trace_commands=True)
    link.set_intent("左转", now=1.0)
    out = capsys.readouterr().out
    assert "L 左转" in out
    assert "→" in out


def test_echo_marks_simulated_mode(capsys, monkeypatch):
    """模拟模式用 · 标记，绝不能显示成写失败（✗），否则会让人以为串口坏了。"""
    import hardware.serial_link as sl
    monkeypatch.setattr(sl, "ECHO_COMMANDS", True)
    link = WheelchairLink(None, trace_commands=True)
    link.open()
    link.set_intent("前进", now=1.0)
    out = capsys.readouterr().out
    assert "· F 前进" in out
    assert "✗" not in out


def test_heartbeat_echo_muted_by_default(capsys, monkeypatch):
    """心跳默认不进终端，否则每秒一条会把真正的方向变化淹掉。"""
    import hardware.serial_link as sl
    monkeypatch.setattr(sl, "ECHO_COMMANDS", True)
    monkeypatch.setattr(sl, "ECHO_HEARTBEAT", False)
    link, _ = make_link(trace_commands=True, defer_first_battery_poll=True)
    link.set_intent("前进", now=0.0)
    capsys.readouterr()
    link.update(1.05)                          # 触发心跳
    assert "↻" not in capsys.readouterr().out


# ---------------------------- 电池回报与低电锁 ----------------------------

def test_battery_reply_is_parsed():
    link, _ = make_link(rx=b"BATTERY:87,218\n")
    info = link.update(0.0)
    assert info.battery == (87, 21.8)
    assert info.is_low_battery is False


def test_low_battery_locks_intent_to_stop():
    link, fake = make_link(rx=b"BATTERY:10,188\n")
    info = link.update(0.0)
    assert info.is_low_battery is True
    link.set_intent("前进", now=0.1)           # 低电时的非停止意图
    info = link.update(0.2)
    assert info.intent == "S"
    assert movement_letters(fake) == ["S"]     # 前进没发出去，发的是停（滤掉 GET_DATA 轮询）


def test_low_battery_hysteresis_direction():
    link, _ = make_link()
    link._handle_line("BATTERY:0,189")         # 18.9V → 落锁
    assert link.update(0.0).is_low_battery is True
    link._handle_line("BATTERY:0,192")         # 19.2V：在迟滞区间内 → 仍锁
    assert link.update(0.0).is_low_battery is True
    link._handle_line("BATTERY:0,196")         # 19.6V：过解锁线 → 解锁
    assert link.update(0.0).is_low_battery is False


def test_firmware_low_message_also_locks():
    link, _ = make_link()
    link._handle_line("Low battery voltage, please charge")
    assert link.update(0.0).is_low_battery is True
    link._handle_line("Battery voltage recovered")
    assert link.update(0.0).is_low_battery is False


def test_low_warning_stops_active_movement_before_heartbeat():
    link, fake = make_link(rx=f"{FIRMWARE_LOW_MSG}\n".encode())
    link.set_intent("前进", now=0.0)

    info = link.update(1.05)  # 低电告警与原运动心跳在同一次更新到达
    assert info.is_low_battery is True
    assert info.intent == "S"
    assert movement_letters(fake) == ["F", "S"]

    link.update(2.2)
    assert movement_letters(fake) == ["F", "S", "S"]

    fake._rx.extend(f"{FIRMWARE_RECOVERED_MSG}\n".encode())
    info = link.update(3.3)
    assert info.is_low_battery is False
    assert info.intent == "S"
    assert movement_letters(fake) == ["F", "S", "S", "S"]


def test_other_firmware_lines_are_kept_as_message():
    link, _ = make_link(rx=b"Direction changed\n")
    info = link.update(0.0)
    assert info.firmware_message == "Direction changed"


# ---------------------------- 生命周期 ----------------------------


def test_close_sends_stop_then_closes():
    link, fake = make_link()
    link.set_intent("前进", now=0.0)
    assert sent_letters(fake) == ["F"]
    link.close()
    assert sent_letters(fake)[-1] == "S"
    assert fake.closed is True
    assert link.update(0.1).connected is False


def test_open_failure_falls_back_to_simulated():
    def broken_factory(port, **kw):
        raise OSError("port not found")
    link = WheelchairLink("COM99", port_factory=broken_factory)
    link.open()
    info = link.update(0.0)
    assert info.connected is False
    assert "COM99" in info.last_error
    assert info.mode == "模拟"


@pytest.mark.parametrize("command", ["1", "2", "3", "4", "F"])
def test_original_controller_protocol_sends_only_single_bytes(command):
    link, port = make_link(firmware=None)
    assert link.firmware == "motor-test"
    link.set_intent(command, now=0.0)
    link.update(5.0)
    link.close()

    assert port.tx == [command.encode("ascii"), b"S"]


def test_motor_test_does_not_queue_motion_during_blocking_firmware_pulse(capsys):
    link, port = make_link(firmware="motor-test")
    link.set_intent("前进", now=0.0)
    link.update(1.0)
    link.set_intent("停", now=1.1)
    link.set_intent("1", now=1.2)
    link.set_intent("左转", now=2.1)
    link.set_intent("3", now=2.2)
    link.set_intent("4", now=2.9)
    link.update(8.0)

    assert port.tx == [b"F", b"S", b"3"]
    assert "motor-test 固件不支持指令：左转" in capsys.readouterr().out
    link.close()


def test_motor_test_allows_fresh_confirmation_after_previous_pulse():
    link, port = make_link(firmware="motor-test")
    link.set_intent("前进", now=0.0, retrigger=True)
    link.set_intent("前进", now=1.5, retrigger=True)
    link.set_intent("前进", now=2.2)
    link.set_intent("前进", now=2.3, retrigger=True)
    link.close()

    assert port.tx == [b"F", b"F", b"S"]
