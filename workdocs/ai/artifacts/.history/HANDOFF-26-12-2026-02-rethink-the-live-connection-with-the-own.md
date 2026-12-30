---
generated_at: 2026-12-26T05:58:31Z
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
goal: "Rethink the live connection with the owner"
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-26"
resolution: "resumed"
---

# Handoff: rethink the live connection with the owner

Written on purpose without saying how to do anything (owner's order): the last session carried the mistakes of its design into the work. This file says what
is wanted and how things stand. Read the code with fresh eyes, form your own view, and talk to the owner before writing any code.

## Goal of next session

The live connection between the screen and the server (what arrives by itself: the answer of a conversation, terminal, git, files, notices).

What the owner wants, in their words, translated:

- "One connection service, and it has more than one option."
- "It reads from the database which one is the source, so it does not depend on the front end."
- "I do not want us to write more code than needed."
- "A practical way to change the connection: if I want SSE, if I want WebSocket, if I want anything else, in one single place."
- The front end asks, receives the data, and does not know what carries it.
- Names must say what the class is. `Live...` was named by the last session and the owner does not recognise it as the name of anything.
- The architecture matters, not the number of tests.

The owner wants to understand the present flow first: where a request starts, where it goes, where it arrives.

**Start nothing by yourself.** The owner opens the talk; analyse and answer, and write code only on a clear yes.

## State of play

- Branch `refactoring`, pushed: `origin/refactoring` is at `2791490d`, the same as the local one. All gates passed on it (`REPORT-push-gates-3.md`). No worktree, no session
  of the last work running.
- Delivered in the last round: page colour of the harness given to the library, voice settings saved with the plugin off, one switch in Settings > Voice that turns it on and off
  (only Voice: the owner does not want it in the other plugins).
- The application runs on SSE today. The calls start in the browser.
- There is a WebSocket in the code, switched off. The screens do not use it, but for one: the download of the Gen UI engines. The owner judged its design wrong. Its plan
  was removed; the decisions AD-088 to AD-090 are history, **not a guide** (AD-094).
- What a person feels today because of the connection: with about six tabs open the browser stops loading (`BUG-23-12-2026-11`); a turn started in another tab does not show
  (`BUG-25-12-2026-02`); the workflow and agentic run screens may not update when the server asks for a password (`BUG-25-12-2026-12`, read in the code, not seen on the screen).
- Queue: besides those three: libraries that wait for new versions, things the owner postponed, and one round only of CSS (`TICKET-23-12-2026-01`), when they ask.

## Open decisions

1. The connection: the owner decides with the new session. The switch-over was also to be talked over with a colleague; ask if that still holds.
2. Settled, do not ask again: no tests to be written just for the front end; for-angular is not touched from here; the switch only in Voice; what is postponed stays postponed
   (side menu that collapses by itself, "Open with" of the right click, plugins for another app, the new name of the brand colour token, desktop companion).

## How the owner works

- Portuguese, short: two or three lines, simple words, an example, where it is on the screen. One subject at a time. A question from them gets an answer, nothing else.
- Never start a thing they did not say yes to. Never propose again what they refused. Something small and decided is done at once, and they are told when it is ready.
- Before proposing a behaviour, look at the reference application they pointed to (ai-memory, `_rules/`). This is a product, never worse than the competition.
- Before calling something a bug, see it on the screen.
- Commits: `DECAF-895 kind(scope): summary`, no AI attribution. `workdocs/ai` is committed too; the repository is public, so no private name, path or open security hole goes in. A push needs their yes. No install without it.
- Do not stop the applications of the owner. `rm -rf` is blocked: they get the command to run.

## Skills to use

- `harness-plugin`: the contract of a plugin, if the work reaches one.
- `harness-settings`: the settings model and its page.
- `runner`: only when the owner asks to delegate; read `references/claude-provider.md` first.
- `task-observer`: its session start protocol.

## Artifacts

- `/home/demerson/development/pdm/harness/workdocs/ai/project/instructions.md` (decisions "Live connection" and "Architecture before tests")
- `/home/demerson/development/pdm/harness/workdocs/ai/specs/STATE.md` (AD-094)
- `/home/demerson/development/pdm/harness/workdocs/ai/reports/REPORT-push-gates-3.md`
- `/home/demerson/development/pdm/harness/workdocs/ai/artifacts/` (the open files named above)
