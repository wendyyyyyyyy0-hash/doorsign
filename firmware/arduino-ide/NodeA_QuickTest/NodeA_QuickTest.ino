#include <Wire.h>
#include <Adafruit_BME280.h>

Adafruit_BME280 bme;
static constexpr int SDA_PIN = 4;
static constexpr int SCL_PIN = 5;
static constexpr int MC38_PIN = 3;
static constexpr uint8_t BME_ADDR = 0x76;
static constexpr unsigned long DEBOUNCE_MS = 40;

int stableDoorRaw = HIGH;
int candidateDoorRaw = HIGH;
unsigned long candidateSince = 0;
unsigned long transitions = 0;

const char* doorState() {
  return stableDoorRaw == LOW ? "CLOSED" : "OPEN";
}

void updateDoor() {
  int raw = digitalRead(MC38_PIN);
  if (raw != candidateDoorRaw) {
    candidateDoorRaw = raw;
    candidateSince = millis();
  }
  if (candidateDoorRaw != stableDoorRaw && millis() - candidateSince >= DEBOUNCE_MS) {
    stableDoorRaw = candidateDoorRaw;
    ++transitions;
    Serial.printf("MC-38 transition #%lu -> %s\n", transitions, doorState());
  }
}

void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println();
  Serial.println("=== DoorSign Node A QUICK TEST / Arduino IDE 2.x ===");
  Serial.println("BME280: SDA GPIO4, SCL GPIO5, expected 0x76");
  Serial.println("MC-38: GPIO3 to GND, INPUT_PULLUP");

  Wire.begin(SDA_PIN, SCL_PIN);
  pinMode(MC38_PIN, INPUT_PULLUP);
  stableDoorRaw = candidateDoorRaw = digitalRead(MC38_PIN);
  candidateSince = millis();

  if (!bme.begin(BME_ADDR, &Wire)) {
    Serial.println("FATAL: BME280 not found at 0x76");
    Serial.println("Run I2C_Scanner_C3 before changing code.");
    while (true) delay(1000);
  }
  Serial.println("BME280 detected at 0x76");
  Serial.printf("Initial door state: %s\n", doorState());
}

void loop() {
  updateDoor();
  static unsigned long lastPrint = 0;
  if (millis() - lastPrint >= 1000) {
    lastPrint = millis();
    Serial.printf("T=%.2f C RH=%.2f %% P=%.2f hPa Door=%s transitions=%lu\n",
      bme.readTemperature(), bme.readHumidity(), bme.readPressure() / 100.0F,
      doorState(), transitions);
  }
  delay(5);
}
