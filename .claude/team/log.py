#!/usr/bin/env python3
"""Agent performance log. One JSON object per line in log.jsonl beside this file.

Log every task, Lead-only ones included: they are the control group.

  log.py add --category bugfix --complexity low --risk low --lead opus --agents none \\
      --first-try pass --automated pass --independent skipped \\
      --skip-reason "low risk" --human pending --note "date parser"
  log.py add --category bugfix --complexity medium --risk moderate --lead opus \\
      --agents builder:sonnet,challenger:sonnet --first-try pass --automated pass \\
      --independent fixes --human pending --contrib "challenger: found leap-year bug"
  log.py human 3 accepted                   record the user's decision
  log.py defect 3 "broke on leap years"     record a defect found after completion
  log.py report                             compare like with like

Three kinds of evidence, never merged:
  automated    commands anyone can rerun: tests, types, builds, comparisons
  independent  a review by someone who did not produce the work
  human        the user's own decision
"""
import argparse, json, sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

LOG = Path(__file__).resolve().parent / "log.jsonl"
MIN_SAMPLES = 5  # per side, before a comparison counts as evidence


def load():
    tasks, defects = {}, defaultdict(list)
    if LOG.exists():
        for n, line in enumerate(LOG.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
                if row["type"] == "task":
                    tasks[row["id"]] = modern(row)
                elif row["type"] == "human":
                    tasks[row["task"]]["human"] = row["decision"]
                elif row["type"] == "defect":
                    defects[row["task"]].append(row["text"])
            except (ValueError, KeyError, TypeError):
                print(f"warning: skipped unreadable line {n}", file=sys.stderr)
    return tasks, defects


def modern(row):
    """Read entries from the first version of this log without guessing what they did not record."""
    if "automated" in row:
        return row
    by, ok = row.get("by", ""), row.get("verified", "none")
    lead = row.get("agent") == "lead"
    return {**row, "risk": "unrated", "lead": row["model"] if lead else "unknown",
            "agents": [] if lead else [f"{row['agent']}:{row['model']}"],
            "automated": ok if by in ("tests", "lead") else "none",
            "independent": "unknown", "human": "pending"}


def append(row):
    row["at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def add(a):
    reviewed = a.independent != "skipped"
    if not reviewed and not a.skip_reason:
        sys.exit("error: --skip-reason is required when the independent review was skipped")
    if reviewed and not a.agents:
        sys.exit("error: an independent review needs the reviewer listed in --agents")
    tasks, _ = load()
    row = {k: v for k, v in vars(a).items() if k != "cmd" and v is not None}
    row.update(type="task", id=max(tasks, default=0) + 1)
    append(row)
    print(f"logged task {row['id']}")
    for gap in gaps(row):
        print(f"note: {gap}")


def gaps(t):
    out = []
    if t["automated"] != "pass":
        out.append("automated checks have not passed")
    if t["risk"] in ("moderate", "high") and t["independent"] == "skipped":
        out.append(f"{t['risk']} risk needs an independent review")
    if t["independent"] == "reject":
        out.append("the independent review rejected it")
    if t["risk"] == "high" and t["human"] != "accepted":
        out.append("high risk: do not deploy without the user's approval")
    return out


def known(a):
    if a.task not in load()[0]:
        sys.exit(f"error: no task {a.task}")


def human(a):
    known(a)
    append({"type": "human", "task": a.task, "decision": a.decision})
    print(f"task {a.task}: {a.decision}")


def defect(a):
    known(a)
    append({"type": "defect", "task": a.task, "text": a.text})
    print(f"defect recorded on task {a.task}")


def summary(ts, defects):
    tried = [t for t in ts if t["first_try"] != "unknown"]
    tokens = [t["tokens"] for t in ts if "tokens" in t]
    reviewed = [t for t in ts if t["independent"] in ("accept", "fixes", "reject")]
    return (f"{len(ts)} | {sum(t['first_try'] == 'pass' for t in tried)}/{len(tried)} "
            f"| {sum(t['retries'] for t in ts)} | {sum(t['automated'] == 'pass' for t in ts)}/{len(ts)} "
            f"| {sum(t['independent'] == 'accept' for t in reviewed)}/{len(reviewed)} "
            f"| {sum(t['human'] == 'accepted' for t in ts)}/{len(ts)} "
            f"| {sum(len(defects[t['id']]) for t in ts)} "
            f"| {round(sum(tokens) / len(tokens)) if tokens else 'n/a'} |")


def report(_):
    tasks, defects = load()
    if not tasks:
        print("No tasks logged yet.")
        return
    ordinary = [t for t in tasks.values() if not t.get("experiment")]
    groups = defaultdict(lambda: defaultdict(list))
    for t in ordinary:
        groups[(t["category"], t["complexity"], t["risk"])][bool(t["agents"])].append(t)
    head = ("| who | tasks | first try passed | retries | automated passed | review accepted | user accepted | later defects | avg tokens |\n"
            "|---|---|---|---|---|---|---|---|---|")
    print("Each block holds one category, complexity and risk. Do not compare across blocks.")
    for key, sides in sorted(groups.items()):
        print(f"\n## {' / '.join(key)}\n{head}")
        for delegated, name in ((False, "Lead only (control)"), (True, "Delegated")):
            if sides[delegated]:
                print(f"| {name} | {summary(sides[delegated], defects)}")
        lead, deleg = len(sides[False]), len(sides[True])
        if min(lead, deleg) < MIN_SAMPLES:
            print(f"Not enough to compare: {lead} Lead-only and {deleg} delegated, {MIN_SAMPLES} of each needed.")
        else:
            print("Enough to compare, but tasks were not assigned at random. Check that the two sides are alike.")
    trials = defaultdict(list)
    for t in tasks.values():
        if t.get("experiment"):
            trials[t["experiment"]].append(t)
    for name, ts in sorted(trials.items()):
        print(f"\n## Experiment {name} (kept out of the figures above)\n{head}")
        for t in ts:
            print(f"| #{t['id']} {', '.join(t['agents']) or 'Lead only'} | {summary([t], defects)}")
    sections = (("Open gaps", lambda t: gaps(t)), ("Why review was skipped", lambda t: [t.get("skip_reason")]),
                ("Contributions", lambda t: t.get("contrib") or []), ("Duplicated work", lambda t: [t.get("overlap")]),
                ("Escalations", lambda t: [t.get("escalated")]), ("Lessons", lambda t: [t.get("lesson")]),
                ("Defects found later", lambda t: defects[t["id"]]))
    for title, pick in sections:
        lines = [f"- #{t['id']} {x}" for t in tasks.values() for x in pick(t) if x]
        if lines:
            print(f"\n{title}:\n" + "\n".join(lines[-12:]))


def count(s):
    n = int(s)
    if n < 0:
        raise argparse.ArgumentTypeError("must be 0 or more")
    return n


def agent_list(s):
    if s == "none":
        return []
    parts = [p.strip() for p in s.split(",")]
    if not all(p.count(":") == 1 and all(p.split(":")) for p in parts):
        raise argparse.ArgumentTypeError('use "none" or name:model pairs, e.g. builder:sonnet,challenger:sonnet')
    return parts


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
s = p.add_subparsers(dest="cmd", required=True)
q = s.add_parser("add", help="log one finished task")
q.add_argument("--category", required=True, help="reuse an existing name where one fits: research, bugfix, feature, refactor, data...")
q.add_argument("--complexity", required=True, choices=["low", "medium", "high"])
q.add_argument("--risk", required=True, choices=["low", "moderate", "high"])
q.add_argument("--lead", required=True, help="model the Lead ran on")
q.add_argument("--agents", required=True, type=agent_list, help='"none" for Lead-only, else name:model pairs separated by commas')
q.add_argument("--first-try", required=True, choices=["pass", "fail", "unknown"], help="did the first finished attempt pass the automated checks?")
q.add_argument("--automated", required=True, choices=["pass", "fail", "none"], help="final automated result, run by the Lead")
q.add_argument("--independent", required=True, choices=["accept", "fixes", "reject", "skipped"], help="first verdict from a reviewer who did not do the work")
q.add_argument("--skip-reason", help="required when the independent review was skipped")
q.add_argument("--human", choices=["pending", "accepted", "rejected"], default="pending", help="only the user's own words count")
q.add_argument("--retries", type=count, default=0)
q.add_argument("--tokens", type=count, help="from usage.py; omit if unknown, never estimate")
q.add_argument("--minutes", type=count)
q.add_argument("--contrib", action="append", help='unique contribution, e.g. "challenger: found X"; repeat per agent')
q.add_argument("--overlap", help="work that two agents both did")
q.add_argument("--experiment", help="label for a deliberate trial; kept out of ordinary comparisons")
q.add_argument("--escalated", help="reason, if it was escalated")
q.add_argument("--lesson")
q.add_argument("--note", help="short task label, no secrets")
h = s.add_parser("human", help="record the user's decision on a task")
h.add_argument("task", type=int)
h.add_argument("decision", choices=["accepted", "rejected"])
d = s.add_parser("defect", help="record a defect found after completion")
d.add_argument("task", type=int)
d.add_argument("text")
s.add_parser("report", help="print the summary")

if __name__ == "__main__":
    a = p.parse_args()
    {"add": add, "human": human, "defect": defect, "report": report}[a.cmd](a)
