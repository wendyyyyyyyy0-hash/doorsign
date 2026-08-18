#!/usr/bin/env bash
# S04 ingest API test matrix: auth, validation, idempotency, bounded body.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE_URL="${BASE_URL:-http://localhost:3100}"
KEY="${DEVICE_INGEST_KEY:-$(grep -m1 '^DEVICE_INGEST_KEY=' "$ROOT/.env.local" | cut -d= -f2-)}"
BOOT="s04curl-$(date +%s)"
PASS=0
FAIL=0

post() {
  local key="$1" body="$2" extra="${3:-}"
  if [[ -n "$key" ]]; then
    curl -sS -o /tmp/ingest_body.json -w '%{http_code}' -X POST "$BASE_URL/api/ingest" \
      -H "Content-Type: application/json" -H "X-Device-Key: $key" $extra -d "$body"
  else
    curl -sS -o /tmp/ingest_body.json -w '%{http_code}' -X POST "$BASE_URL/api/ingest" \
      -H "Content-Type: application/json" $extra -d "$body"
  fi
}

expect() {
  local name="$1" expected="$2" actual="$3"
  if [[ "$actual" == "$expected" ]]; then
    PASS=$((PASS+1)); echo "[PASS] $name -> $actual"
  else
    FAIL=$((FAIL+1)); echo "[FAIL] $name -> expected $expected, got $actual"; cat /tmp/ingest_body.json; echo
  fi
}

node_a="{\"schema_version\":1,\"device_id\":\"indoor-a\",\"role\":\"INDOOR\",\"boot_id\":\"$BOOT\",\"seq\":200,\"captured_at\":\"2026-08-18T06:20:00Z\",\"temperature_c\":24.5,\"humidity_pct\":46.0,\"pressure_hpa\":1009.0,\"door_state\":\"CLOSED\",\"rssi_dbm\":-52,\"firmware_version\":\"s04-test\"}"
node_b="{\"schema_version\":1,\"device_id\":\"outdoor-b\",\"role\":\"OUTDOOR\",\"boot_id\":\"$BOOT\",\"seq\":201,\"captured_at\":\"2026-08-18T06:20:01Z\",\"temperature_c\":19.5,\"humidity_pct\":53.0,\"pressure_hpa\":1008.8,\"door_state\":null,\"rssi_dbm\":-60,\"firmware_version\":\"s04-test\"}"
bad_temp="{\"schema_version\":1,\"device_id\":\"indoor-a\",\"role\":\"INDOOR\",\"boot_id\":\"$BOOT\",\"seq\":202,\"captured_at\":\"2026-08-18T06:20:02Z\",\"temperature_c\":120,\"humidity_pct\":46.0,\"pressure_hpa\":1009.0,\"door_state\":\"CLOSED\",\"firmware_version\":\"s04-test\"}"
indoor_no_door="{\"schema_version\":1,\"device_id\":\"indoor-a\",\"role\":\"INDOOR\",\"boot_id\":\"$BOOT\",\"seq\":203,\"captured_at\":\"2026-08-18T06:20:03Z\",\"temperature_c\":24.5,\"humidity_pct\":46.0,\"pressure_hpa\":1009.0,\"door_state\":null,\"firmware_version\":\"s04-test\"}"

expect "missing key -> 401"                 401 "$(post "" "$node_a")"
expect "wrong key -> 401"                   401 "$(post "definitely-wrong" "$node_a")"
expect "invalid json -> 400"                400 "$(post "$KEY" '{not-json')"
expect "out-of-range temperature -> 400"    400 "$(post "$KEY" "$bad_temp")"
expect "INDOOR without door_state -> 400"   400 "$(post "$KEY" "$indoor_no_door")"
expect "Node A valid -> 200"                200 "$(post "$KEY" "$node_a")"
expect "Node B valid -> 200"                200 "$(post "$KEY" "$node_b")"

dup_code="$(post "$KEY" "$node_a")"
dup_flag="$(python3 -c 'import json;print(json.load(open("/tmp/ingest_body.json")).get("duplicate"))')"
if [[ "$dup_code" == "200" && "$dup_flag" == "True" ]]; then
  PASS=$((PASS+1)); echo "[PASS] duplicate retry -> 200 duplicate:true"
else
  FAIL=$((FAIL+1)); echo "[FAIL] duplicate retry -> code $dup_code flag $dup_flag"; cat /tmp/ingest_body.json; echo
fi

big_body="$(python3 -c 'import json;print(json.dumps({"schema_version":1,"device_id":"x","pad":"a"*9000}))')"
expect "oversized body -> 413"              413 "$(post "$KEY" "$big_body")"

ROW_COUNT="$(docker compose -f "$ROOT/docker-compose.yml" exec -T postgres psql -U doorsign -d doorsign -tA -c "select count(*) from sensor_readings where boot_id = '$BOOT'")"
if [[ "$ROW_COUNT" == "2" ]]; then
  PASS=$((PASS+1)); echo "[PASS] row count for $BOOT -> 2 (duplicate retry kept one row)"
else
  FAIL=$((FAIL+1)); echo "[FAIL] row count for $BOOT -> expected 2, got $ROW_COUNT"
fi

echo "ingest matrix: $PASS passed, $FAIL failed"
[[ "$FAIL" -eq 0 ]]
