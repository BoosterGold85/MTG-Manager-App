#!/usr/bin/env python3
"""Measure one Claude Code session from its saved transcript: tokens per agent, and files read twice.

  usage.py            newest session for this project (run it from the project root, after you exit Claude)
  usage.py PATH       a specific session .jsonl file

Figures come from the local transcript. They are not a bill and not your plan's limit percentage.
"""
import json, os, re, sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

FIELDS = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens")


def rows(path):
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            yield row


def newest():
    root = Path(os.environ.get("CLAUDE_CONFIG_DIR", Path.home() / ".claude")) / "projects"
    folder = root / re.sub(r"[^A-Za-z0-9]", "-", str(Path.cwd().resolve()))
    files = sorted(folder.glob("*.jsonl"), key=lambda p: p.stat().st_mtime)
    if not files:
        sys.exit(f"No session found in {folder}. Run this from the project root, or pass the session file.")
    return files[-1]


def blocks(row):
    content = (row.get("message") or {}).get("content")
    return [b for b in content if isinstance(b, dict)] if isinstance(content, list) else []


def names(main):
    """Map agent ids to agent types, using the calls recorded in the main transcript."""
    kind, out = {}, {}
    for row in rows(main):
        for b in blocks(row):
            if b.get("type") == "tool_use" and b.get("name") in ("Agent", "Task"):
                kind[b.get("id")] = (b.get("input") or {}).get("subagent_type", "general-purpose")
            if b.get("type") == "tool_result" and b.get("tool_use_id") in kind:
                result = row.get("toolUseResult")
                found = result.get("agentId") if isinstance(result, dict) else None
                if not found:
                    hit = re.search(r"agentId:?\s*([A-Za-z0-9_-]+)", json.dumps(b.get("content")))
                    found = hit and hit.group(1)
                if found:
                    out[found] = kind[b["tool_use_id"]]
    return out


def measure(path):
    usage, models, files, times, label = {}, set(), set(), [], None
    for row in rows(path):
        label = label or row.get("attributionAgent")
        if row.get("timestamp"):
            times.append(row["timestamp"])
        msg = row.get("message") or {}
        if row.get("type") == "assistant" and isinstance(msg, dict):
            if msg.get("model") and msg["model"] != "<synthetic>":
                models.add(msg["model"])
            # One message is saved as several lines, so keep the largest figure per message.
            seen = usage.setdefault(msg.get("id") or row.get("uuid"), dict.fromkeys(FIELDS, 0))
            for f in FIELDS:
                seen[f] = max(seen[f], (msg.get("usage") or {}).get(f) or 0)
        for b in blocks(row):
            if b.get("type") == "tool_use" and b.get("name") == "Read":
                target = (b.get("input") or {}).get("file_path")
                if target:
                    files.add(target)
    stamps = [datetime.fromisoformat(t.replace("Z", "+00:00")) for t in times]
    mins = (max(stamps) - min(stamps)).total_seconds() / 60 if stamps else 0
    return {f: sum(u[f] for u in usage.values()) for f in FIELDS}, models, files, mins, label


def main():
    if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help"):
        sys.exit(__doc__)
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else newest()
    if not path.is_file():
        sys.exit(f"No such file: {path}")
    known, people = names(path), [("lead", *measure(path)[:4])]
    for sub in sorted((path.parent / path.stem / "subagents").rglob("agent-*.jsonl"), key=lambda p: p.stat().st_mtime):
        use, models, files, mins, label = measure(sub)
        meta = sub.with_name(sub.stem + ".meta.json")
        try:
            label = json.loads(meta.read_text(encoding="utf-8")).get("agentType") or label
        except (OSError, ValueError, AttributeError):
            pass
        ident = sub.stem.removeprefix("agent-")
        people.append((known.get(ident) or label or f"unnamed {ident[:8]}", use, models, files, mins))
    print(f"Session: {path}\n")
    print("| agent | model | new input | cache write | cache read | output | total | minutes |\n|---|---|---|---|---|---|---|---|")
    grand = 0
    for who, use, models, _, mins in people:
        total = sum(use.values())
        grand += total
        print(f"| {who} | {', '.join(sorted(models)) or '?'} | " + " | ".join(f"{use[f]:,}" for f in FIELDS) + f" | {total:,} | {mins:.1f} |")
    print(f"\nTotal tokens, all types: {grand:,}")
    print("Cache reads cost far less than output, so compare each column, not only the total.")
    print("Minutes run from first to last message, so they include time spent waiting for you.")
    readers = defaultdict(list)
    for who, _, _, files, _ in people:
        for f in files:
            readers[f].append(who)
    twice = {f: w for f, w in readers.items() if len(w) > 1}
    print(f"\nFiles opened with Read by more than one agent: {len(twice)} of {len(readers)}")
    for f, w in sorted(twice.items()):
        print(f"- {f}: {', '.join(w)}")
    print("Files viewed through shell commands are not counted.")


if __name__ == "__main__":
    main()
