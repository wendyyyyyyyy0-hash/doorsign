# DoorSign Wi-Fi SoftAP Provisioning Patch v1

This patch is intended for **DoorSign BigBang Arduino IDE v2 before S01/project prompting begins**. It is safe to overwrite the matching files now.

## Apply

The ZIP contains a top-level `doorsign/` folder. Extract it into the **parent folder that already contains your existing `doorsign/` folder**, and choose **Replace / Overwrite existing files**. Do not extract it from inside `doorsign/`, otherwise you may accidentally create `doorsign/doorsign/`.

macOS/Linux example from the parent directory:

```bash
unzip -o doorsign-wifi-softap-provisioning-patch-v1.zip
cd doorsign
python3 tools/validate_repo.py
```

Windows: use **Extract All** into the folder that contains `doorsign`, then accept **Replace the files in the destination**.

## What changes

- Adds native ESP32-C3 first-boot SoftAP provisioning using built-in `WiFi`, `WebServer`, `DNSServer`, and `Preferences`.
- Removes compile-time target Wi-Fi SSID/password from `secrets.example.h`.
- Stores target network credentials only in ESP32 NVS.
- Adds captive-style setup at `http://192.168.4.1/`.
- Adds unique Node A / Node B setup SSIDs and `WIFI_RESET` recovery.
- Updates S07, S08, S16, TASKS, architecture, setup guides, and repository validator before any session begins.

No session IDs are added or removed; the project remains S01-S18, and all mandatory Git/TASKS/pause-resume gates remain unchanged.
