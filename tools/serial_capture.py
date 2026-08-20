#!/usr/bin/env python3
"""Capture raw serial output from a device using only the stdlib (macOS/Linux).

Usage: serial_capture.py PORT BAUD DURATION_S OUTFILE
"""
import os
import re
import select
import sys
import termios
import time

SSID_RE = re.compile(rb"SSID '[^']+'")

def redact(data: bytes) -> bytes:
    # Firmware prints e.g. "Saved Wi-Fi found for SSID '<real network>'".
    # Quoted SSIDs are redacted so evidence logs never leak real network names.
    # UTF-8 multibyte sequences never contain the ASCII quote byte, so byte-level
    # substitution is safe. Unquoted "Setup SSID: DoorSign-A-XXXXXX" is kept.
    return SSID_RE.sub(b"SSID '<redacted>'", data)

def main() -> int:
    if len(sys.argv) != 5:
        print(__doc__)
        return 2
    port, baud_s, duration_s, outfile = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
    baud = getattr(termios, f"B{baud_s}", None)
    if baud is None:
        print(f"unsupported baud {baud_s}")
        return 2

    fd = -1
    attrs = None
    open_deadline = time.monotonic() + duration_s
    while fd < 0 and time.monotonic() < open_deadline:
        try:
            fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        except OSError:
            time.sleep(0.5)
    if fd < 0:
        print(f"device {port} never appeared")
        return 1
    try:
        attrs = termios.tcgetattr(fd)
        iflag, oflag, cflag, lflag, ispeed, ospeed, cc = attrs
        cflag = (cflag & ~(termios.PARENB | termios.CSTOPB | termios.CSIZE | termios.CRTSCTS)) | termios.CS8 | termios.CREAD | termios.CLOCAL
        iflag &= ~(termios.IGNBRK | termios.BRKINT | termios.PARMRK | termios.ISTRIP | termios.INLCR | termios.IGNCR | termios.ICRNL | termios.IXON | termios.IXOFF | termios.IXANY)
        oflag &= ~termios.OPOST
        lflag &= ~(termios.ECHO | termios.ECHOE | termios.ECHOK | termios.ECHONL | termios.ICANON | termios.ISIG | termios.IEXTEN)
        cc = list(cc)
        cc[termios.VMIN] = 0
        cc[termios.VTIME] = 0
        termios.tcsetattr(fd, termios.TCSANOW, [iflag, oflag, cflag, lflag, baud, baud, cc])
        termios.tcflush(fd, termios.TCIOFLUSH)
    except termios.error as e:
        print(f"termios configure failed: {e}")
        os.close(fd)
        return 1

    data = b""
    deadline = time.monotonic() + duration_s
    fd_ok = True
    while time.monotonic() < deadline:
        if not fd_ok:
            try:
                fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
                termios.tcsetattr(fd, termios.TCSANOW, attrs)
                fd_ok = True
            except OSError:
                time.sleep(0.5)
                continue
        r, _, _ = select.select([fd], [], [], 0.5)
        if r:
            try:
                chunk = os.read(fd, 4096)
            except (BlockingIOError, OSError) as e:
                if isinstance(e, OSError) and not isinstance(e, BlockingIOError):
                    try:
                        os.close(fd)
                    except OSError:
                        pass
                    fd_ok = False
                continue
            if chunk:
                data += chunk
    try:
        os.close(fd)
    except OSError:
        pass
    data = redact(data)
    with open(outfile, "wb") as f:
        f.write(data)
    print(f"captured {len(data)} bytes -> {outfile}")
    return 0 if len(data) > 0 else 1

if __name__ == "__main__":
    sys.exit(main())
