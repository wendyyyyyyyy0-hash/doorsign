# Safe Pause and Resume Guide

This project is designed for long AI-assisted runs. You may stop in the middle of a session, shut down the computer, and continue later without losing the execution trail.

## Rule 1 - Completed session

A session is complete only when:

- its acceptance criteria pass;
- evidence is recorded;
- `TASKS.md` is marked DONE;
- a Git commit exists;
- a `session/SXX` Git tag points at the session checkpoint.

Use:

```bash
python3 tools/session.py complete SXX --evidence "tests and evidence"
bash tools/checkpoint.sh SXX "SXX: concise session result"
```

## Rule 2 - Pause in the middle of a session

Do not leave important work only in the working tree. Run:

```bash
bash tools/pause.sh SXX "exactly what is done, what remains, and any blocker"
```

This performs three safety actions:

1. records the current session and note in `.bigbang/state.json`;
2. leaves the session as IN_PROGRESS in `TASKS.md`;
3. creates a WIP Git commit so a power loss or accidental cleanup does not destroy progress.

A WIP commit does **not** count as the final per-session checkpoint.

## Rule 3 - Resume

After restarting:

```bash
cd doorsign
git status
bash tools/resume.sh
```

Then ask the coding agent:

> Read `SAFE_PAUSE_AND_RESUME.md`, `TASKS.md`, `.bigbang/state.json`, and the current session prompt. Inspect the most recent Git commits and continue from the recorded pause note. Do not redo completed work and do not advance to another session until the current acceptance criteria pass.

## Rule 4 - Recover a broken working tree

First inspect, never blindly reset:

```bash
git status
git log --oneline --decorate -10
git diff
```

If the current session is irreparably broken but the previous session completed successfully, recover from its tag on a new branch:

```bash
git switch -c recovery/SXX session/SYY
```

where `SYY` is the most recent known-good session.

Do not use `git reset --hard` unless you have intentionally confirmed that all uncommitted work can be destroyed.

## Rule 5 - Hardware interruption safety

It is safe to unplug the ESP32 between tests. Avoid pausing while a firmware upload is actively writing. If an upload is interrupted, reconnect and flash again before diagnosing higher-level behavior.

## Fast resume commands

```bash
python3 tools/session.py status
python3 tools/session.py next
cat .bigbang/state.json
```
