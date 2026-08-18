# System Architecture

## Scope decision

The student baseline emphasized thermal physics, dual environmental measurements, door-event timing, data logging, model fitting, and scientific communication. This BigBang version keeps that research core but adopts the explicit dual-node architecture and makes the Wi-Fi web dashboard a core feature rather than an optional extension.

Core hardware is deliberately constrained to:

- Node A: ESP32-C3 + BME280 + MC-38.
- Node B: ESP32-C3 + BME280.

OLED, rotary encoder, microSD, angle sensor, buzzer, and actuator are **not** required for the core implementation. They may be added only after S18 on a separate extension branch.


## Firmware development environment

Both ESP32-C3 nodes are developed and uploaded as standard Arduino sketches using **Arduino IDE 2.x** and the Espressif Arduino core. The repository deliberately avoids PlatformIO so the student has one consistent firmware workflow from first serial test through final integration.

## Wi-Fi onboarding architecture

Each ESP32-C3 performs first-boot provisioning locally. Wi-Fi SSID/password are stored in that node's NVS using `Preferences`; they do not enter the Git repository, Next.js API, or PostgreSQL. If credentials are missing or the saved network is unreachable at boot, the node exposes a temporary local SoftAP and captive-style setup page at `192.168.4.1`.

```mermaid
flowchart LR
    U[Phone / laptop] -->|connect to temporary SoftAP| P[ESP32-C3 setup portal
192.168.4.1]
    P -->|save SSID/password| NVS[(ESP32 NVS)]
    NVS -->|STA credentials| WIFI[Local Wi-Fi]
```

See `WIFI_PROVISIONING.md`.

## Runtime architecture

```mermaid
flowchart LR
    A[Indoor Node A\nESP32-C3 + BME280 + MC-38] -->|Wi-Fi HTTPS POST| API[Next.js /api/ingest]
    B[Outdoor Node B\nESP32-C3 + BME280] -->|Wi-Fi HTTPS POST| API
    API --> DB[(PostgreSQL)]
    DB --> Q[Next.js query Route Handlers]
    Q --> UI[Dashboard\nNext.js + Tailwind]
    DB --> EXP[CSV export]
    EXP --> PY[Python physics analysis]
```

## Why two ESP32-C3 nodes

Each BME280 is isolated on its own I2C bus, so both can use the common `0x76` address without SDO/address modification. More importantly, the sensors can be physically positioned on opposite sides of a real doorway while data remains logically synchronized in the database.

## Synchronization model

Each node sends:

- `device_id`
- `boot_id`
- monotonically increasing `seq`
- `captured_at` from NTP when available
- temperature, humidity, pressure
- RSSI and firmware version
- Node A only: door state

The server always records `received_at`. Analysis uses `captured_at` when the clock is valid and may fall back to `received_at` for diagnostics. Indoor/outdoor pairing uses nearest timestamps inside a configurable tolerance instead of assuming packets arrive simultaneously.

## Vercel design constraints

- No durable application state in memory.
- No writes to the deployment filesystem for experimental data.
- PostgreSQL is the system of record.
- API requests are short and idempotent.
- Dashboard near-real-time mode uses polling first.
- Firmware uses a configurable HTTPS API URL for production.
