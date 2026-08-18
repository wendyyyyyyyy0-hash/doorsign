# DoorSign BigBang - START HERE

This repository is the **single mandatory entrance** for the DoorSign dual-node thermal-disturbance project.

## Fixed architecture

- **Indoor Node A:** ESP32-C3 + BME280 + MC-38 reed switch.
  - BME280: SDA GPIO4, SCL GPIO5, I2C address `0x76`.
  - MC-38: GPIO3 to GND, using `INPUT_PULLUP`.
- **Outdoor Node B:** ESP32-C3 + BME280.
  - BME280: SDA GPIO4, SCL GPIO5, normally `0x76` because Node B has its own I2C bus.
- **Firmware IDE:** **Arduino IDE 2.x only for the student workflow.** Do not convert the project to PlatformIO.
- **Web:** Next.js App Router + TypeScript + Tailwind CSS.
- **Database:** PostgreSQL. Local development uses PostgreSQL in Docker; the Next.js app is not Dockerized.
- **Cloud target:** Vercel with a managed external PostgreSQL provider via `DATABASE_URL`.
- **Wi-Fi onboarding:** first boot uses a local, password-protected SoftAP + captive-style portal; target Wi-Fi credentials are stored in ESP32 NVS, not in source code.
- **Data path:** after provisioning, each ESP32-C3 independently connects by Wi-Fi and POSTs timestamped measurements to the Next.js ingestion API.

## Non-negotiable BigBang workflow gates

1. **Every implementation session ends with its own Git commit and `session/SXX` tag.**
2. **`TASKS.md` is the traceable per-session state ledger.**
3. **Safe pause/resume is required**, including mid-session interruption.
4. **The kickoff-from-scratch entrance is mandatory:** this file -> `Start_From_Scratch_Guide.md` -> `Kickoff_and_Environment_Guide.md`.
5. AI coding tools read prompts from this repository; you do **not** manually paste 18 prompts one by one.
6. Firmware work must remain directly openable, verifiable, uploadable, and monitorable in **Arduino IDE 2.x**.

## First-time kickoff

Do these in order:

```bash
cd doorsign
cat START_HERE.md
cat Start_From_Scratch_Guide.md
cat Kickoff_and_Environment_Guide.md
```

Then initialize Git if this is a fresh extracted package:

```bash
git init
git add -A
git commit -m "chore: initialize DoorSign BigBang repository"
```

Set up the web/database side:

```bash
cp .env.example .env.local
docker compose up -d postgres
npm install
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`.

## Arduino IDE comes before hardware sessions

Before S05, complete `firmware/arduino-ide/ARDUINO_IDE_SETUP.md`. Before S07, also read `docs/WIFI_PROVISIONING.md`. The intended sequence is:

1. Install Arduino IDE 2.x.
2. Install the `esp32` board platform by Espressif Systems through Boards Manager.
3. Select the exact ESP32-C3 board when listed; otherwise use `ESP32C3 Dev Module`.
4. Install `Adafruit BME280 Library` from Library Manager and its dependencies.
5. Select the correct port.
6. Run `Serial_QuickTest_C3` first.
7. Run `I2C_Scanner_C3` if a BME280 is not found.
8. Run `NodeA_QuickTest` / `NodeB_QuickTest` before opening the full Wi-Fi sketches.

## Start AI execution from the repository

In Claude Code, Cursor, Codex, or another repo-aware coding agent, give this instruction once:

> Read `CLAUDE.md` (or `AGENTS.md`), `START_HERE.md`, `TASKS.md`, and `RUN_AI_FROM_REPOSITORY.md`. Run `python3 tools/session.py next --emit-prompt`, execute that session exactly, validate it, update TASKS state, then create the required Git checkpoint. For firmware sessions, preserve Arduino IDE 2.x sketch structure and never introduce PlatformIO. Continue only when the session acceptance criteria pass.

The AI should obtain subsequent prompts from `prompts/sessions/` itself.

## Check current state

```bash
python3 tools/session.py status
python3 tools/session.py next
```

## If you need to stop

```bash
bash tools/pause.sh SXX "what is complete / what remains / any blocker"
```

Later:

```bash
bash tools/resume.sh
```

Read `SAFE_PAUSE_AND_RESUME.md` before the first long run.

## Success definition

This is a physics investigation implemented as a reliable instrumented system. The project is successful when both nodes produce reproducible environmental data, Node A identifies door events, PostgreSQL stores the readings, the Next.js dashboard visualizes them, and the student can quantify thermal disturbance and fit a recovery model without overclaiming energy savings.
