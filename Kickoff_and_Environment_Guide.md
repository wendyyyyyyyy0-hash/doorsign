# Kickoff and Environment Guide

## Environment policy

| Layer | Local development | Production target |
|---|---|---|
| Web | Next.js App Router + TypeScript + Tailwind | Vercel |
| API | Next.js Route Handlers | Vercel Functions through Next.js |
| Database | PostgreSQL in Docker | Managed PostgreSQL through standard `DATABASE_URL` |
| Firmware | **Arduino IDE 2.x + ESP32 Arduino core** | Same Arduino sketches, production HTTPS API URL |
| Analysis | Python virtual environment | Offline/research workflow; not required on Vercel |

The application is intentionally not containerized. Docker is used only for local PostgreSQL. **PlatformIO is not part of the student firmware workflow.**

## Recommended folder path

Avoid spaces and non-ASCII characters in the repository path.

```text
~/Projects/doorsign
```

## Computer-side checklist

```bash
node --version
npm --version
git --version
docker --version
python3 --version
```

Arduino IDE is a GUI prerequisite; confirm it launches and that **esp32 by Espressif Systems** is installed in Boards Manager.

Then:

```bash
cp .env.example .env.local
docker compose up -d postgres
npm install
npm run db:migrate
npm run dev
```

Optional Python analysis environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r analysis/requirements.txt
```

## Mandatory Arduino IDE 2.x setup

Read `firmware/arduino-ide/ARDUINO_IDE_SETUP.md` before S05.

Minimum configuration:

- ESP32 board package: **esp32 by Espressif Systems**
- Board: exact ESP32-C3 board if listed; otherwise **ESP32C3 Dev Module**
- Serial Monitor: **115200 baud**
- Library: **Adafruit BME280 Library**
- Native-USB ESP32-C3 path: **USB CDC On Boot -> Enabled**
- External USB-UART bridge path: use its port; do not force native USB assumptions

## Local network checklist for ESP32 -> laptop

1. Determine the laptop's LAN IPv4 address.
2. Start Next.js so it is reachable from the LAN during hardware testing:

   ```bash
   npm run dev -- --hostname 0.0.0.0
   ```

3. In each Arduino sketch's local `secrets.h`, set:

   ```cpp
   #define API_URL "http://<LAN-IP>:3000/api/ingest"
   ```

4. Keep `DEVICE_INGEST_KEY` synchronized between firmware and `.env.local`.
5. Test `/api/health` from the laptop before uploading the full Wi-Fi sketches.
6. Both ESP32-C3 boards and the development computer must be on a network that permits device-to-device traffic.

## Vercel-compatible design rules

- Use App Router Route Handlers under `app/api/**/route.ts`.
- Keep API handlers stateless.
- Persist all durable measurements in PostgreSQL, never the local deployment filesystem.
- Avoid long-lived in-memory queues and process assumptions.
- Use short requests from ESP32 nodes; retries must remain idempotent.
- Use `(device_id, boot_id, seq)` as a unique reading identity.
- Keep secrets in environment variables / ignored firmware `secrets.h`.
- Start near-real-time dashboard behavior with short polling rather than requiring a permanent local socket server.

## Production firmware security

Local bring-up may use `http://<LAN-IP>:3000`. Production Vercel ingestion must use HTTPS. The full Arduino sketches are structured so HTTPS can use certificate validation from `ROOT_CA_PEM`; they intentionally do not silently fall back to insecure TLS.

## ESP32-C3 compatibility rule

Do not substitute classic-ESP32-only APIs. In particular, do not reintroduce `ESP.getResetReason()` into this project.
