# chat-screen-adjustments - report

**Base commit:** 567d4abe0359f13a9ebe1445a0f2d563633e67dd

## Playbook
feature. Route: spec (more than 10 non-test files across `src/shared`, `src/core/agent`, `src/server`, `src/core/workspace`, `src/ui/agent`, `src/ui/harness`, `src/frontend`; additive persisted payload fields and a shared export). Playbook: `feature` (new and changed behaviour across five chat-screen items). Source: ai-memory `notes/harness-chat-screen-fixes.md` (owner, 2026-12-21). Coordinated open artifact: `workdocs/ai/artifacts/TICKET-21-12-2026-05-per-turn-timer-and-its-panel-spec-slices.md` (item 4; its open placement question is answered by owner item 4 and screenshot 9: placement A, the "Completed in Ns" line under the user prompt above the divider, in the S3a/S3b slices; the ticket stays open until close, when the orchestrator archives it).

## Trace
See `evidence/SURVEY.md` for the full file:line trace and live measurements. Summary:
- Item 1: chat root is `h-[calc(100dvh_-_134px)] max-[769px]:h-[calc(100dvh_-_198px)]` (`harness-workspace-chat/theme.ts:47`) inside the library fullscreen page wrapper (`min-h-screen py-7.5`, `AppRoutes.ts:55-66`); the Ionic `ion-content` shadow `.inner-scroll` scrolls 107 px at 1300x920 and scrolling it moves the composer (top 721 -> 614). Transcript scrolls internally, but the page also scrolls and the chat does not fill the main region.
- Item 2: `harnessWorkspaceAttachmentInputTheme.glyph` (`harness-workspace-chat/theme.ts:106-107`) masks `/assets/harness/icons/plus.svg` (mynaui Plus); the shared attachment input falls back to `ngx-decaf-chat-icon name="plus"` (Tabler `tabler-plus` sprite) when `glyph` is empty.
- Item 3: no footer row below the composer; `WorkspaceService.activeWorkspace` exposes `title`/`path`; no git branch API; `GitService` exists in `@decaf-ts/integrations/devops/git` and is already used lazily by `BranchCoordinator`.
- Item 4: no timer header, injected context group or turn panel; `AgentLoopService` appends `system/message` as one concatenated string, fails to append/emit failed `turn/end` in the catch, and live frames have no `ts`; no `projectSessionTurns` in `src/shared/session/projections.ts`; `DcfChatTelemetryComponent` is strip-only; turn i18n keys already exist in both catalogues. Live real-model turn with the grep tool showed the tool row and reply only.
- Item 5: no chat navigation component exists anywhere. Reference behaviour (read-only) is a fixed-pitch rail of short marks with hover/focus preview card (1-line title, 3-line reply preview), click-to-scroll, active mark, hidden below a 48 px gutter, reduced motion.

## Data shape
- Turn activity: one pure fold `projectSessionTurns(events, options): SessionTurnProjection[]` in `src/shared/session/projections.ts` (exported from `@decaf-ts/harness/shared`; AD-009) over durable `SessionEvent[]` (and normalized live frames), producing per-turn `{ turnId, inputId?, startedAt, endedAt?, durationMs?, status: 'live'|'completed'|'stopped'|'failed', error?, model?, provider?, usage, steps, entries }` and ordered `TurnPanelEntry` rows (`kind: 'input'|'system'|'context'|'skills'|'reasoning'|'tool'|'usage'`, `seq`, `title`, `text?`, `data?`). `system/message.payload` gains additive `sections?: { name: string; text: string }[]` (rendered text the model received) so injections are one context entry each; old logs without it fall back to one system row. Live agent frames carry `ts`. `chat-telemetry` gains `variant: 'strip'|'turn'` and `turn: ChatTelemetryTurn | null` (door 5).
- Chat navigation: `ChatNavigationItem { id: string; title: string; preview: string }`, one per user message, derived in the workspace chat from `messages()`; new shared `DcfChatNavigationComponent` inputs `items`, `activeId`, output `navigate`.
- Footer: folder = active `WorkspaceSummary.title` (title/path from the existing registry API); "Local" = local workspace label; branch = `GET /workspaces/:workspaceId/branch` -> `{ branch: string | null }` read through existing `GitService.currentBranch()` (non-repo -> `null`, item hidden).
- Layout: chat root fills the shell main region (`h-full`/flex) instead of the viewport calculation; the workspace route's page wrapper is height-constrained so `ion-content` does not scroll.

## Decision
P2 at the boundary for the turn data and the layout, with P1 for the footer/navigation presentation
(`evidence/PROPOSALS.md`, written by the planner's one fix-proposals subagent):
- Layout: fix at the route/page boundary plus the chat root - the workspace route's page wrapper
  (the library fullscreen container/card/section chain) is constrained to the shell main region
  through route-scoped app code/styles (library read-only), and the chat root becomes a
  parent-relative fill column (`h-full min-h-0`) with the transcript as the only scroller and the
  composer/footer fixed below. The viewport subtraction `100dvh - 134px` is deleted; other routes
  and the shell keep their behaviour (rejected P3 shell-wide fill contract: broad blast radius for
  one screen; rejected P1 pure CSS override alone: leaves the hardcoded viewport math in the chat).
- Turn activity: fix at the event/data boundary - `AgentLoopService` records additive
  `system/message.sections`, emits live frame `ts`, appends/emits the durable failed `turn/end`
  (AD-008); `projectSessionTurns` (AD-009) is the one shared pure fold for live and reopened turns;
  `chat-telemetry` gains the presentational `variant="turn"` (door 5) with the timer header,
  divider, injected-context group, expandable producer bodies and the reused tool rows. Rejected
  P3 plugin prompt-contract rewrite: over-engineered for this screen; rejected parsing the
  concatenated system message: loses producer identity.
- Footer: reuse the existing workspace registry/`WorkspaceService` and the existing lazily
  imported `GitService` (as `BranchCoordinator` does) behind one additive
  `GET /workspaces/:workspaceId/branch`; render the compact row inside the existing chat host
  (no new footer component) with a small pure middle-truncation helper. Rejected P2/P3 workspace
  environment provider/cache component: more machinery than one footer needs; rejected adding
  `branch` to `GET /workspaces`: a git probe per workspace on every list.
- Chat navigation: P1 - a new reusable `DcfChatNavigationComponent` under `src/ui/agent`
  (`@harness/agent`, door 6) with the rail, preview card, keyboard/focus and reduced-motion rules;
  the workspace host derives items from `messages()`, marks message wrappers and scrolls the
  transcript's `[data-slot="transcript"]`.
DECISION FLAGGED FOR REVIEW: navigation rail as a new `src/ui/agent` component wired by the
workspace host (P1) vs adding an anchor/scroll contract to the shared `chat-conversation`/`chat-message`
components (P2) - P2 is more reusable for other chat surfaces and would own anchoring at the
transcript boundary, but it changes shared agent components whose Angular specs cannot run at base
(the frontend runner is red) and widens the diff for one screen; revisit when the runner is repaired.

## Throughput
- blocking first steps: S4's shared data shape first (`projectSessionTurns` + `system/message.sections` + frame `ts` + failed `turn/end`) before the turn UI; S3's branch endpoint before the footer UI; S1/S2 and S5 are UI-local.
- independent workstreams: S1+S2 (chat layout/attach), S3 (branch endpoint + footer), S4 (turn activity), S5 (chat navigation) touch mostly disjoint files; S1, S2, S3-footer and S4/S5 all edit `harness-workspace-chat` component/template/theme and S4/S5 both edit the same template, so they run in sequence.
- shared mutable state: `HarnessWorkspaceChatComponent` theme/template and `WorkspaceService` (turns, branch, active workspace); one writer each, no parallel edits to those files.
- smallest safe decomposition: one implementer, slices S1 -> S2 -> S3 -> S4 -> S5 (each ends in checks), one commit per slice; no need to split across implementers.

## Live scenario
From the worktree, boot the app on free ports with isolated data (own `PERSISTENCE__ROOT`/`HARNESS__HOME`), the real `custom` provider env loaded into the API process only (never the mock, never print the key), model `pdm`; stop processes by PID, restore `environment.ts`, remove the temp env file. Open a workspace pointing at the worktree (title `harness`) on `/workspace/<id>` (right panel closed for the nav rail), 1440x900 dark and light, and 390x844: (1) with a long transcript the chat fills the main region, only the transcript scrolls, composer + footer stay fixed and the page does not scroll; (2) the attach button shows the Tabler plus; (3) below the composer the footer shows folder `harness`, `Local` and branch `task/genui-2f58d598`; register a long-branch temp repo to see the truncated branch and a non-repo workspace to see the branch omitted; (4) send a real-model prompt that uses a tool (e.g. grep for `WorkspaceRegistry`), watch "Working for Ns" then "Completed in Ns" above the divider, open the header and the injected context group (AGENTS.md, runtime-context, time-context, latest-reminder), expand AGENTS.md (monospace scrollable panel), see the tool row and reply; reload the session and see the same duration/rows; check a failed turn in a seeded log (Failed + error + Retry); (5) with 3+ user messages hover/focus a nav mark, see the preview card (title 1 line + reply 3 lines), click to scroll, check active mark and hidden rail at 390 px. Pass predicate: every `walk` check in `checks.md` records the stated values in `**Walked:**`, and the unit proofs pass.

## Baseline gates (planner, at base)
| Gate | Command | Result |
| --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.5 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 335 errors, all TS6059; 0 non-TS6059 (2.8 s) |
| Scoped lint | `npx eslint src/ui/harness/workspaces/harness-workspace-chat src/shared/session src/core/agent src/server/controllers/workspace.controller.ts src/core/workspace --no-warn-ignored` | exit 0 (0.5 s); broader scope adds 3 pre-existing `@angular-eslint/no-output-native` rule-definition errors in `chat-attachment-input.component.ts:70`, `chat-telemetry.component.ts:62`, `chat-tool.component.ts:262` |
| Unit (touched area) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-stats.test.ts tests/unit/core/session/turnTracking.test.ts tests/unit/core/agent/agent.test.ts tests/unit/frontend/harness-ui/b15-standards.test.ts tests/unit/frontend/harness-ui/b16-standards.test.ts --silent` | 6 suites, 50 tests passed (1.6 s) |
| Frontend spec runner | not run | red at base (`BUG-17-12-2026-05`, `TICKET-17-12-2026-11`, `TICKET-20-12-2026-04`) |
Full suite: not run (machine constraint; not needed for the scoped baseline).

## Complexity
- Score: 8
- Justification: 35 checks in 5 slices (above the 15-check band), 7 one-way doors, about 25 production files across shared projections, core agent loop, workspace server/registry, shared chat components and the Angular workspace chat; multiple subsystems with persisted additive payload fields.

## Regression test
required: the existing guards must stay green - `tests/unit/core/session/turnTracking.test.ts` (interrupted/disposed turn/end classification), `tests/unit/core/session/projections.test.ts` and `projection-stats.test.ts` (session projections), `tests/unit/core/agent/agent.test.ts` (turn lifecycle) and `tests/unit/frontend/harness-ui/b15-standards.test.ts`/`b16-standards.test.ts` (default theme slots and component standards) - and new unit tests in `tests/unit/core/session/projection-turns.test.ts` and `tests/unit/core/agent/turn-activity.test.ts` guard the new fold, the durable failed `turn/end`, frame `ts` and `system/message.sections`; `chat-telemetry` keeps its `strip` output byte-for-byte.

## Tokens
- planner: not available
- implementer: not available

Flow folder: `workdocs/ai/specs/features/chat-screen-adjustments/`

PLANNER: DONE
