#include <Wire.h>

static constexpr int SDA_PIN = 4;
static constexpr int SCL_PIN = 5;

void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println();
  Serial.println("=== DoorSign ESP32-C3 I2C SCANNER ===");
  Serial.println("SDA GPIO4, SCL GPIO5");
  Wire.begin(SDA_PIN, SCL_PIN);
}

void loop() {
  byte count = 0;
  Serial.println("Scanning I2C bus...");

  for (byte address = 1; address < 127; ++address) {
    Wire.beginTransmission(address);
    byte error = Wire.endTransmission();
    if (error == 0) {
      Serial.printf("I2C device found at address 0x%02X\n", address);
      ++count;
    }
  }

  Serial.printf("Devices found: %u\n", count);
  if (count == 0) {
    Serial.println("Check 3.3V, GND, SDA GPIO4, SCL GPIO5 and the USB data connection.");
  } else {
    Serial.println("DoorSign expects the connected BME280 to appear at 0x76.");
  }
  Serial.println();
  delay(3000);
}
