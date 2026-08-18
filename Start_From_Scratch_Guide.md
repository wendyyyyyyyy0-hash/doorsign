# Start From Scratch Guide

Use this guide on a completely new computer or a fresh project folder. **Arduino IDE 2.x is the firmware development environment for this package.**

## 1. Install the required tools

Install:

- Git
- Node.js 20 LTS or another version supported by the repository's Next.js release
- npm
- Docker Desktop
- Python 3.11+
- **Arduino IDE 2.x**
- A USB **data** cable for each ESP32-C3

Do **not** install PostgreSQL directly unless Docker is unavailable. Docker is used only for local PostgreSQL.

## 2. Install ESP32-C3 support in Arduino IDE 2.x

In Arduino IDE:

1. Open **File -> Preferences**.
2. Add the Espressif stable Boards Manager URL to **Additional Boards Manager URLs**:

   ```text
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```

3. Open **Tools -> Board -> Boards Manager**.
4. Search for `esp32` and install **esp32 by Espressif Systems**.
5. Restart Arduino IDE if requested.
6. With the board connected, choose **Tools -> Board -> ESP32 Arduino** and select the exact ESP32-C3 model if it is listed. If not, choose **ESP32C3 Dev Module**.
7. Choose the correct **Tools -> Port** entry.

### USB serial rule for ESP32-C3

- If your board connector is wired to the ESP32-C3's native USB peripheral, set **Tools -> USB CDC On Boot -> Enabled**.
- If your board uses an external USB-to-UART bridge (for example CP210x/CH340), use that serial port and leave USB-CDC according to the board's working/default configuration.
- Serial Monitor baud for all supplied DoorSign sketches is **115200**.

Do not guess the port. Unplug the board, observe which port disappears, reconnect it, and select the returning port.

## 3. Install Arduino libraries

Open **Tools -> Manage Libraries** (Library Manager), then install:

- **Adafruit BME280 Library** by Adafruit
- **Adafruit Unified Sensor** if it is not installed automatically as a dependency

`WiFi`, `HTTPClient`, `Wire`, and secure network support are provided by the ESP32 Arduino core.

## 4. Verify the ESP32-C3 serial path before wiring sensors

Open:

```text
firmware/arduino-ide/Serial_QuickTest_C3/Serial_QuickTest_C3.ino
```

Click **Verify**, then **Upload**, then open Serial Monitor at `115200`.

Expected output repeats approximately once per second:

```text
DoorSign ESP32-C3 serial path OK
```

If the upload succeeds but Serial Monitor is empty, resolve the board/port/USB-CDC path before continuing. See `firmware/arduino-ide/ARDUINO_IDE_SETUP.md`.

## 5. Create the working repository

Unzip the package so the repository root is named `doorsign`, then:

```bash
cd doorsign
git init
git add -A
git commit -m "chore: initialize DoorSign BigBang repository"
```

## 6. Configure local web environment variables

```bash
cp .env.example .env.local
```

Set a development-only ingestion key in `.env.local`:

```env
DEVICE_INGEST_KEY=replace-with-a-long-local-development-secret
```

Never commit `.env.local`, any Arduino `secrets.h`, database credentials, Wi-Fi passwords, or production keys. Target Wi-Fi credentials are entered through the local ESP32 provisioning portal and stored in ESP32 NVS, not in repository files.

## 7. Start PostgreSQL and the Next.js app

```bash
docker compose up -d postgres
docker compose ps
npm install
npm run db:migrate
npm run dev
```

Visit `http://localhost:3000`.

## 8. Node A first connection in Arduino IDE

Wire with USB disconnected:

- BME280 VIN/VCC -> 3.3 V
- BME280 GND -> GND
- BME280 SDA -> GPIO4
- BME280 SCL -> GPIO5
- MC-38 wire 1 -> GPIO3
- MC-38 wire 2 -> GND

Reconnect USB and open:

```text
firmware/arduino-ide/NodeA_QuickTest/NodeA_QuickTest.ino
```

Verify -> Upload -> Serial Monitor `115200`.

The sketch must report BME280 `0x76`, plausible T/RH/P readings, and stable OPEN/CLOSED transitions.

## 9. Node B first connection in Arduino IDE

Wire with USB disconnected:

- BME280 VIN/VCC -> 3.3 V
- BME280 GND -> GND
- BME280 SDA -> GPIO4
- BME280 SCL -> GPIO5

Open:

```text
firmware/arduino-ide/NodeB_QuickTest/NodeB_QuickTest.ino
```

Verify -> Upload -> Serial Monitor `115200`.

Because Node A and Node B use different ESP32-C3 controllers and different I2C buses, both BME280 modules may remain at `0x76`.

## 10. Prepare the full Arduino sketches and first-boot Wi-Fi

Duplicate each `secrets.example.h` as `secrets.h` in the **same Arduino sketch folder**:

```bash
cp firmware/arduino-ide/NodeA_DoorSign/secrets.example.h firmware/arduino-ide/NodeA_DoorSign/secrets.h
cp firmware/arduino-ide/NodeB_DoorSign/secrets.example.h firmware/arduino-ide/NodeB_DoorSign/secrets.h
```

Edit only the ignored `secrets.h` files. They now contain API/TLS configuration only. **Do not add `WIFI_SSID` or `WIFI_PASSWORD` macros.**

For local testing, `API_URL` must use the development computer's LAN address, not `localhost`, for example:

```cpp
#define API_URL "http://192.168.1.50:3000/api/ingest"
```

Then open the full sketches directly in Arduino IDE:

```text
firmware/arduino-ide/NodeA_DoorSign/NodeA_DoorSign.ino
firmware/arduino-ide/NodeB_DoorSign/NodeB_DoorSign.ino
```

On first boot, each node creates a temporary setup AP (`DoorSign-A-xxxxxx` or `DoorSign-B-xxxxxx`). Use setup password `doorsign-setup`; if the captive page does not open automatically, browse to `http://192.168.4.1/`. Enter the target Wi-Fi credentials there. They are stored in ESP32 NVS and survive reboot.

Read `docs/WIFI_PROVISIONING.md` for the exact validation and reset procedure.

Do not move the `.ino` file out of its folder; Arduino sketch folder and main `.ino` filename intentionally match.

## 11. Start the BigBang session workflow

```bash
python3 tools/session.py status
python3 tools/session.py next --emit-prompt
```

Before a session:

```bash
python3 tools/session.py start S01
```

After acceptance criteria pass:

```bash
python3 tools/session.py complete S01 --evidence "validation summary"
bash tools/checkpoint.sh S01 "S01: repository and environment bootstrap"
```

Never skip the checkpoint because the next session assumes a stable recovery point exists.

## 12. Stop safely

If interrupted before a session is complete:

```bash
bash tools/pause.sh S01 "what works; what remains; exact blocker"
```

Resume with:

```bash
bash tools/resume.sh
```
