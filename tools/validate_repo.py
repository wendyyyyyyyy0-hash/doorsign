#!/usr/bin/env python3
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]

required = [
    "START_HERE.md",
    "Start_From_Scratch_Guide.md",
    "Kickoff_and_Environment_Guide.md",
    "SAFE_PAUSE_AND_RESUME.md",
    "RUN_AI_FROM_REPOSITORY.md",
    "TASKS.md",
    "AGENTS.md",
    "CLAUDE.md",
    "firmware/arduino-ide/ARDUINO_IDE_SETUP.md",
    "firmware/arduino-ide/Serial_QuickTest_C3/Serial_QuickTest_C3.ino",
    "firmware/arduino-ide/I2C_Scanner_C3/I2C_Scanner_C3.ino",
    "firmware/arduino-ide/NodeA_QuickTest/NodeA_QuickTest.ino",
    "firmware/arduino-ide/NodeB_QuickTest/NodeB_QuickTest.ino",
    "firmware/arduino-ide/NodeA_DoorSign/NodeA_DoorSign.ino",
    "firmware/arduino-ide/NodeA_DoorSign/secrets.example.h",
    "firmware/arduino-ide/NodeB_DoorSign/NodeB_DoorSign.ino",
    "firmware/arduino-ide/NodeB_DoorSign/secrets.example.h",
    "docker-compose.yml",
    "app/api/ingest/route.ts",
    "db/migrations/001_init.sql",
    "docs/ARCHITECTURE.md",
]

errors = []
for f in required:
    if not (ROOT / f).exists():
        errors.append(f"missing {f}")

for sid in [f"S{i:02d}" for i in range(1, 19)]:
    if not (ROOT / f"prompts/sessions/{sid}.md").exists():
        errors.append(f"missing prompt {sid}")

tasks = (ROOT / "TASKS.md").read_text(encoding="utf-8")
for sid in [f"S{i:02d}" for i in range(1, 19)]:
    if f"| {sid} |" not in tasks:
        errors.append(f"TASKS missing {sid}")

node_a = (ROOT / "firmware/arduino-ide/NodeA_DoorSign/NodeA_DoorSign.ino").read_text(encoding="utf-8")
node_b = (ROOT / "firmware/arduino-ide/NodeB_DoorSign/NodeB_DoorSign.ino").read_text(encoding="utf-8")

for token in ["SDA_PIN = 4", "SCL_PIN = 5", "MC38_PIN = 3", "BME_ADDR = 0x76"]:
    if token not in node_a:
        errors.append(f"Node A invariant missing: {token}")
for token in ["SDA_PIN = 4", "SCL_PIN = 5", "BME_ADDR = 0x76"]:
    if token not in node_b:
        errors.append(f"Node B invariant missing: {token}")

if "ESP.getResetReason" in node_a + node_b:
    errors.append("ESP32-C3-incompatible ESP.getResetReason present")

# The student package is Arduino IDE only; PlatformIO artifacts are a structural error.
for p in ROOT.rglob("platformio.ini"):
    errors.append(f"PlatformIO artifact must not be packaged: {p.relative_to(ROOT)}")
for p in ROOT.rglob("*.cpp"):
    if "firmware" in p.parts and "arduino-ide" not in p.parts:
        errors.append(f"non-Arduino firmware source path found: {p.relative_to(ROOT)}")

for p in ROOT.rglob("secrets.h"):
    errors.append(f"real secrets file must not be packaged: {p.relative_to(ROOT)}")

# Main Arduino sketch filename must equal folder name.
for ino in (ROOT / "firmware/arduino-ide").glob("*/*.ino"):
    if ino.stem != ino.parent.name:
        errors.append(f"Arduino sketch folder/name mismatch: {ino.relative_to(ROOT)}")

if errors:
    print("VALIDATION FAILED")
    for e in errors:
        print(" -", e)
    sys.exit(1)

print("Repository structural validation passed (Arduino IDE 2.x firmware workflow).")
