#!/usr/bin/env python3
"""Capture raw serial output from a device using only the stdlib (macOS/Linux).

Usage: serial_capture.py PORT BAUD DURATION_S OUTFILE
"""
import os
import select
import sys
import termios
import time

def main() -> int:
    if len(sys.argv) != 5:
        print(__doc__)
        return 2
    port, baud_s, duration_s, outfile = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
    baud = getattr(termios, f"B{baud_s}", None)
    if baud is None:
        print(f"unsupported baud {baud_s}")
        return 2

    fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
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

    total = 0
    deadline = time.monotonic() + duration_s
    with open(outfile, "wb") as f:
        while time.monotonic() < deadline:
            r, _, _ = select.select([fd], [], [], 0.5)
            if r:
                try:
                    chunk = os.read(fd, 4096)
                except BlockingIOError:
                    continue
                if chunk:
                    f.write(chunk)
                    f.flush()
                    total += len(chunk)
    os.close(fd)
    print(f"captured {total} bytes -> {outfile}")
    return 0 if total > 0 else 1

if __name__ == "__main__":
    sys.exit(main())
