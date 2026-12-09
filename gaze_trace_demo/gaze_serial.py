"""Send calibrated preview pixel coordinates to the STM32 UART."""

from serial import Serial, SerialException

BAUDRATE = 115200
SEND_INTERVAL_SECONDS = 0.05
NO_POINT = b"G,---,---\n"


class GazeSerial:
    def __init__(self, port: str) -> None:
        self._serial = Serial(port, baudrate=BAUDRATE, timeout=0, write_timeout=0.02)
        self._next_send_at = float("-inf")
        self._last_valid = False

    def send(self, now: float, position: tuple[int, int] | None) -> None:
        valid = position is not None
        if now < self._next_send_at and (valid or not self._last_valid):
            return

        if position is None:
            payload = NO_POINT
        else:
            x, y = position
            payload = f"G,{x:03d},{y:03d}\n".encode("ascii")
        if self._serial.write(payload) != len(payload):
            raise SerialException("视线坐标帧未完整发送")
        self._next_send_at = now + SEND_INTERVAL_SECONDS
        self._last_valid = valid

    def close(self) -> None:
        try:
            if self._serial.is_open:
                self._serial.write(NO_POINT)
        except SerialException:
            # 拔线时由 STM32 的收包超时清除落点。
            pass
        finally:
            self._serial.close()
