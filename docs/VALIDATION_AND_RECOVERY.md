# Validation and Recovery

## Repository validation

```bash
python3 tools/validate_repo.py
```

## Web validation

```bash
npm run lint
npm run build
```

When PostgreSQL is running:

```bash
npm run db:migrate
curl http://localhost:3000/api/health
```

## Firmware validation - Arduino IDE 2.x

Firmware validation is intentionally performed in Arduino IDE, not PlatformIO.

For every firmware sketch used in a session:

1. Open the `.ino` file in Arduino IDE 2.x.
2. Confirm the selected target is the correct ESP32-C3 board (or `ESP32C3 Dev Module`).
3. Confirm the correct serial port.
4. Click **Verify** and require a successful compile.
5. Click **Upload** and require a successful upload when hardware is available.
6. Open Serial Monitor at **115200** and record the required runtime evidence.

Required full sketches:

```text
firmware/arduino-ide/NodeA_DoorSign/NodeA_DoorSign.ino
firmware/arduino-ide/NodeB_DoorSign/NodeB_DoorSign.ino
```

Hardware sessions additionally require serial evidence for BME280 detection and, for Node A, stable MC-38 transitions.

## Recovery principle

Recover to the most recent `session/SXX` tag known to have passed its acceptance criteria. Never infer that a later untagged commit is stable.

If the firmware source is valid but Arduino IDE/hardware validation has not been performed, mark the session **BLOCKED or IN_PROGRESS**, not DONE.


## Wi-Fi provisioning validation

Before S07/S08 may be marked DONE, validate the local SoftAP/NVS flow described in `WIFI_PROVISIONING.md`. A firmware sketch that still requires `WIFI_SSID` or `WIFI_PASSWORD` source macros fails the current architecture. Provisioning mode must not stop Node A door debounce or periodic sensor acquisition.
