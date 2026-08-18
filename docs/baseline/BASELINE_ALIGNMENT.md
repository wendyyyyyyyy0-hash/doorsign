# Baseline Alignment

Two source documents are preserved in this folder.

## Student physics plan retained

The BigBang package keeps the baseline emphasis on:

- thermal disturbance as the research question;
- indoor/outdoor T/RH/P measurements;
- door-open timing;
- first-order recovery modeling;
- cumulative disturbance, repeated trials, residual analysis, and uncertainty;
- scientific communication without unsupported energy-saving claims.

## Architecture override required by the project owner

The older single-controller diagram and optional Wi-Fi framing are superseded by the explicit final topology:

- Indoor Node A = ESP32-C3 + BME280 + MC-38.
- Outdoor Node B = ESP32-C3 + BME280.
- Wi-Fi dashboard/database are core.
- Web stack = Next.js + Tailwind + PostgreSQL, Vercel-compatible.

This means the two BME280 modules no longer share an I2C bus and therefore do not need different addresses.
