"""串口响应延迟实测工具（手动运行，会让电机转动）

用途：量化"直走一段时间后请求转向"的延迟，验证固件修复是否生效。

用法：python serial_latency_test.py --serial-port COM3

安全前提：车轮必须架空。脚本分别从前进状态测量一次左转、右转延迟。

判定标准：两次转向的固件回报延迟均低于 600 ms。
"""

import argparse
import sys
import time

import serial

BAUD = 9600
HEARTBEAT_S = 1.0       # 与 serial_link.py 的心跳间隔一致
FORWARD_SECONDS = 3.0
TURN_WAIT_LIMIT = 3.0   # 超过这个时间还没转起来，判为失败


def read_lines(port, window):
    """在 window 秒内收下所有行，返回 (行列表, 每行的到达时刻)。"""
    got = []
    deadline = time.time() + window
    while time.time() < deadline:
        line = port.readline()
        if line:
            text = line.decode("utf-8", "replace").strip()
            if text:
                got.append((text, time.time()))
    return got


def send(port, cmd):
    port.write((cmd + "\n").encode("ascii"))
    port.flush()


def wait_for(port, token, limit, heartbeat_cmd, heartbeat_s=HEARTBEAT_S):
    """持续发心跳（模拟真实运行），等到 token 出现，返回耗时秒数或 None。"""
    start = time.time()
    send(port, heartbeat_cmd)
    last_beat = start
    while time.time() - start < limit:
        now = time.time()
        if now - last_beat >= heartbeat_s:
            send(port, heartbeat_cmd)
            last_beat = now
        for text, at in read_lines(port, 0.05):
            print("    fw:", text)
            if token in text:
                return at - start
    return None


def main():
    parser = argparse.ArgumentParser(description="测量 Arduino 台架串口转向延迟")
    parser.add_argument("--serial-port", required=True, help="台架串口，例如 COM3")
    args = parser.parse_args()

    print("串口响应延迟实测，请确认车轮已架空。")
    for remaining in (3, 2, 1):
        print(f"  {remaining} 秒后开始…")
        time.sleep(1)

    results = {}
    with serial.Serial(args.serial_port, BAUD, timeout=0.1) as port:
        try:
            time.sleep(2.2)
            for label, command, token in (("左转", "L", "Turning left"), ("右转", "R", "Turning right")):
                port.reset_input_buffer()
                print(f"前进 {FORWARD_SECONDS:.0f} 秒后请求{label}。")
                moves = wait_for(port, "Moving forward", FORWARD_SECONDS, "F")
                if moves is None:
                    results[label] = None
                else:
                    until = time.time() + FORWARD_SECONDS
                    while time.time() < until:
                        send(port, "F")
                        read_lines(port, min(HEARTBEAT_S, max(0.0, until - time.time())))
                    results[label] = wait_for(port, token, TURN_WAIT_LIMIT, command)
                send(port, "S")
                time.sleep(0.6)
        finally:
            send(port, "S")

    for label, delay in results.items():
        print(f"{label}延迟：" + ("无响应" if delay is None else f"{delay * 1000:.0f} ms"))
    return 0 if all(delay is not None and delay < 0.6 for delay in results.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
