#!/usr/bin/env bash
set -euo pipefail
BASE_URL="${BASE_URL:-http://localhost:3000}"
KEY="${DEVICE_INGEST_KEY:-replace-me}"

curl -fsS "$BASE_URL/api/health" | cat
printf '\n'

curl -fsS -X POST "$BASE_URL/api/ingest" \
  -H "Content-Type: application/json" \
  -H "X-Device-Key: $KEY" \
  -d '{"schema_version":1,"device_id":"indoor-a","role":"INDOOR","boot_id":"smoke","seq":1,"captured_at":"2026-08-11T14:00:00Z","temperature_c":24.2,"humidity_pct":45.1,"pressure_hpa":1009.2,"door_state":"CLOSED","rssi_dbm":-50,"firmware_version":"smoke"}' | cat
printf '\n'

curl -fsS -X POST "$BASE_URL/api/ingest" \
  -H "Content-Type: application/json" \
  -H "X-Device-Key: $KEY" \
  -d '{"schema_version":1,"device_id":"outdoor-b","role":"OUTDOOR","boot_id":"smoke","seq":1,"captured_at":"2026-08-11T14:00:01Z","temperature_c":19.8,"humidity_pct":52.0,"pressure_hpa":1008.9,"door_state":null,"rssi_dbm":-58,"firmware_version":"smoke"}' | cat
printf '\n'

curl -fsS "$BASE_URL/api/latest" | cat
printf '\n'
