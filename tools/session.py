#!/usr/bin/env python3
from __future__ import annotations
import argparse, json, re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TASKS = ROOT / "TASKS.md"
STATE = ROOT / ".bigbang" / "state.json"
EVIDENCE = ROOT / ".bigbang" / "evidence"
PROMPTS = ROOT / "prompts" / "sessions"
ROW = re.compile(r"^\| (S\d{2}) \| (\[[ x!\-]\] [A-Z_]+) \| (.*?) \| `session/\1` \| (.*?) \|$")

def now(): return datetime.now(timezone.utc).isoformat()

def load_rows():
    rows=[]
    for line in TASKS.read_text(encoding="utf-8").splitlines():
        m=ROW.match(line)
        if m: rows.append({"id":m.group(1),"status":m.group(2),"scope":m.group(3),"evidence":m.group(4)})
    return rows

def update_row(sid, status, evidence=None):
    lines=TASKS.read_text(encoding="utf-8").splitlines()
    out=[]; found=False
    for line in lines:
        m=ROW.match(line)
        if m and m.group(1)==sid:
            ev = m.group(4) if evidence is None else evidence.replace("|", "/")
            out.append(f"| {sid} | {status} | {m.group(3)} | `session/{sid}` | {ev} |")
            found=True
        else: out.append(line)
    if not found: raise SystemExit(f"Session {sid} not found in TASKS.md")
    TASKS.write_text("\n".join(out)+"\n", encoding="utf-8")

def load_state(): return json.loads(STATE.read_text(encoding="utf-8"))
def save_state(s):
    s["updated_at"]=now(); STATE.write_text(json.dumps(s, indent=2)+"\n", encoding="utf-8")

def prompt_path(sid): return PROMPTS / f"{sid}.md"

def main():
    ap=argparse.ArgumentParser(); sub=ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status")
    pnext=sub.add_parser("next"); pnext.add_argument("--emit-prompt", action="store_true")
    pp=sub.add_parser("prompt"); pp.add_argument("sid")
    ps=sub.add_parser("start"); ps.add_argument("sid")
    ppa=sub.add_parser("pause"); ppa.add_argument("sid"); ppa.add_argument("--note", required=True)
    sub.add_parser("resume")
    pc=sub.add_parser("complete"); pc.add_argument("sid"); pc.add_argument("--evidence", required=True)
    args=ap.parse_args(); rows=load_rows(); state=load_state()

    if args.cmd=="status":
        print(json.dumps(state, indent=2));
        for r in rows: print(f"{r['id']} {r['status']:<16} {r['scope']}")
        return
    if args.cmd=="next":
        current=next((r for r in rows if "IN_PROGRESS" in r["status"]), None)
        target=current or next((r for r in rows if "PENDING" in r["status"]), None)
        if not target: print("All sessions are DONE or BLOCKED."); return
        path=prompt_path(target["id"])
        if args.emit_prompt: print(path.read_text(encoding="utf-8"))
        else: print(f"{target['id']}: {target['scope']}\nPrompt: {path.relative_to(ROOT)}")
        return
    if args.cmd=="prompt": print(prompt_path(args.sid).read_text(encoding="utf-8")); return
    if args.cmd=="start":
        current=next((r for r in rows if "IN_PROGRESS" in r["status"] and r["id"]!=args.sid), None)
        if current: raise SystemExit(f"Cannot start {args.sid}; {current['id']} is already IN_PROGRESS")
        update_row(args.sid, "[-] IN_PROGRESS")
        state.update(current_session=args.sid,status="IN_PROGRESS",pause_note=None); save_state(state)
        print(f"Started {args.sid}"); return
    if args.cmd=="pause":
        update_row(args.sid, "[-] IN_PROGRESS")
        state.update(current_session=args.sid,status="PAUSED",pause_note=args.note); save_state(state)
        print(f"Paused {args.sid}: {args.note}"); return
    if args.cmd=="resume":
        print(json.dumps(state, indent=2))
        if state.get("current_session"): print(f"Prompt: {prompt_path(state['current_session']).relative_to(ROOT)}")
        return
    if args.cmd=="complete":
        ev_file=EVIDENCE/f"{args.sid}.json"; ev_file.parent.mkdir(parents=True, exist_ok=True)
        ev={"session":args.sid,"recorded_at":now(),"evidence":args.evidence,"required_tag":f"session/{args.sid}"}
        ev_file.write_text(json.dumps(ev, indent=2)+"\n", encoding="utf-8")
        update_row(args.sid, "[x] DONE", args.evidence)
        state.update(current_session=None,status="READY",pause_note=None); save_state(state)
        print(f"Marked {args.sid} DONE. Now run the mandatory checkpoint script."); return

if __name__=="__main__": main()
