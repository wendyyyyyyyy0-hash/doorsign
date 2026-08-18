#!/usr/bin/env bash
set -euo pipefail
SESSION="${1:-}"
NOTE="${2:-}"
if [[ ! "$SESSION" =~ ^S[0-9]{2}$ || -z "$NOTE" ]]; then echo "Usage: $0 SXX \"pause note\""; exit 2; fi
python3 tools/session.py pause "$SESSION" --note "$NOTE"
git add -A
if git diff --cached --quiet; then
  echo "No file changes to commit; pause state already recorded."
else
  git commit -m "WIP $SESSION: safe pause"
fi
echo "Safe pause recorded. You may close the terminal or shut down the computer."
