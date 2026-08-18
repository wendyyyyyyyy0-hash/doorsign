# Arduino IDE 2.x Setup for DoorSign ESP32-C3

This is the authoritative firmware setup guide for the package.

## A. Install the ESP32 board platform

1. Open Arduino IDE 2.x.
2. **File -> Preferences**.
3. Add this stable Espressif package URL under **Additional Boards Manager URLs**:

   ```text
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```

4. **Tools -> Board -> Boards Manager**.
5. Search `esp32`.
6. Install **esp32 by Espressif Systems**.

## B. Select the board correctly

With the ESP32-C3 connected:

1. **Tools -> Board -> ESP32 Arduino**.
2. Select the exact board if its product name appears.
3. Otherwise use **ESP32C3 Dev Module**.
4. Select **Tools -> Port** and choose the port belonging to this board.

Do not select a generic classic `ESP32 Dev Module`; the target is ESP32-C3.

## C. Native USB vs USB-to-UART bridge

ESP32-C3 supports native USB CDC, but not every development board exposes the SoC's native USB connector in the same way.

### Native USB connection

If the connector is wired to native ESP32-C3 USB:

- **Tools -> USB CDC On Boot -> Enabled**
- Select the USB CDC port.
- Upload, then open Serial Monitor at `115200`.

For a first native-USB flash, it may be necessary to enter download mode manually: hold **BOOT**, press/release **RESET**, then release **BOOT**, select the appearing port, and upload.

### External USB-to-UART bridge

If the board uses CP210x, CH340, or another USB-to-UART bridge:

- Select that serial port.
- Do not assume native USB CDC is the serial transport.
- Use the board's working/default USB-CDC configuration.

## D. Install libraries

From Library Manager install:

- **Adafruit BME280 Library** by Adafruit
- **Adafruit Unified Sensor** if necessary

## E. Prove the serial path first

Open `Serial_QuickTest_C3/Serial_QuickTest_C3.ino`.

1. Click **Verify**.
2. Click **Upload**.
3. Open **Serial Monitor**.
4. Set baud to **115200**.
5. Confirm repeated output.

Do not wire or debug the BME280 until this works.

## F. If BME280 is not found

Open `I2C_Scanner_C3/I2C_Scanner_C3.ino` and verify that address `0x76` appears.

For this project:

- SDA = GPIO4
- SCL = GPIO5
- Node A BME280 = expected `0x76`
- Node B BME280 = expected `0x76`

Because Node A and Node B are separate ESP32-C3 boards, there is no need to force Node B to `0x77`.

## G. Required bring-up sequence

Node A:

1. Serial Quick Test
2. I2C Scanner if needed
3. NodeA Quick Test
4. Full `NodeA_DoorSign` sketch

Node B:

1. Serial Quick Test
2. I2C Scanner if needed
3. NodeB Quick Test
4. Full `NodeB_DoorSign` sketch

## H. First-boot Wi-Fi provisioning

The full Node A and Node B sketches no longer require Wi-Fi SSID/password macros in `secrets.h`. They use the built-in ESP32 Wi-Fi, WebServer, DNSServer, and Preferences libraries to provide a local setup AP.

On a fresh device:

1. Upload `NodeA_DoorSign` or `NodeB_DoorSign`.
2. Open Serial Monitor at `115200`.
3. Connect a phone/laptop to the printed `DoorSign-A-xxxxxx` or `DoorSign-B-xxxxxx` SSID.
4. Setup-AP password: `doorsign-setup`.
5. If the captive page does not appear automatically, open `http://192.168.4.1/`.
6. Enter the target Wi-Fi credentials. The ESP32 stores them in NVS and restarts.
7. Reboot once more and confirm it reconnects without re-entering credentials.

To erase saved Wi-Fi credentials, send `WIFI_RESET` with a newline in Serial Monitor.

Read `../../docs/WIFI_PROVISIONING.md` before S07.

## I. Compile/upload evidence for BigBang sessions

For S05-S08 and later firmware sessions, evidence should state:

- Arduino IDE 2.x used
- selected board target
- selected serial port
- sketch **Verify** result
- **Upload** result
- Serial Monitor output/result
- sensor address and measurements
- for Node A, MC-38 transition count/result

Do not mark a hardware session complete based only on source-code inspection.


For S07-S08 specifically, evidence must additionally show first-boot/recovery SoftAP provisioning, NVS persistence after reboot, and absence of real Wi-Fi credentials from the repository.
