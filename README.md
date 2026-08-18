# DoorSign

Dual-ESP32-C3 thermal-disturbance research system with an **Arduino IDE 2.x** firmware workflow and a Vercel-compatible Next.js + Tailwind CSS + PostgreSQL web stack.

**Mandatory entry point:** `START_HERE.md`.

## Core topology

- Indoor Node A: ESP32-C3 + BME280 + MC-38.
- Outdoor Node B: ESP32-C3 + BME280.
- Both BME280 modules may use `0x76` because they are on separate ESP32-C3 I2C buses.
- Both nodes publish independently over Wi-Fi.
- Next.js Route Handlers ingest and query data.
- PostgreSQL stores durable measurements and experiments.
- Python performs research-grade model fitting and residual analysis.

## Firmware rule

All student firmware is under `firmware/arduino-ide/` as standard Arduino sketches. Use **Arduino IDE 2.x**. The package intentionally contains no PlatformIO project.

## BigBang workflow

18 sessions, each with:

- specific files and engineering goal;
- acceptance criteria;
- validation evidence;
- `TASKS.md` state update;
- mandatory Git commit and `session/SXX` tag;
- safe pause/resume boundary.

Start with `START_HERE.md`.
