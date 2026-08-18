# Hardware Wiring

## Node A - Indoor ESP32-C3

| Signal | ESP32-C3 | Module |
|---|---:|---|
| 3.3 V | 3V3 | BME280 VIN/VCC |
| GND | GND | BME280 GND |
| SDA | GPIO4 | BME280 SDA |
| SCL | GPIO5 | BME280 SCL |
| Door input | GPIO3 | MC-38 wire 1 |
| Ground | GND | MC-38 wire 2 |

Expected BME280 address: `0x76`.

Firmware uses `INPUT_PULLUP` for GPIO3. With a typical normally-open reed contact mounted so the magnet closes it when the door is shut:

- GPIO3 LOW -> CLOSED
- GPIO3 HIGH -> OPEN

Verify the physical sensor behavior in S05 before trusting this mapping. If the purchased MC-38 contact behaves differently, change only the configuration constant; do not rewrite the event model.

## Node B - Outdoor ESP32-C3

| Signal | ESP32-C3 | Module |
|---|---:|---|
| 3.3 V | 3V3 | BME280 VIN/VCC |
| GND | GND | BME280 GND |
| SDA | GPIO4 | BME280 SDA |
| SCL | GPIO5 | BME280 SCL |

Expected address: normally `0x76`.

## Important address clarification

There is no need to force the outdoor sensor to `0x77` because Node B has its own ESP32-C3 and its own I2C bus. The old single-controller two-BME280 address conflict no longer applies.

## Sensor placement

Keep sensors out of direct breath, heater jets, and direct fan streams. Mark physical positions so repeated trials preserve geometry.
