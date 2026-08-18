# First-Boot Wi-Fi Provisioning (Local SoftAP)

This is the authoritative Wi-Fi onboarding design for both DoorSign ESP32-C3 nodes.

## Behavior

The full Node A and Node B sketches do **not** compile a home/school Wi-Fi SSID or password into `secrets.h`.

On boot, each node follows this state flow:

```text
Read Wi-Fi credentials from ESP32 NVS
        |
        +-- credentials exist --> try STA connection for up to 12 s
        |                           |
        |                           +-- connected --> normal HTTPS/HTTP ingestion
        |                           |
        |                           +-- failed --> local SoftAP setup portal
        |
        +-- no credentials -------> local SoftAP setup portal
```

If an already configured node loses Wi-Fi for roughly 30 seconds, it also exposes the setup portal so the installation can be moved to a different network without recompiling firmware.

## First boot

1. Upload the full Node A or Node B sketch from Arduino IDE 2.x.
2. Open Serial Monitor at `115200`.
3. A fresh node prints a setup network similar to:

   ```text
   Setup SSID: DoorSign-A-12AB34
   Setup password: doorsign-setup
   Portal: http://192.168.4.1/
   ```

   Node B uses the `DoorSign-B-xxxxxx` prefix. The six-hex suffix is derived from the ESP32 identity so the two nodes remain distinguishable if both are powered.
4. On a phone/laptop, connect to that setup SSID.
5. The OS may open the captive page automatically. If not, browse to `http://192.168.4.1/`.
6. Enter the target Wi-Fi SSID and password, then press **Save and connect**.
7. The ESP32 stores the two values in NVS and restarts.
8. On the next boot it joins the configured Wi-Fi as a station. The setup AP is no longer required when the connection succeeds.

## Credential storage boundary

- Wi-Fi credentials: ESP32 NVS via `Preferences`, namespace `doorsignwifi`.
- API endpoint, ingest key, and production TLS root CA: local ignored `secrets.h`.
- Repository: must contain neither real Wi-Fi credentials nor real ingest secrets.

The Wi-Fi credential does not pass through the Next.js application or PostgreSQL.

## Reset / reprovision

If the configured Wi-Fi changes, either wait for the node to be unable to reconnect for about 30 seconds (the recovery setup AP appears), or use Arduino Serial Monitor:

```text
WIFI_RESET
```

Set the line ending to **Newline** or **Both NL & CR**. The node clears only the DoorSign Wi-Fi NVS namespace and restarts into first-boot provisioning.

## Provisioning acceptance test

For **each** node, capture evidence that:

1. a clean/fresh credential state produces a local SoftAP;
2. the setup SSID has the correct Node A / Node B prefix;
3. `192.168.4.1` serves the setup form;
4. credentials survive a normal power cycle;
5. successful station connection removes the need for the setup AP;
6. no real Wi-Fi SSID/password appears in `git grep` output;
7. normal sensor acquisition continues while setup mode is active;
8. Node A MC-38 debounce remains responsive during setup mode;
9. `WIFI_RESET` clears saved Wi-Fi and returns the unit to provisioning mode.

## Security boundary

The setup AP is local-only and uses WPA2 with the development password `doorsign-setup`. This password protects only the temporary setup AP; it is **not** the target Wi-Fi password. For deployment outside a supervised lab/classroom, change the setup AP password in the `DoorSignWiFiProvisioner` constructor and treat physical access to provisioning mode as privileged access.

Do not create a cloud endpoint that accepts or stores Wi-Fi passwords.
