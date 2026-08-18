#pragma once

// Wi-Fi SSID/password are NOT stored in this file.
// They are provisioned on first boot through the DoorSign local SoftAP portal
// and stored in ESP32 NVS (Preferences).

// Local example: http://192.168.1.50:3000/api/ingest
// Production example: https://your-project.vercel.app/api/ingest
#define API_URL "http://192.168.1.50:3000/api/ingest"

#define DEVICE_INGEST_KEY "REPLACE_WITH_THE_SAME_KEY_AS_THE_SERVER"

// Required only when API_URL begins with https://.
// Paste the appropriate trusted root CA certificate PEM here for production.
// The firmware refuses to use insecure HTTPS when this remains empty.
static const char ROOT_CA_PEM[] = "";
