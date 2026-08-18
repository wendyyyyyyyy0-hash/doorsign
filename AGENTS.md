# AGENTS.md - DoorSign BigBang Execution Contract

You are operating an engineering/research repository, not a free-form prototype.

## Required reading order

1. `START_HERE.md`
2. `TASKS.md`
3. `docs/ARCHITECTURE.md`
4. `docs/PHYSICS_AND_EXPERIMENT.md`
5. `firmware/arduino-ide/ARDUINO_IDE_SETUP.md` before any firmware session
6. current prompt from `python3 tools/session.py next --emit-prompt`

## Non-negotiable behavior

- Work on exactly one BigBang session at a time.
- Never mark a session DONE when an acceptance criterion fails.
- Never skip `TASKS.md` updates.
- Every completed session must have a Git commit and `session/SXX` tag.
- Never commit secrets.
- Never silently change the fixed hardware topology.
- **Firmware must remain standard Arduino IDE 2.x sketches. Do not add or convert to PlatformIO.**
- Arduino sketch folder name must match its main `.ino` filename.
- Do not claim firmware validation merely because source code looks correct; hardware sessions require Arduino IDE Verify/Upload/Serial evidence.
- Keep physics interpretation separated from product/UI assumptions.
- Preserve Vercel compatibility: stateless Route Handlers, PostgreSQL persistence, no durable local filesystem assumptions.
- Prefer small, testable changes.

## Fixed hardware topology

- Node A indoor: ESP32-C3 + BME280 at `0x76` on GPIO4/5 I2C + MC-38 on GPIO3 to GND.
- Node B outdoor: ESP32-C3 + BME280 at `0x76` on GPIO4/5 I2C.

## Data contract invariant

Every reading must identify `device_id`, `boot_id`, `seq`, capture time, temperature, humidity, and pressure. Node A additionally carries `door_state`; Node B uses `door_state: null`.

## Session closure

1. Run validations from the current prompt.
2. For firmware sessions, collect Arduino IDE 2.x Verify/Upload/Serial evidence as specified.
3. Record evidence with `python3 tools/session.py complete ...`.
4. Run `bash tools/checkpoint.sh ...`.
5. Verify `git status` is clean.
6. Only then advance.
