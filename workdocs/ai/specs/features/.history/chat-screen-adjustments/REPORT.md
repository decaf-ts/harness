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

## Implementer completion

Built the five slices on branch `task/genui-2f58d598`, one commit per slice:
`3574d77` S1 layout, `46c619b` S2 attach icon, `02e31ef` S3 footer + branch endpoint,
`3080ef5` S4 turn activity, `1c36ffc` S5 chat navigation, plus this docs/tests commit.

### What changed and why

- **S1 layout**: the workspace route's page chain is height-constrained in `src/frontend/src/global.scss` (scoped by `[data-testid="workspace-chat"]`: `ion-content --overflow: hidden`, container `min-h-screen`/vertical padding neutralised, page/card height-bound) and the chat root becomes a parent-relative `h-full min-h-0` `@container` flex column; the transcript is the only scroller with the composer and footer `shrink-0`. Removed the `100dvh - 134px` / `198px` subtraction.
- **S2 attach icon**: removed the workspace `glyph` mask override so `ngx-decaf-chat-attachment-input` renders the fallback `ngx-decaf-chat-icon name="plus"` (Tabler `tabler-plus`) at 14 px with the existing aria-label, title and 28 px target.
- **S3 footer + branch endpoint**: `WorkspaceRegistry.branch()` resolves the workspace root through `requireRoot` and reads the branch through the lazily imported `GitService` (`isRepository()`/`currentBranch()`), returning `{ branch: null }` for non-repos/unreadable paths and `undefined` (404) for unknown ids; `GET /workspaces/:id/branch` exposes it. `WorkspaceService` loads/resets the branch for the active workspace; the chat renders the footer row (folder title, translated `Local`, middle-truncated branch with full title/aria), hiding the branch item when absent. New i18n keys `harness.workspace.footer.local|branch`.
- **S4 turn activity**: shared `projectSessionTurns` + `formatTurnDuration` in `src/shared/session/projections.ts` exported from `@decaf-ts/harness/shared`; `AgentLoopService` records interpolated `system/message.sections` (`renderPromptSections`), emits frames carrying `ts` (appended event `ts` / `Date.now()` emit-only; `frames.ts` also stamps emit-only agent frames) and appends/emits a durable failed `turn/end` in the catch; `ngx-decaf-chat-telemetry` gains `variant` (`strip` unchanged DOM), `turn` input, `theme` merge and `retryEvent` with the placement-A timer header, divider, injected-context group, expandable producer bodies and failed error block; `WorkspaceService.turns` folds history and live frames recorded from `HarnessAgentChatTransport`; the workspace renders the turn telemetry after each user message with tool rows staying in the assistant message and the reply below. New i18n keys `turn.injected_context`, `turn.loaded` in en/pt.
- **S5 chat navigation**: new `DcfChatNavigationComponent` (`ngx-decaf-chat-navigation`) + `theme.ts`, `README.md`, barrel export from `@harness/agent` with `items`, `activeId`, `navigate`; the workspace host derives items from `messages()`, adds `data-nav-id` anchors, scrolls the transcript target to the top, tracks the top-area active mark and updates live while streaming. New i18n keys `component.agent.chat_navigation.aria|jump` in en/pt.
- **Docs**: updated READMEs for chat-telemetry, chat-tool, chat-attachment-input, chat-conversation, chat-message; added READMEs for chat-navigation and harness-workspace-chat; updated `workdocs/ai/design/DESIGN.md` and `PARITY.md` (event table additive turn fields plus the new parity row).

### Deviations and difficulties

- The frontend spec runner is red at base as recorded; verification used the browser walks plus the Jest suites under `tests/unit`.
- A dev `npm run build` (`build-scripts --dev`, not `build:prod`, not the library) was needed to run the updated server code from `lib/esm` during the live walks; it rewrote `src/frontend/src/environments/environment.ts`, which was restored afterwards and never committed.
- A DI cycle appeared when the transport injected `WorkspaceService` (WorkspaceService → AgentChatService → transport → WorkspaceService); solved by resolving `WorkspaceService` lazily through `Injector` at frame time.
- `tool/result` events are appended inside `ToolRegistry`; the loop reads the just-appended durable timestamps from history for those frames so `ts` matches.
- Plugin-namespaced prompt sections (`genui:fence`, `genui:reference`) are grouped under `runtime-context` like the harness runtime sections; `plan:*` sections keep their last name segment.
- The dev runtime returned pre-existing 404 console entries after creating a new session (`GET /sessions/:id` before the session list refresh); unrelated to this change.

### Flagged decisions

- DECISION FLAGGED FOR REVIEW: navigation rail visibility threshold set to a 900 px container (`@container (min-width: 900px)`) vs the literal 48 px gutter (864 px container). At 1440x900 with the right panel open the chat container is 880 px (56 px gutter), which would show the rail under the literal threshold; 900 px matches the check C31 expectation and still shows the rail with the right panel closed (1200 px) and hides it at 390 px.
- DECISION FLAGGED FOR REVIEW: route-scoped layout uses an unlayered global.scss block keyed by `[data-testid="workspace-chat"]` and positions the chat root absolutely inside the height-bound `.dcf-page` vs rewriting the library page chain (library is read-only) or adding a route-local page host. Kept the library DOM untouched; the chat root itself is now `h-full min-h-0`.
- DECISION FLAGGED FOR REVIEW: `navigate = output<string>()` on `DcfChatNavigationComponent` follows the door-6 literal name instead of the `*Event` output suffix convention.
- DECISION FLAGGED FOR REVIEW: `SectionProducer` groups every non-`harness:`, non-`plan:` namespaced section as `runtime-context` (plugin runtime rule) instead of using its last name segment.
- DECISION FLAGGED FOR REVIEW: the workspace footer uses `truncateBranchName` (prefix segment + head/tail of the final segment, default max 30 chars) vs a CSS ellipsis; the function lives in `harness-workspace-chat.component.ts`.
- DECISION FLAGGED FOR REVIEW: turn-to-message association is ordinal (Nth user message ↔ Nth projected turn); logs without `turn/start` render no timer.
- DECISION FLAGGED FOR REVIEW: tool/result live frames read appended timestamps via a history lookup after `tools.execute` instead of changing the `ToolResult` contract.
- DECISION FLAGGED FOR REVIEW: `chat-telemetry` turn variant keeps its default theme slots using `--dcf-harness-*` tokens (works on the workspace page; standalone consumers without those variables fall back to inherited/browser defaults for the token-backed colours). No new theme override was added to the workspace chat because the defaults already use the harness tokens.

### Changed files

`src/shared/session/projections.ts`, `src/shared/index.ts`, `src/core/prompt/SystemPromptService.ts`, `src/core/agent/AgentLoopService.ts`, `src/server/events/frames.ts`, `src/server/controllers/workspace.controller.ts`, `src/core/workspace/WorkspaceRegistry.ts`, `src/ui/harness/workspaces/workspace-api.ts`, `src/ui/harness/workspaces/workspace.service.ts`, `src/ui/harness/workspaces/harness-workspace-chat/{theme.ts,harness-workspace-chat.component.ts,harness-workspace-chat.component.html,README.md}`, `src/ui/agent/components/chat-telemetry/{chat-telemetry.component.ts,chat-telemetry.component.html,chat-telemetry.component.scss,theme.ts,README.md}`, `src/ui/agent/components/chat-navigation/{chat-navigation.component.ts,chat-navigation.component.html,chat-navigation.component.scss,theme.ts,README.md}` (new), `src/ui/agent/components/{chat-tool,chat-attachment-input,chat-conversation,chat-message}/README.md`, `src/ui/agent/index.ts`, `src/frontend/src/app/transport/harness-agent-chat.transport.ts`, `src/frontend/src/app/services/harness-api.client.ts`, `src/frontend/src/global.scss`, `src/frontend/src/assets/i18n/{en,pt}.json`, `tests/unit/core/session/projection-turns.test.ts` (new), `tests/unit/core/agent/turn-activity.test.ts` (new), `workdocs/ai/design/DESIGN.md`, `PARITY.md`, `workdocs/ai/specs/features/chat-screen-adjustments/{checks.md,REPORT.md}`.

### Proof outputs

- Server typecheck: `npx tsc -p tsconfig.json --noEmit` -> `TypeScript: No errors found` (exit 0).
- Frontend typecheck: `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0` -> exit 0.
- Scoped lint: `npx eslint src/ui/harness/workspaces/harness-workspace-chat src/shared/session src/core/agent src/server/controllers/workspace.controller.ts src/core/workspace src/ui/agent/components/chat-navigation --no-warn-ignored` -> `ESLint: No issues found` (exit 0).
- Telemetry/tool/attachment-input lint: `ESLint: 3 errors, 0 warnings in 3 files` (`@angular-eslint/no-output-native` at chat-attachment-input.component.ts:70, chat-telemetry.component.ts:62, chat-tool.component.ts:262) - same 3 pre-existing baseline errors, no new errors.
- Run unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/session/projection-turns.test.ts tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-stats.test.ts tests/unit/core/session/turnTracking.test.ts tests/unit/core/agent/agent.test.ts tests/unit/core/agent/turn-activity.test.ts tests/unit/frontend/harness-ui/b15-standards.test.ts tests/unit/frontend/harness-ui/b16-standards.test.ts --verbose` -> `Test Suites: 8 passed, 8 total`, `Tests: 57 passed, 57 total`; new test names green: `formats turn durations as 1s, 3s, 1m 5s and 1h 2m`, `projectSessionTurns maps done, cancelled, failed and unclosed turns to their status and duration`, `projectSessionTurns emits entries in log order with one context row per injected section`, `projectSessionTurns falls back to a System prompt row when sections are absent`, `projectSessionTurns marks a replaced unclosed turn failed and keeps the next turn healthy`, `appends and emits a failed turn/end when the provider throws`, `emits agent frames carrying the appended event timestamp`; existing guard `treats an interrupted or disposed turn/end as interrupted` green.
- C25 proof command -> exit 0.
- C30 proof command -> exit 0.
- C36 proof command -> exit 0.
- C37 proof command -> exit 0 (docs committed).
- C38 proof -> unrun on the gate (`REF_TERMS` unset in the dispatch); manual check: no reference application name or path appears in changed files, READMEs, this report or commit messages.
- C39 proof command -> exit 0 (no screenshots/logs committed; evidence stays untracked).
- C40: 8 suites passed, 8 total (above).

### Documented symbols

`projectSessionTurns`, `formatTurnDuration`, `SessionTurnProjection`, `SessionTurnStatus`, `SessionTurnError`, `TurnPanelEntry` (shared projections); `renderPromptSections` (SystemPromptService); `WorkspaceRegistry.branch`; `WorkspaceController.branch`; `HarnessWorkspaceApi.branch`; `HarnessApiClient.branch`; `WorkspaceService.branch`, `WorkspaceService.turns`, `WorkspaceService.recordLiveFrame`, `WorkspaceLiveFrame`; `ChatTelemetryTurn`, `DcfChatTelemetryComponent` (`theme`, `variant`, `turn`, `retryEvent`, turn methods); `DcfChatNavigationComponent`, `ChatNavigationItem`; `truncateBranchName`; `HarnessWorkspaceChatComponent` navigation/telemetry helpers.

### Visual verification

BEFORE: `evidence/before-wide-{light,dark}.png`, `evidence/before-390-{light,dark}.png` (empty workspace chat at 1300x920 / 390x844, light and dark; dark confirmed `.dcf-palette-dark`). AFTER: `evidence/after-wide-{light,dark}.png`, `evidence/after-turn-panel-{light,dark}.png`, `evidence/after-390-{light,dark}.png`, `evidence/after-footer-branch-{light,dark}.png`; dark screenshots verified dark. Walked states: fixed composer/footer with transcript-only scroll at wide and 390, Tabler plus attach, footer folder/Local/branch with long-branch truncation and hidden branch on non-repo, real-model turn timer/injected-context panel/AGENTS body/tool row/reply, failed/cancelled/old-log turns, navigation rail marks/preview card/scroll/active tracking and hidden states, light and dark palettes.

### Quality checklist

- Decoration: verified - no added decorative chrome; footer/panel/rail use existing harness tokens and Tabler icons; trailing labels/edges follow the owner's screenshot measures.
- States and feedback: verified - loading/live (Working for Ns), completed, stopped, failed + Retry, empty session greeting, non-git branch omitted without error; live rail count/preview updates while streaming.
- Accessibility: verified - translated aria-labels, aria-expanded/aria-controls on timer/rows, aria-current on active mark, visible 2 px focus outlines, keyboard Enter/Space, sr-only status announcements without per-second chatter, reduced-motion honoured, contrast measured 6.3:1/8.16:1 muted and 17.9:1/18.5:1 foreground in light/dark; targets 28 px timer/retry and rail marks follow the specified 20x2/10 px pitch geometry (not checked: full screen-reader pass, right-to-left layouts).
- Not checked: compatibility in browsers without CSS container queries / `:has()` (Chromium walk only).

## Tokens
- implementer (live run): not available

STATUS: DONE

## Review

Reviewer run at HEAD `c6e874d` (base `567d4abe0359f13a9ebe1445a0f2d563633e67dd`), branch `task/genui-2f58d598`, worktree `/home/demerson/development/pdm/harness/.claude/worktrees/genui`. Reviewed `REPORT.md`, `plan.md`, all 40 checks, `evidence/SURVEY.md` and `PROPOSALS.md`, the full `git diff 567d4ab..HEAD` and the working tree (only generated `src/frontend/src/environments/environment.ts` and untracked evidence; no code outside the task diff). Read the listed skills (`decaf-angular-consumer`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-pages`, `frontend-design`, `angular`, `accessibility-audit`, `spec-lean/references/build.md`, `skt-code-documenter`).

### Gates at head

- `npx tsc -p tsconfig.json --noEmit` -> `No errors found` (exit 0).
- `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0` -> exit 0.
- `npx eslint src/ui/harness/workspaces/harness-workspace-chat src/shared/session src/core/agent src/server/controllers/workspace.controller.ts src/core/workspace --no-warn-ignored` -> `ESLint: No issues found` (exit 0).
- `npx eslint src/ui/agent/components/chat-navigation --no-warn-ignored` -> exit 0; `chat-telemetry`/`chat-tool`/`chat-attachment-input` -> the 3 pre-existing `@angular-eslint/no-output-native` errors, no new errors.
- Run unit line -> `Test Suites: 8 passed, 8 total`, `Tests: 57 passed, 57 total` (exit 0), including `turnTracking` interrupted/disposed classification, projections, projection-stats, agent, b15/b16 standards, new projection-turns and turn-activity suites.
- Lone proofs: C25 exit 0, C30 exit 0, C36 exit 0, C37 exit 0, C39 exit 0; C38 unrun (orchestrator did not set `REF_TERMS`; manual scan found no reference application name or path in the diff).
- Commits `DECAF-895 ...` on branch, no AI attribution; `git diff --check` clean.

### Live head run

Booted the worktree head on free ports (API 3590, web 4211) with isolated `PERSISTENCE__ROOT`/`HARNESS__HOME` under the job tmp, the real `custom` provider loaded only into the API process (model `pdm`, key never printed), three registered workspaces (`harness` = worktree, `tmp-repo` on `spec/harness-ui-tokens-and-elements`, `tmp-nogit`), and seeded durable logs (`seed-long`, `seed-one`, `seed-nav`, `seed-old`, `seed-cancel`, `seed-failed`, `seed-failed-nomsg`, `seed-replaced`). Processes stopped by PID; `.env.reviewer` and the `src/frontend/node_modules` symlink removed; `environment.ts` restored to its starting content. Evidence saved untracked under `evidence/`: `review-head-wide-{dark,light}.png`, `review-head-390-{dark,light}.png`, `review-head-footer-branch-dark.png`, `review-head-turn-panel-{dark,light}.png`, `review-head-nav-preview-dark.png`, `review-head-measurements.json`.

Checks verified at head: C1-C9, C10-C16, C18-C21, C23-C37, C39-C40 values match the implementer `**Walked:**` lines (layout fill/scroll invariance, Tabler plus + 28 px target + staged pill, footer order/gaps/truncation/non-repo hidden/switch update, branch endpoint 200/200/200/404, seed-cancel `Stopped`, seed-failed `Provider unavailable` + Retry, seed-failed-nomsg `The turn ended without a result.`, seed-old `System prompt`, seed-replaced `Failed` then healthy, real timing `Working for 1s..3s` -> `Completed in 3s` with live region `[Working, Completed]`, AGENTS.md body/141 px/monospace/tabindex, tool row expansion and order, keyboard/focus/reduced motion, light/dark contrast 6.3:1/8.17:1 muted and 17.9:1/18.5:1 foreground, 390 px nowrap/no horizontal scroll, rail geometry/hidden states/preview geometry/scroll tracking/keyboard/live mark update). C22 is refused below (F1) and C14/C17 placement is refused below (F2). C38 remains unrun on the gate (`REF_TERMS` unset).

### Refusing findings

**F1 - Live and reopened turn panels do not show the same injected-context rows (C22, C18).**
- Repro at head: opened `seed-one` (`?sessionId=seed-one`) at 1440x900 dark with the real provider, sent `"Use the grep tool once to search for the string 'WorkspaceRegistry' under src/core/workspace, then reply with a single short sentence saying what you found. Do not edit any files."`; after `Completed in 3s`, opened the header panel: group count `10`, rows `runtime-context x6, AGENTS.md, runtime-context x2, time-context`. Reloaded the same URL and opened the same turn panel: `11` rows, the extra row `Injected context · latest-reminder` at the end.
- Durable log for `seed-one` shows `context/latest-reminder` at seq 7. Required output (C22/C18): the panel shows the same injected-context rows live and reopened, including `latest-reminder` when the turn records one.
- Cause: `HARNESS_AGENT_EVENT_CHANNELS` (`src/server/events/frames.ts:18-33`) omits `context/latest-reminder` and `skills/catalog-update`; those events are only appended (`src/core/context/latest-reminder.ts:451`, `src/core/skills/SkillCatalogPublisher.ts:252`) and `WorkspaceService.recordLiveFrame` skips `kind === 'session'`/`session/event` (`src/ui/harness/workspaces/workspace.service.ts:542-545`), so live turns never receive those durable-only rows (same gap for `skill-catalog`).

**F2 - Timer panels attach to the wrong user message when a log has messages without `turn/start` (C14 placement A, C17).**
- Repro at head: `seed-one` started with one seeded user/assistant pair without `turn/start` (`one-u1` / `one-a1`), then three real turns were sent (grep turn, `"Reply with exactly: delta echo foxtrot"`, alpha-beta sentence). Transcript DOM order at head: seeded user `"Only one user message in this session."` -> telemetry `Completed in 3s` -> seeded assistant `"Only one reply in this session."` -> grep user prompt -> telemetry `Completed in 1s` -> grep answer -> delta user -> telemetry `Completed in 1s` -> delta reply -> alpha user -> alpha reply with **no telemetry**.
- Required output (C14/C17): each turn's timer renders between that turn's user message and assistant reply; messages of a turn without `turn/start` render as today with no timer. Observed: the first timer is inserted between the old seeded user/assistant pair, subsequent timers shift one user message up, and the newest turn has none.
- Cause: `HarnessWorkspaceChatComponent.turnByMessage` (`src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts:200-216`) maps the Nth user message to `turns[ordinal]` rather than matching the turn's user input, so any non-turn user message shifts the association.

### Notes

- C38 unrun on the gate (`REF_TERMS` unset); manual check only.
- Flagged decisions reviewed: 900 px container threshold accepted against C31's proof/walk (rail hidden at 880 px container; AC30's 48 px gutter wording differs but C31 expects hidden); route-scoped `global.scss` override matches Decision P2 (library read-only); `navigate = output<string>()` follows door 6 literally; `SectionProducer` plugin grouping matches the documented assumption; `truncateBranchName` matches the `spec/harness-ui...and-elements` shape; `tool/result` timestamps from history are transient and green in unit/live checks; default theme slots keep `--dcf-harness-*` tokens.
- Style note: `turnRoot` adds an unused `dcf-chat-telemetry-turn` hook class (`src/ui/agent/components/chat-telemetry/theme.ts:86`); OOCSS prefers no new hook class on an edited component.
- Doc note: touched existing READMEs (`chat-telemetry`, `chat-tool`, `chat-conversation`, `chat-attachment-input`) still carry the pre-existing `@decaf-ts/for-angular/agent` import line (not introduced by this diff; new `chat-navigation/README.md` correctly says `@harness/agent`). Required READMEs, `DESIGN.md` and `PARITY.md` otherwise describe the new API/behaviour/theme.
- No DOC FIXED items.

### Tokens

- reviewer: not available

### Verdict

CHANGES REQUESTED - F1 (live/reopened injected-context row mismatch, C22/C18) and F2 (ordinal timer placement with pre-existing non-turn messages, C14/C17) require a fix round; all other checks and gates are green at head.

VERDICT: CHANGES REQUESTED

## Fix round 1

- **F1 (live/reopened injected-context rows)**: root fix in `src/ui/harness/workspaces/workspace-turn-state.ts` + `workspace.service.ts`: the workspace turn sink now folds the durable `session/event` SSE frames (the same `SessionEvent` payloads a reopened history read returns) deduplicated by `seq`, instead of synthesizing events from non-durable agent channels. Durable-only rows (`context/latest-reminder`, `skills/catalog-update`, and any other appended event) therefore reach the live turn panel, and live rows match the reopened panel by construction; `loadTranscript` merges history through the same dedupe so a live frame racing a history read is not lost or duplicated. Guarding test: `folds durable live session frames so injected-context rows match a reopened log` in `tests/unit/core/agent/turn-activity.test.ts`.
- **F2 (timer placement with non-turn messages)**: root fix: `sessionTranscript` keeps the durable user message id (`payload.id`) on reopened user rows so it matches `turn/start.inputId`; `turnTelemetryByMessage` (`workspace-turn-state.ts`) attaches each turn to its own user message by `inputId`, falling back to normalized input text plus nearest timestamp for live messages whose client id differs from the durable id, and never uses user-message ordinal; `HarnessWorkspaceChatComponent.turnByMessage` delegates to it. Messages without `turn/start` (or without a matching input) render with no timer. Guarding test: `attaches each turn timer to its own user message by inputId after non-turn messages` in `tests/unit/core/agent/turn-activity.test.ts`.
- **Affected checks rerun (all green)**: server `npx tsc -p tsconfig.json --noEmit` exit 0; frontend typecheck gate exit 0; scoped eslint (workspace chat, shared session, core agent, workspace controller, core workspace, chat-navigation) -> `ESLint: No issues found`; Run unit command -> `Test Suites: 8 passed, 8 total`, `Tests: 59 passed, 59 total` (the 57 previous plus the 2 new guarding tests).
- **Live check with the real model** (worktree head + fixes, ports 3584 API / 4211 web, isolated data under job tmp, real `custom` provider model `pdm`, processes stopped by PID, temp env and `src/frontend/node_modules` symlink removed, `environment.ts` restored; no image or data dir committed): launched `seed-one` (one seeded user/assistant pair without `turn/start`), then sent twice: first `"Use the grep tool once ..."` on `seed-one`, sampled the completed turn `Completed in 2s`, opened the panel live -> 11 rows (`runtime-context x6, AGENTS.md, runtime-context x2, time-context, latest-reminder`), reloaded the same URL -> identical 11 rows and `Completed in 2s`; then sent `"Reply with exactly: delta echo foxtrot. Use no tools."` -> `Completed in 1s` and `"Reply with the single word alpha. Use no tools."` -> `Completed in 1s`; transcript DOM order verified: seeded user -> seeded assistant (no timer), grep user -> `Completed in 2s` timer -> grep tool row -> reply, delta user -> `Completed in 1s` timer -> reply, alpha user -> `Completed in 1s` timer -> reply (3 timers on the 3 real turns; seeded pair untouched).
- Updated `src/ui/harness/workspaces/harness-workspace-chat/README.md` for the durable-frame sink and identity-based turn attachment.

FIX1: DONE

## Fix round 1 review

Re-review of the incremental diff `c6e874d..HEAD` (commit `08d33b5`), focused on F1 and F2. Read the new `workspace-turn-state.ts` helpers, the `sessionTranscript` user-id change, the `WorkspaceService.recordLiveFrame`/`loadTranscript` merge and the two new guarding tests. Gates at the new head: server `npx tsc -p tsconfig.json --noEmit` exit 0; frontend typecheck gate exit 0; scoped eslint gate -> `ESLint: No issues found` (the touched workspace files are lint-clean; the new test file has one pre-existing `@typescript-eslint/no-unused-vars` for `prompts` at `tests/unit/core/agent/turn-activity.test.ts:23` that predates this round and is outside the lint gate); Run unit line -> `Test Suites: 8 passed, 8 total`, `Tests: 59 passed, 59 total`, including the two new guarding tests. Commit convention `DECAF-895 ...` and no screenshots/data committed; only evidence untracked.

Live verification at the new head: booted the worktree (API 3591, web 4211) on isolated data with the real `custom` provider model `pdm`, workspace `harness`, and `seed-one` seeded with one user/assistant pair without `turn/start`; processes stopped by PID, temp env and `src/frontend/node_modules` symlink removed, `environment.ts` restored. Evidence: untracked `evidence/review-fix1-measurements.json`.

- **F1 - fixed.** Sent the grepping prompt on `seed-one`: live panel after `Completed in 3s` shows 11 injected rows in order (`runtime-context x6, AGENTS.md, runtime-context x2, time-context, latest-reminder`). Reloaded the same URL: identical `Completed in 3s` and the same 11 rows, including `latest-reminder`. Live and reopened panels now match (the durable `session/event` frames are folded and deduplicated by `seq`; non-durable agent frames are ignored).
- **F2 - fixed.** Live transcript order after the grepping turn: seeded user -> seeded assistant (no telemetry between them) -> grep user -> telemetry -> grep reply. Reopened order: seeded user `one-u1` -> seeded assistant -> grep user `user-...` -> telemetry -> grep reply. A second real turn (`Reply with exactly: delta echo foxtrot. Use no tools.`) rendered its `Completed in 1s` telemetry between the delta user message and the delta reply; the seeded pair stayed timer-free and the rail showed 3 marks. `sessionTranscript` preserves durable user payload ids for `inputId` matching, with content/timestamp fallback for live client ids; ordinal mapping is gone.
- No other defect found in the incremental diff; README updated for the durable-frame sink and identity-based turn attachment.

DOC FIXED: none.

Tokens: reviewer - not available.

VERDICT1: APPROVED
