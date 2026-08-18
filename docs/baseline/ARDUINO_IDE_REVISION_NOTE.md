# Arduino IDE Revision Note

This revision keeps the dual-node hardware architecture from the supplied Door Thermal Disturbance baseline:

- Indoor Node A: ESP32-C3 + BME280 + MC-38
- Outdoor Node B: ESP32-C3 + BME280

It also preserves the physics/research direction from the student DoorSign plan while changing the implementation toolchain so **all ESP32-C3 student firmware work uses Arduino IDE 2.x explicitly**.

The older same-controller two-BME280 address-conflict strategy does not apply to this two-node topology; each node has its own I2C bus and may use BME280 address `0x76`.
