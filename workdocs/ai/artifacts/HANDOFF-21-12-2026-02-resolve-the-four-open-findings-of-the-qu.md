---
generated_at: 2026-12-21T12:29:34Z
author: claude/sonnet-5.5
session: 2f58d598-8f5d-43b1-a4b3-463d809b5934
goal: "resolve the four open findings of the queue round"
---

# Handoff — 2026-12-21

> A fresh agent reads this to continue the work.
> Do not duplicate artifacts (PRDs, plans, ADRs, commits, diffs).
> Reference them by path or URL.

## Goal of next session

Resolve the four open findings of the round: `BUG-21-12-2026-12`, `-13`, `-14` and `TICKET-21-12-2026-13`. The owner chooses who runs it; ask before dispatching anything.

## State of play

- Done: the whole queue of `HANDOFF-21-12-2026-01` is delivered, reviewed and merged (fast-forward) into `spec/harness-ui-tokens-and-elements` at `f6d92cb`, pushed. The session worktree and `task/genui-2f58d598` (local and remote) are removed.
- Done: flow folders with their reports and flagged decisions are under `workdocs/ai/specs/features/.history/` and `workdocs/ai/tasks/.history/`.
- In flight: nothing.
- Blocked: nothing.
- Each finding carries its own repro and suggested fix. Recommended order: `TICKET-21-12-2026-13` and `BUG-21-12-2026-12` (both visible in use, both about sessions), then `BUG-21-12-2026-13` and `-14` (plugin loading; one integration test each).
- The main checkout holds about a hundred untracked screenshots and evidence files copied from the removed worktree (`git status --porcelain`). Never commit screenshots or data directories; some provider dumps may hold URLs. Never delete them without the owner's explicit order.
- `workdocs/ai/sessions/genui-worktree-versions/` (git-ignored) keeps the worktree's version of 12 generated files that differed from the main checkout.

## Open decisions

- Session auto-resume (raised by the owner, not decided): keep the plugin opt-in, or always load it with policy `ask` as default. A change needs a ticket.
- `harness serve --enable-plugin` replaces the plugin list and so turns gen-ui off. Keep, or make it additive.
- Older artifacts of `08-12` and `17-12` to `20-12` in `workdocs/ai/artifacts/` stay outside this goal.

## Owner rules

- Reuse existing components (`src/ui/*`, then `@decaf-ts/for-angular`); no new one without need.
- Update the READMEs the change makes necessary.
- Never write the reference applications' name or path in a repository file.
- Verify visually with measured values; real model, never the mock; never print a key.
- Commits: `DECAF-895 <summary>`, by explicit path, no AI attribution.
- `src/ui/agent` still imports `@decaf-ts/for-angular/agent`: that library entry must not be deleted. The library `files` entry is no longer imported here.

## Skills to use

- `decaf-angular-consumer` — the gen-ui block state and the workspace session list.
- `harness-plugin` — the two plugin loading bugs.
- `decaf-angular-testing` — the reload and fork regression tests.

## Artifacts

- `workdocs/ai/artifacts/BUG-21-12-2026-12-genui-block-state-does-not-restore-after.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-13-plugin-loader-reports-bundles-for-a-disa.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-14-session-auto-resume-service-is-registere.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-13-forked-and-rewound-child-sessions-are-not-listed-under-the-workspace.md`
- Branch: `spec/harness-ui-tokens-and-elements`

---

_Inspired by Matt Pocock's handoff (MIT). See README for full credit._
