# TASKS - DoorSign BigBang Session Ledger

This file is the required human-readable state ledger. `.bigbang/state.json` and `.bigbang/evidence/` support automation, but this file remains the session checklist visible to the student and mentor.

## Status meanings

- `[ ] PENDING` - not started.
- `[-] IN_PROGRESS` - current session; may be safely paused.
- `[x] DONE` - acceptance criteria passed and evidence recorded. The session is not fully checkpointed until the corresponding Git tag exists.
- `[!] BLOCKED` - cannot continue without an explicit dependency.

| Session | Status | Scope | Required Git tag | Evidence |
|---|---|---|---|---|
| S01 | [x] DONE | Repository, Arduino IDE, environment, and workflow bootstrap | `session/S01` | validate_repo.py passed; docker compose config OK (colima + docker 29.5.2, compose 5.5.0, postgres-only service); .env.local created with random dev DEVICE_INGEST_KEY and confirmed git-ignored; no secrets tracked; git repo initialized on main; Arduino IDE 2.x present with esp32 3.3.11 board package and Adafruit BME280 2.3.0 + Unified Sensor 1.1.15 + BusIO 1.17.4 libraries installed; Serial_QuickTest_C3.ino openable; no PlatformIO artifacts; hardware upload deferred (no board connected, optional in S01) |
| S02 | [x] DONE | PostgreSQL schema and ingestion data contract | `session/S02` | npm run db:migrate run twice successfully (IF NOT EXISTS idempotent); psql inspection confirmed unique (device_id,boot_id,seq) 23505, role/door checks 23514, seq>=0, captured_at nullable + received_at default now(), time indexes for pairing; new scripts/validate_contract.mjs: 20/20 PASS covering valid A/B payloads, role/door rejections at zod and DB layers, duplicate retry identity, range and charset rejects; DATA_CONTRACT.md documents field rules and validation commands |
| S03 | [x] DONE | Next.js/Tailwind dashboard shell and local health checks | `session/S03` | npm run lint clean (fixed postcss anonymous-default-export warning); npm run build succeeded (static /, dynamic /api/health,/api/history,/api/ingest,/api/latest); production server on :3100: GET /api/health -> {ok:true,database:ok,now:...} with PostgreSQL up, no secrets in response; GET /api/latest -> ok:true with null readings (honest empty state); GET / -> HTTP 200 rendering 'Thermal Disturbance Dashboard'; responsive layout via md: grid breakpoints for narrow viewport |
| S04 | [x] DONE | Secure idempotent ingestion API | `session/S04` | ingest curl matrix 10/10 PASS: missing/wrong key -> 401 (timing-safe compare, placeholder key rejected), invalid json / range-invalid / INDOOR-without-door -> 400, Node A+B valid -> 200, duplicate repost -> 200 duplicate:true with row count 2 (no dupes), oversized body -> 413 (8KB bound); lint+build clean |
| S05 | [x] DONE | Indoor Node A Arduino IDE standalone hardware bring-up | `session/S05` | Arduino IDE 2.x Verify+Upload OK on ESP32C3 Dev Module via CH9102 bridge port /dev/cu.usbmodem5C380194751 (requires USB CDC On Boot: Disabled - board USB is UART bridge, not native USB); Serial Monitor 115200 showed BME280 detected at 0x76; CLI captures in .bigbang/evidence/S05/: plausible T=24.4-24.9C RH=51-53% P=1007.1-1007.3hPa; 33 debounced MC-38 transitions alternating OPEN/CLOSED with zero chatter (user fixed one wiring issue mid-session, then clean runs); no firmware changes required |
| S06 | [x] DONE | Outdoor Node B Arduino IDE standalone hardware bring-up | `session/S06` | Arduino IDE 2.x Verify+Upload OK for NodeB_QuickTest on ESP32C3 Dev Module via CH9102 bridge port /dev/cu.usbmodem5C380186241 (USB CDC On Boot: Disabled); Serial Monitor 115200 showed BME280 detected at 0x76 on its own I2C bus (SDA GPIO4/SCL GPIO5); CLI capture .bigbang/evidence/S06/serial_capture.txt: 125 consecutive 1Hz readings over 125s, T=24.39-24.48C RH=50.69-50.81% P=1005.31-1005.37hPa, stable with no gaps; no 0x77 workaround needed, no firmware changes |
| S07 | [x] DONE | Node A first-boot SoftAP provisioning, NTP, and API upload | `session/S07` | Arduino IDE Verify+Upload OK (twice: original + patched). First-boot SoftAP DoorSign-A-01CC9C with portal 192.168.4.1 captured; provisioning via portal stored creds in NVS; station connect RSSI -41..-56; power-cycle persistence proven across 5 boots with fresh boot_id each and seq restart; WIFI_RESET over serial cleared NVS and returned portal; clean reprovision after fix; NTP UTC captured_at within 0.7s of received_at; 190+ stored samples incl. OPEN/CLOSED door-state rows, zero duplicate-identity violations; git grep shows no real Wi-Fi SSID/password committed. One vendor Wi-Fi driver crash (esf_buf_recycle/ieee80211_decap, decoded via addr2line against build ELF) during first portal save was mitigated with WiFi.setSleep(false) while portal active in both NodeA/NodeB wifi_provisioning.h; reprovision after fix ran clean. Evidence logs in .bigbang/evidence/S07/ |
| S08 | [x] DONE | Node B first-boot SoftAP provisioning and dual-node API upload | `session/S08` | Arduino IDE 2.x Verify+Upload OK for NodeB_DoorSign (includes global setSleep fix). First-boot SoftAP DoorSign-B-01CC9C banner captured (distinguishable from Node A prefix); portal provisioning via 192.168.4.1 stored creds in NVS; station connect IP .133 RSSI -49/-50; NTP sync; POSTs 200. Power-cycle NVS reconnect proven (new boot_id a848df2b, seq restart, no re-provisioning). 5-minute dual-node soak: 13 rows/min each node at 5s cadence, interleaved indoor-a/outdoor-b rows, neither blocked; 100+ valid Node B samples while Node A continued. WIFI_RESET over serial cleared NVS -> portal returned -> clean reprovision. Repo secret scan clean: real SSID purged from history (filter-branch + tag rewrite, verified via git log -S across all refs) and serial_capture.py now auto-redacts quoted SSIDs. Known issue documented: one vendor Wi-Fi driver crash (lmacTxDone/lmac_record_txtime TX path) on Node B during station operation; auto-reboot recovered, idempotent ingest prevented data loss; deferred to S16 hardening. |
| S09 | [x] DONE | Dual-node registry, online/offline health, and clock quality | `session/S09` | devices registry table (migration 002) with expected indoor-a/outdoor-b; lib/health.ts pure classifiers (ONLINE<=60s, STALE<=15min, OFFLINE beyond, UNSEEN never-seen; env-tunable) + clockQuality (missing captured_at -> NTP warning, >10s capture/receive skew warning); /api/latest now returns per-device role-specific status, last_seen, seconds_since_seen, RSSI, ntp_synced, clock_skew_s, clock_warning - all derived from DB timestamps, no process memory; dashboard shows status badges, last-seen, RSSI, clock warnings and UNSEEN empty state; test_health.mjs 20/20 PASS incl. controlled simulations via temporary registry devices (1h-old->OFFLINE, 120s->STALE, no-NTP->ONLINE+warning, 60s-skew->warning) with full cleanup; real-world: both physical nodes truthfully reported OFFLINE (5 days stale) with last_seen/RSSI/skew intact; lint+build clean |
| S10 | [ ] PENDING | Door-event extraction and indoor/outdoor time pairing | `session/S10` | - |
| S11 | [ ] PENDING | Live dashboard status cards and near-real-time refresh | `session/S11` | - |
| S12 | [ ] PENDING | Historical charts, filters, and experiment views | `session/S12` | - |
| S13 | [ ] PENDING | Physics metrics: Delta T, thermal disturbance, and recovery windows | `session/S13` | - |
| S14 | [ ] PENDING | Controlled experiment protocol and dataset capture workflow | `session/S14` | - |
| S15 | [ ] PENDING | Python model fitting, residuals, and uncertainty outputs | `session/S15` | - |
| S16 | [ ] PENDING | Reliability hardening: retry buffer, validation, and fault handling | `session/S16` | - |
| S17 | [ ] PENDING | Vercel + managed PostgreSQL production readiness | `session/S17` | - |
| S18 | [ ] PENDING | End-to-end validation, research deliverables, and final demo | `session/S18` | - |

## Mandatory checkpoint rule

For every session `SXX`:

```bash
python3 tools/session.py complete SXX --evidence "what passed"
bash tools/checkpoint.sh SXX "SXX: session-specific summary"
git tag --list "session/SXX"
```

The next session must not begin if the previous session is marked DONE but its Git tag is missing.
