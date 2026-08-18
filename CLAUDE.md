# CLAUDE.md - DoorSign BigBang

Follow `AGENTS.md` as the execution contract.

When asked to "continue", "run next", or similar:

1. run `python3 tools/session.py next --emit-prompt`;
2. read the emitted prompt file completely;
3. execute that session only;
4. validate exactly as specified;
5. update session state and evidence;
6. create the mandatory Git checkpoint/tag;
7. stop on blockers or proceed to the next session only if explicitly authorized for an automatic run.

Firmware rule: the student uses **Arduino IDE 2.x**. Preserve standard `.ino` sketch folders and do not introduce PlatformIO. When a session requires physical Verify/Upload/Serial evidence, instruct the user exactly what to do in Arduino IDE and wait for/record the evidence rather than fabricating it.

Never require the user to paste the 18 prompts manually.
