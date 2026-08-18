void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println();
  Serial.println("=== DoorSign ESP32-C3 SERIAL QUICK TEST ===");
}

void loop() {
  Serial.println("DoorSign ESP32-C3 serial path OK");
  delay(1000);
}
