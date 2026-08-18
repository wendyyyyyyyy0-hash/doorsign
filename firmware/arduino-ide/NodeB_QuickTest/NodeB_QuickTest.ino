#include <Wire.h>
#include <Adafruit_BME280.h>

Adafruit_BME280 bme;
static constexpr int SDA_PIN = 4;
static constexpr int SCL_PIN = 5;
static constexpr uint8_t BME_ADDR = 0x76;

void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println();
  Serial.println("=== DoorSign Node B QUICK TEST / Arduino IDE 2.x ===");
  Serial.println("BME280: SDA GPIO4, SCL GPIO5, expected 0x76");

  Wire.begin(SDA_PIN, SCL_PIN);
  if (!bme.begin(BME_ADDR, &Wire)) {
    Serial.println("FATAL: BME280 not found at 0x76");
    Serial.println("Run I2C_Scanner_C3 before changing code.");
    while (true) delay(1000);
  }
  Serial.println("BME280 detected at 0x76");
}

void loop() {
  Serial.printf("T=%.2f C RH=%.2f %% P=%.2f hPa\n",
    bme.readTemperature(), bme.readHumidity(), bme.readPressure() / 100.0F);
  delay(1000);
}
