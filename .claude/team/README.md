# Agent team

**Needs:** Claude Code 2.1.273 or later (so your account skills sync to the terminal) and Python 3.9 or later.

**Install:** unzip into your project's root folder so the files land in its `.claude/` folder. `unzip -n agent-team.zip -d /path/to/project` never overwrites an existing file. Your `CLAUDE.md` is not touched; `.claude/rules/agent-team.md` loads alongside it.

**Update an older copy:** `unzip -o agent-team.zip -d /path/to/project` replaces the team files, including any edits you made to them. Your `log.jsonl` is not in the package, so it is kept, and older entries still load.

**Check:** start `claude` in the project and ask "which project agents do you have?" You should see scout, builder and challenger.

**Use:** just ask for work. The main session is the Lead and runs on whatever model you chose with `/model`. To force a choice, say "use scout" or "builder on sonnet".

**Log:** `python3 .claude/team/log.py report`. Record your own decision with `python3 .claude/team/log.py human TASK_ID accepted`. Entries are stored in `.claude/team/log.jsonl`. Add that file to `.gitignore` if the repo is shared.

**Measure a session:** exit Claude, then run `python3 .claude/team/usage.py` from the project root.

**Remove:** delete `agents/scout.md`, `agents/builder.md`, `agents/challenger.md`, `rules/agent-team.md`, and the `team` and `pilots` folders.
