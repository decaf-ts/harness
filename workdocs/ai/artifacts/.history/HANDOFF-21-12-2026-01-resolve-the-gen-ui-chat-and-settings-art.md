---
generated_at: 2026-12-21T00:15:28Z
author: claude/opus-5.5
session: not available
goal: "resolve the gen-ui, chat and settings artifacts in a separate worktree"
resolved_by: "claude/sonnet-5.5"
resolved_session: "2f58d598-8f5d-43b1-a4b3-463d809b5934"
resolved_at: "2026-12-21"
resolution: "resumed"
---

# Handoff — 2026-12-21

> A fresh agent reads this to continue the work.
> Do not duplicate artifacts (PRDs, plans, ADRs, commits, diffs).
> Reference them by path or URL.

**This work is done in a NEW, separate git worktree, never in the main checkout.** The owner keeps
working in the main checkout (`/home/demerson/development/pdm/harness`) meanwhile, and it must stay
on branch `spec/harness-ui-tokens-and-elements`. Create the worktree from the head of that branch
(after the commits that filed these artifacts) with a NEW branch name:

```bash
git worktree add -b <new-branch> .claude/worktrees/<name> spec/harness-ui-tokens-and-elements
```

One branch for the whole round. Install dependencies inside the worktree only. Delegates never
touch the main checkout or any other worktree, never run `git checkout`/`switch` there, never push.

## Goal of next session

The owner restarts the session; whoever restarts continues from here. Resolve the artifacts below
in the worktree, gen-ui first. Owner requirement: gen-ui comes enabled by default.

## State of play

- Done (main checkout, branch `spec/harness-ui-tokens-and-elements`, pushed by the orchestrator):
  conversation body parity delivered and archived in
  `workdocs/ai/specs/features/.history/conversation-body-parity/`; the 15 artifacts below filed;
  the duplicate `TICKET-20-12-2026-03` (src-ui specs) renumbered to `TICKET-20-12-2026-04`.
- Paused: regression-test spec `workdocs/ai/specs/features/chat-regression-tests/` (`src/ui`
  specs do not run at base: `BUG-20-12-2026-01`, `BUG-20-12-2026-02`, `TICKET-20-12-2026-04`,
  NG0203). Until it lands, frontend proof is a browser run plus the frontend typecheck.
- Open artifacts filed before this round stay open and unchanged; the owner reviews them later.

### Recommended order

1. Gen-ui: `BUG-21-12-2026-02` (stale import) with `BUG-21-12-2026-01` (action URL), then
   `TICKET-21-12-2026-01` (enabled by default), then `TICKET-21-12-2026-02` (dsh->decaf rename,
   spec route, one-way door).
2. Chat and settings bugs: `BUG-21-12-2026-03` (session without workspace), `-04` (custom model
   catalogue, API), `-05` (settings), `-06` (visual polish).
3. API/feature tickets as the owner decides: `TICKET-21-12-2026-03` (stop endpoint), `-04`
   (request log), `-05` (turn timer, needs the placement answer), `-06` (approval dock), `-07`
   (rollback/fork, needs Q2), `-08` (queued messages), `-09` (markdown parser dedupe).

### Team flow (`pdm`)

- Planner: subagent, opus, medium effort (session override). Implementer: `claudep`, opus, high.
  Reviewer: `claudep`, fable, xhigh. Dispatch every delegate through the `runner` skill pages
  (`/home/demerson/.claude/skills/runner/SKILL.md`, `references/claude-provider.md`).
- Bug route for bugs (`BUG-*` is the source, never duplicated); spec route (`spec-fast`) for big
  items: the rename, the turn timer, the approval dock.
- Fix rounds resume the delegate by its session UUID; the same short id may be reused. Never stop
  a session right after resuming it.

### Repository rules

- `AGENTS.md` and `workdocs/ai/project/instructions.md`: library components first; harness
  components imported only through `@harness/gen-ui`, `@harness/ui`, `@harness/slots`,
  `@harness/agent`; the `theme.ts` class map contract; tokens `--dcf-harness-*`; prefix `dcf-`,
  never `dsw-`; keep `PARITY.md` updated.
- Commits: `DECAF-895 <summary>`, by explicit path, no AI attribution line. Delegates never push.

### Owner standing rules

- Never commit a screenshot, print or analysis file. Never delete local prints, analysis or
  scratch data without the owner's explicit order (an earlier cleanup deleted prints the owner
  wanted to keep).
- Never write the reference app's name or path in any file.
- Never verify with the mock provider. Use the real model through the `custom` provider env,
  loaded into the API process only, model name `pdm`. Never print or write the key.
- Verify visually in a browser with measured values. Run the app from the worktree on free ports
  with isolated data, and stop what you start.
- API problems become tickets; frontend problems are fixed.
- Replies to the owner: short and direct, in Portuguese.

### Setup traps

- `npm ci` fails with ERESOLVE (ionic 9 vs `@decaf-ts/for-angular` 1.7.2): use
  `npm ci --legacy-peer-deps`. The lockfile stays unchanged.
- The registry copy of `@decaf-ts/for-angular` lacks parts the app needs: link the worktree's
  `node_modules/@decaf-ts/for-angular` to the main checkout's git-ignored `angular-lib`
  (read-only use).
- `src/ui` specs do not run at base (see the paused spec above).
- Browser and real-model run method used by the reviewers: see
  `workdocs/ai/specs/features/.history/conversation-body-parity/REVIEW.md` and its `evidence/`.

## Open decisions

- `TICKET-21-12-2026-05`: timer placement A ("Completed in 12s" line under the user prompt, as
  upstream `dsh` and the spec) or B (duration chip in the assistant action row on hover).
- `TICKET-21-12-2026-07`: spec Q2, add "Roll back to here" and "Fork"?
- `TICKET-21-12-2026-02`: keep `validate_dsh_ui` as a deprecated alias for one release? (The
  `dsh-ui` fence alias is required.)
- `TICKET-21-12-2026-08`: client persistence or a server-side queue.
- `TICKET-21-12-2026-01`: where the default lives (config default, `.env.template`, onboarding).

## Skills to use

- `skt-teams` — runs the `pdm` team flow and its playbooks.
- `runner` — dispatches the implementer and reviewer (`claudep`) and resumes fix rounds.
- `decaf-angular-consumer` — every frontend fix in `src/frontend` and `src/ui`.
- `decaf-angular-styling` — the visual-polish bug and the gen-ui styling check.
- `spec-fast` — the rename, the turn timer and the approval dock.

## Artifacts

- `workdocs/ai/artifacts/BUG-21-12-2026-01-gen-ui-action-loop-posts-to-the-web-orig.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-02-chat-renders-gen-ui-from-the-stale-libra.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-03-workspace-chat-session-is-created-withou.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-04-custom-provider-offers-catalogue-models.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-05-settings-pages-show-raw-i18n-keys-and-ha.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-06-global-visual-polish-primary-button-cont.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-01-gen-ui-plugin-must-be-enabled-by-default.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-02-rename-gen-ui-dsh-naming-to-decaf-valida.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-03-server-endpoint-to-stop-a-running-sessio.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-04-record-tool-schemas-and-the-final-reques.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-05-per-turn-timer-and-its-panel-spec-slices.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-06-approval-dock-in-the-workspace-chat-spec.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-07-roll-back-to-here-and-fork-actions-in-th.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-08-queued-composer-messages-are-lost-on-rel.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-09-deduplicate-the-chat-markdown-parser-and.md`
- Paused spec: `workdocs/ai/specs/features/chat-regression-tests/`
- Archived spec: `workdocs/ai/specs/features/.history/conversation-body-parity/`
- Branch: `spec/harness-ui-tokens-and-elements`

---

_Inspired by Matt Pocock's handoff (MIT). See README for full credit._
