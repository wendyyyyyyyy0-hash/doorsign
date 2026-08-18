#!/usr/bin/env bash
set -euo pipefail
echo "=== Git status ==="
git status --short
echo "=== BigBang state ==="
python3 tools/session.py resume
echo "=== Recent commits ==="
git log --oneline --decorate -8
