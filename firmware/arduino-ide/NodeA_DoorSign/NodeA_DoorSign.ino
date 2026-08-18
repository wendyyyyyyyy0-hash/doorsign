#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <Adafruit_BME280.h>
#include <time.h>
#include "secrets.h"
#include "wifi_provisioning.h"

static constexpr int SDA_PIN = 4;
static constexpr int SCL_PIN = 5;
static constexpr int MC38_PIN = 3;
static constexpr uint8_t BME_ADDR = 0x76;
static constexpr unsigned long SAMPLE_MS = 5000;
static constexpr unsigned long DEBOUNCE_MS = 40;
static constexpr char DEVICE_ID[] = "indoor-a";
static constexpr char ROLE[] = "INDOOR";
static constexpr char FW_VERSION[] = "0.3.0-softap-provisioning";

Adafruit_BME280 bme;
DoorSignWiFiProvisioner wifiProvisioner("Indoor Node A", "DoorSign-A");
String bootId;
uint32_t seqNo = 0;
unsigned long lastSample = 0;
int stableDoorRaw = HIGH;
int candidateDoorRaw = HIGH;
unsigned long candidateSince = 0;

String doorState() {
  return stableDoorRaw == LOW ? "CLOSED" : "OPEN";
}

void updateDoorDebounce() {
  int raw = digitalRead(MC38_PIN);
  if (raw != candidateDoorRaw) {
    candidateDoorRaw = raw;
    candidateSince = millis();
  }
  if (candidateDoorRaw != stableDoorRaw && millis() - candidateSince >= DEBOUNCE_MS) {
    stableDoorRaw = candidateDoorRaw;
    Serial.printf("Door state -> %s\n", doorState().c_str());
  }
}

void refreshNetworkServices() {
  wifiProvisioner.loop();
  if (wifiProvisioner.consumeConnectedEvent()) {
    Serial.println("Starting UTC time synchronization with NTP.");
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  }
}

String isoUtcOrNull() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo, 20)) return "null";
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  return String("\"") + buf + "\"";
}

bool beginHttpClient(HTTPClient &http, WiFiClient &plainClient, NetworkClientSecure &secureClient) {
  String url(API_URL);
  http.setConnectTimeout(3000);
  http.setTimeout(5000);

  if (url.startsWith("https://")) {
    if (strlen(ROOT_CA_PEM) < 64) {
      Serial.println("HTTPS blocked: ROOT_CA_PEM is empty. Refusing insecure TLS.");
      return false;
    }
    secureClient.setCACert(ROOT_CA_PEM);
    return http.begin(secureClient, url);
  }
  if (url.startsWith("http://")) {
    return http.begin(plainClient, url);
  }
  Serial.println("API_URL must start with http:// or https://");
  return false;
}

void postReading(float t, float rh, float pHpa) {
  if (!wifiProvisioner.connected()) return;

  HTTPClient http;
  WiFiClient plainClient;
  NetworkClientSecure secureClient;
  if (!beginHttpClient(http, plainClient, secureClient)) return;

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_INGEST_KEY);

  String body = "{";
  body += "\"schema_version\":1,";
  body += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  body += "\"role\":\"" + String(ROLE) + "\",";
  body += "\"boot_id\":\"" + bootId + "\",";
  body += "\"seq\":" + String(seqNo) + ",";
  body += "\"captured_at\":" + isoUtcOrNull() + ",";
  body += "\"temperature_c\":" + String(t, 3) + ",";
  body += "\"humidity_pct\":" + String(rh, 3) + ",";
  body += "\"pressure_hpa\":" + String(pHpa, 3) + ",";
  body += "\"door_state\":\"" + doorState() + "\",";
  body += "\"rssi_dbm\":" + String(WiFi.RSSI()) + ",";
  body += "\"firmware_version\":\"" + String(FW_VERSION) + "\"";
  body += "}";

  int code = http.POST(body);
  Serial.printf("POST seq=%lu status=%d\n", (unsigned long)seqNo, code);
  if (code > 0) Serial.println(http.getString());
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println();
  Serial.println("DoorSign Node A - Indoor ESP32-C3 - Arduino IDE");

  Wire.begin(SDA_PIN, SCL_PIN);
  pinMode(MC38_PIN, INPUT_PULLUP);
  stableDoorRaw = candidateDoorRaw = digitalRead(MC38_PIN);
  candidateSince = millis();

  if (!bme.begin(BME_ADDR, &Wire)) {
    Serial.println("FATAL: BME280 not found at 0x76.");
    Serial.println("Run I2C_Scanner_C3 and verify GPIO4/GPIO5 wiring.");
    while (true) delay(1000);
  }
  Serial.println("BME280 detected at 0x76.");

  bootId = String((uint32_t)esp_random(), HEX);
  wifiProvisioner.begin();
  if (wifiProvisioner.consumeConnectedEvent()) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  }
}

void loop() {
  updateDoorDebounce();
  refreshNetworkServices();

  if (millis() - lastSample >= SAMPLE_MS) {
    lastSample = millis();

    float t = bme.readTemperature();
    float rh = bme.readHumidity();
    float p = bme.readPressure() / 100.0F;

    Serial.printf("T=%.2f C RH=%.2f %% P=%.2f hPa Door=%s WiFi=%s\n",
                  t, rh, p, doorState().c_str(),
                  wifiProvisioner.connected() ? "CONNECTED" :
                  (wifiProvisioner.provisioningActive() ? "SETUP_AP" : "OFFLINE"));
    postReading(t, rh, p);
    seqNo++;
  }
  delay(5);
}
