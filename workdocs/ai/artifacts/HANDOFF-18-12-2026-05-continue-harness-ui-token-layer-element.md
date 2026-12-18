---
generated_at: 2026-12-18T21:49:21Z
author: claude/sonnet-5-5
session: harness-teams-2026-12-18
goal: "continue harness-ui token layer + element fixes + BEM standards spec (round 3 adjustments), browser backend spec, team pdm mode"
---

# Handoff — 2026-12-18

> A fresh agent reads this to continue the work.
> Reference artifacts by path; verify every claim against the current checkout before acting.

## Goal of next session

Finish the spec `harness-ui-tokens-and-elements` (apply the owner's round-3 answers below), get the owner's go, then run its implementation in ONE separate worktree through team `pdm` (claudep). The owner talks Portuguese in caveman style; every file is English.

## State of play

- Branch `refactoring`, last commit `e0e9955` (spec round 2). Working tree dirty only with the owner's `AGENTS.md` edit: leave it. Nothing pushed since the owner rewrote history (commit `2b67368` message is being redone by the owner): do NOT push or force-push without asking; the tree is not clean.
- Done and committed: backend spec `workdocs/ai/specs/features/browser-backend/` (commit `90b2460`) + `TICKET-18-12-2026-02` (Tauri carrier, deferred); styles files `src/ui/harness/styles/{tokens.css,variables.css,TOKENS.md,INVENTORY.md,README.md}` (exact names, NO `harness-` prefix: the owner got angry twice); the `agent-orchestrator` name was replaced by "user suggestion" in tracked files (commit `e7d9f69`; never name that repo in git); Workspace UI work, moves to `src/ui/harness/workspaces`, `WorkspaceService` rename (earlier in the day, see `HANDOFF-18-12-2026-04-*`).
- Spec `workdocs/ai/specs/features/harness-ui-tokens-and-elements/` (validators exit 0, complexity 10): slice S1 token layer (`variables.css` is the single entry: `@import` for-angular, then `tokens.css`, then overrides by name with `var(--dcf-harness-<slug>)`; angular.json registers only that entry), S2 native-element batches B0-B10 (69 templates), S3 decaf standards + BEM removal (`evidence/STANDARDS.md`, batches B1-B18), B11 renames `ngx-decaf-dsw-*` to `ngx-decaf-agent-*`. `S-PRIM` was dropped (owner: nothing from for-angular primitives; the owner ports the text primitive himself).
- NOT yet applied to the spec (round 3, owner's last messages): (1) the `--dcfh-` -> `--dcf-` rename is DONE by the owner (commit `11ac144`: `tokens.css` now has 572 plain `--dcf-*`, no `--dcfh-`); remove it from preconditions and word it as "verify with these greps". (2) `--dcf-harness-*` is the correct final naming: S1 renames the 572 `--dcf-*` in `tokens.css` to `--dcf-harness-<slug>`; add a check that no plain `--dcf-*` remains in `tokens.css` except an explicit kept list (interim state: plain names collide with for-angular names). (3) the owner answered "ajuste" to the interim-collision note. Resume the planner or start a new one with these; re-run `validate_plan.py`/`validate_checks.py` (in `/home/demerson/.claude/skills/spec-lean/scripts/`).
- Blocked/paused: browser-backend implementation waits for the owner ("quando juntar a gente segue"); he also said the `theme` as input idea and the browser spec "is being done there already": ask before touching either.
- No claudep session is left running (verify with `claude agents --json`). Team mode state was lost: re-activate it.

## Open decisions

- Brand font: S1 flags that `src/theme/variables.scss` (Montserrat) loads last and keeps winning; the owner has not answered clearly (he said "1 ja fiz, verifique": unclear which item; tree showed no font change).
- "boosters": the owner said use "as skills globais e em boosters" for accessibility; I could not identify a skill by that name (candidates: `accessibility-audit`, `fixing-accessibility`, `baseline-ui`, `improve-ui` if installed). Ask.
- When to start implementation and whether browser-backend runs after (two worktrees at once is an exception to the contract).
- The 11 identifiers `--ao-*`/`.ao-*`/`data-ao-*` left in `tokens.css`/`TOKENS.md` (names, not prose): rename inside S1 or keep.

## Skills to use

- `skt-teams` — activate team `pdm` first (`node /home/demerson/.claude/skills/skt-teams/scripts/teams.mjs activate pdm` from the repo root), then read its `references/session-contract.md` and `../spec-fast/references/orchestrated.md`: orchestrator never edits files, delegates, commits, asks on doubt.
- `runner` — read `references/claude-provider.md` before EVERY launch; launch only via `scripts/launch-claude-provider.sh` (prompt as ai-memory page, workspace `default`, project `decaf-ts-harness`; planner entry `--model fable --effort xhigh`, implementer `--model opus --effort high`; `fable` resolves to DeepSeek-V4.1-Flash, `opus` to neutron); run `scope-check.py` after each run and `cleanup`.
- `spec-lean` — validators for any spec change.
- `accessibility-audit` — S1 contrast and S3 acceptance (WCAG 2.2 AA).
- `decaf-angular-styling` (project skill, `workdocs/ai/skills/`) — Tailwind in `theme.ts`, no BEM, `dcf-` prefix.

## Artifacts

- Spec: `workdocs/ai/specs/features/harness-ui-tokens-and-elements/` (`plan.md`, `checks.md`, `REPORT.md`, `evidence/`); its `IMPLEMENTER-PROMPT.md` and `REVIEWER-PROMPT.md` are git-ignored and exist only on this disk: copy them into the worktree.
- Spec: `workdocs/ai/specs/features/browser-backend/`; tickets `workdocs/ai/artifacts/TICKET-18-12-2026-02-*.md`, `TICKET-18-12-2026-03-*.md`.
- Earlier handoff: `workdocs/ai/artifacts/HANDOFF-18-12-2026-04-settings-logout-only-chat-region-parity.md`.
- Gotcha: `npx tsc` is rewritten by the RTK hook to the global tsc 5.8.3 (TS5103); use `./node_modules/.bin/tsc`.
- Gotcha: the real gate is `ng build --configuration development` run from `src/frontend` (tsc misses templateUrl errors).
- Gotcha: component specs cannot run (NG0203); the dev server on 4210 is the owner's.
- Worktree: branch `spec/harness-ui-tokens-and-elements` under `.claude/worktrees/`; install deps from the lockfile; tell the owner the path.
