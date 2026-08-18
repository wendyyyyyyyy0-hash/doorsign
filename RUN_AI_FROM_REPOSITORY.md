# Run AI From Repository

The prompts are already inside this repository. Do not manually copy/paste all 18 session prompts.

## One-time instruction for a repository-aware agent

Give the agent this instruction:

> Treat this repository as the source of truth. Read `START_HERE.md`, `TASKS.md`, and your agent instruction file (`CLAUDE.md` or `AGENTS.md`). Before each session run `python3 tools/session.py next --emit-prompt`, execute only that prompt, run all validations, record evidence, mark the session complete, create the required Git checkpoint and `session/SXX` tag, then select the next pending session. Stop on any acceptance failure or blocker rather than pretending the session is complete.

## Manual session selection is still available

```bash
python3 tools/session.py prompt S07
```

## Session state commands

```bash
python3 tools/session.py status
python3 tools/session.py next
python3 tools/session.py start S07
python3 tools/session.py pause S07 --note "waiting for hardware"
python3 tools/session.py resume
python3 tools/session.py complete S07 --evidence "Node A posts accepted samples"
```

## Why this is safer than a single giant prompt

Each session has a testable boundary and its own Git recovery point. The AI can continue automatically, but it cannot legitimately mark progress without the required evidence and checkpoint.
