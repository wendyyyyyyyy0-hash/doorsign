#!/usr/bin/env bash
set -euo pipefail
SESSION="${1:-}"
MESSAGE="${2:-}"
if [[ ! "$SESSION" =~ ^S[0-9]{2}$ ]]; then echo "Usage: $0 SXX \"commit message\""; exit 2; fi
if [[ -z "$MESSAGE" ]]; then echo "Commit message is required"; exit 2; fi
if ! grep -q "| $SESSION | \[x\] DONE" TASKS.md; then echo "$SESSION is not DONE in TASKS.md"; exit 3; fi
TAG="session/$SESSION"
if git rev-parse "$TAG" >/dev/null 2>&1; then echo "Tag $TAG already exists; refusing to overwrite traceability"; exit 4; fi
git add -A
git diff --cached --quiet && { echo "No staged changes to checkpoint."; exit 5; }
git commit -m "$MESSAGE"
git tag -a "$TAG" -m "$SESSION validated checkpoint"
echo "Checkpoint created: $(git rev-parse --short HEAD) tagged $TAG"
git status --short
