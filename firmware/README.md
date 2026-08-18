# Firmware - Arduino IDE 2.x

The DoorSign firmware is deliberately organized as standard Arduino sketches. **Arduino IDE 2.x is the required student IDE. PlatformIO is not used.**

## Open these sketch folders directly

### Diagnostic sketches

1. `arduino-ide/Serial_QuickTest_C3/Serial_QuickTest_C3.ino`
2. `arduino-ide/I2C_Scanner_C3/I2C_Scanner_C3.ino`
3. `arduino-ide/NodeA_QuickTest/NodeA_QuickTest.ino`
4. `arduino-ide/NodeB_QuickTest/NodeB_QuickTest.ino`

### Full firmware

5. `arduino-ide/NodeA_DoorSign/NodeA_DoorSign.ino`
6. `arduino-ide/NodeB_DoorSign/NodeB_DoorSign.ino`

Always run the diagnostic sketches before debugging Wi-Fi or the web server.

## Libraries

Install with Arduino IDE Library Manager:

- Adafruit BME280 Library
- Adafruit Unified Sensor (dependency if not installed automatically)

The ESP32 Arduino core supplies Wire, WiFi, WebServer, DNSServer, Preferences, HTTPClient, and secure network support. No third-party Wi-Fi-manager library is required.

## First-boot Wi-Fi provisioning

Both full sketches include `wifi_provisioning.h` and use a **local SoftAP + captive-style portal**. Wi-Fi SSID/password are saved in ESP32 NVS, not hard-coded in the source. See `../docs/WIFI_PROVISIONING.md`.

Fresh-device setup networks look like `DoorSign-A-xxxxxx` and `DoorSign-B-xxxxxx`; the development setup-AP password is `doorsign-setup`. If the captive page does not open automatically, use `http://192.168.4.1/`.

## Full sketch secrets

Each full sketch includes a `secrets.example.h`. Duplicate it as `secrets.h` in the same folder and edit only the local ignored file. `secrets.h` contains API/TLS configuration only; **do not add Wi-Fi SSID/password macros back into it**.

See `arduino-ide/ARDUINO_IDE_SETUP.md` for board, port, USB CDC, verify/upload, provisioning, and Serial Monitor instructions.
