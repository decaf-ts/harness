# REPORT P2B — second round on the eight Workspace sessions (Y1–Y6)

Branch `refactoring`, main checkout. Workdocs (this report and the three BUG files) were not committed. No server on 3480, 4210, 6006 or 6007 was stopped, started or restarted. `.storybook/main.ts` was NOT changed; no server restart is needed. No browser run, no install, no push; no component, plugin or application code changed.

## Commit

- `e79861fc` DECAF-895 fix(storybook): open the plan on its bars and age the open turn

Files changed: `src/ui/stories/pages/session-fixture.ts`, `src/ui/stories/pages/sessions/project-plan.ts`, `src/ui/stories/pages/sessions/waiting-for-permission.ts`, `src/ui/stories/pages/mock-app.spec.ts`.

## Y1 — Mermaid engine

No change; fallback kept.

The repository has no copy of the mermaid engine and no installed npm package:

- `node_modules/mermaid` does not exist; `grep -c '"node_modules/mermaid"' package-lock.json` is `0`; no `package.json` lists `mermaid`.
- `plugins/gen-ui/dist/assets` does not exist (the plugin has no built `mermaid.js`; `plugins/gen-ui/scripts/build-assets.mjs` copies it from the installed `mermaid` package at build time and skips it when absent).
- The only `mermaid*.js` in the tree is `dist/storybook/assets/mermaid-renderer.token-*.js` (the app's own renderer token bundle, not the engine). The only `mermaid.min.js` on the machine is inside the IDE (`/opt/.../resources/app/node_modules/mermaid`), outside the repository.

So no `staticDirs` entry was added and `provideGenui` was not pointed anywhere; the Mermaid block keeps its failure fallback ("Diagram could not be rendered"). When the owner allows an install, `npm install mermaid` and `node plugins/gen-ui/scripts/build-assets.mjs` produces `plugins/gen-ui/dist/assets/mermaid.js`; adding `{ from: '../plugins/gen-ui/dist/assets', to: '/genui/assets' }` to `staticDirs` and pointing `provideGenui` `assetBaseUrl` at `/genui/assets` (instead of the API base) would let the `<script>` load without a CDN.

## Y2 — "Waiting for permission" timer

Added an option to the fixture, fixed sessions unchanged:

- `MockSession.relativeToNow?: boolean` (`src/ui/stories/pages/session-fixture.ts`): when true, `sessionEvents` uses `Date.now() - OPEN_TURN_START_OFFSET_MS` (`OPEN_TURN_START_OFFSET_MS = 2 * 60 * 1000`) as the first event timestamp instead of `Date.parse(session.at)`; otherwise every session stays fixed at its `at` date.
- `waitingForPermission` sets `relativeToNow: true` (`sessions/waiting-for-permission.ts`). Its open turn starts about two minutes before the mock server loads the sessions, so the telemetry timer opens at ~"Working for 120s" instead of 274004s.
- Proof: `mock-app.spec.ts` now reads `[data-testid="turn-label"]` on session open and asserts `Working for (\d+)s` with seconds between 100 and 300.

## Y3 — Tool row stays Running / nothing appears until reopen

Real client behaviour checked; it truly learns nothing on a reopened running session, so the story is left as is and a bug is filed: `workdocs/ai/artifacts/BUG-24-12-2026-10-opened-running-session-never-follows-the-turn.md`.

Findings:

- A reopened session does **not** subscribe to `/events/stream?sessionId=`, and does not poll the transcript. `WorkspaceService.openSessionInternal` (`workspace.service.ts:1304-1328`) calls `loadTranscript` once (`1613-1632`, assigning `sdk.messages` once at `1623-1625`). `startEventStream` is called only by `followGenuiAction` (`777-808`) and by `HarnessAgentChatTransport.send` (`harness-agent-chat.transport.ts:87-96`, a turn sent from this page). `restoreSessionHistory` (`harness-session-transcript.ts:289-311`) exists but has no caller.
- Only pending approvals/questions are polled (`refreshPendingApprovals` `555-602`, `scheduleApprovalRefresh` `680-693`); `answerApproval` (`712-745`) and `answerQuestion` (`756-766`) update the pending lists, never the transcript.
- The server already has the cold-read-then-live stream (`SseBridgeService.sessionStream`, `src/backend/server/events/sse.ts:159-241`), but the client never opens it for an opened session.

What the mock sends (verified in `workspace-mock-server.ts`): on `POST /terminal/interactions/:id/answer|cancel` it appends `terminal/decision` or `terminal/answer` (`{ interaction }`), then the matching `tool/result` (`{ call, result, message }`), and when the turn has no pending interaction left the closing `step/end`, `step/start`, `assistant/message`, `step/end`, `turn/end` — the same order and durable payloads as `AgentLoopService`/`ToolRegistry` write. `MockServer.appendEvent` broadcasts each as a `session/event` frame followed by the channel frame (`event: <channel>\ndata: <payload>`), matching the SSE bridge's `toMessageEvent` (`type: channel`, `data: payload`). No mock event is missing or doubled; the frames simply have no listener on a reopened session. (The base mock stream also does not replay durable history on a cold open the way `sessionStream` does; that is in the same bug's fix path and `mock-server.ts` was not edited per the page rules.)

The existing `mock-app.spec.ts` "Waiting for permission" test still reopens the session to prove the continuation, matching the filed bug.

## Y4 — Gantt opens on an empty part

Changed the "Project plan" data to a shorter plan on the day scale (`sessions/project-plan.ts`):

- Axis `2027-01-05` → `2027-01-15` (11 days → `ganttScale` returns `day`, `gantt-rows.ts:96-102`), `now: 2027-01-08` ("Today: 2027-01-08").
- Three groups with eight bars/milestones inside that week: Requirements workshop Jan 5–6, Architecture review Jan 7, Design freeze Jan 8 (milestone), Invoicing service Jan 5–11, Tax engine Jan 7–12, Customer portal Jan 8–14, Beta cut Jan 14 (milestone), Pilot with twelve accounts Jan 13–14, General availability Jan 15 (milestone). The owner text and table turn use the same dates.
- The vendor day view draws 35 px per day (`@worktile/gantt` `defaultViewOptions$5.unitWidth = 35`), so the 11-day span is ~385 px wide; several bars start in the first columns instead of one bar at the far right of a half-year month scale.
- Test updated: `mock-app.spec.ts` asserts `Today: 2027-01-08`; guard pass re-proven by `story-sessions.test.ts`.

First column before the first task comes from the component, not the data: `DcfHarnessGenUiGanttComponent.charts` (`plugins/gen-ui/src/ui/components/gantt/gantt.component.ts:76-89`) passes `start: clock ? ... : null` for day/week/month scales; the library `DcfGanttComponent.timelineStart` (`for-angular/src/gantt/components/gantt/gantt.component.ts:603-609`) falls back to `mapping().timelineStart`; `buildGanttMapping` (`gantt-mapping.ts:391-392`) sets `timelineStart = startOfDay(minStart) - 1 day` and `timelineEnd = startOfDay(maxEnd) + 1 day`; the vendor day view snaps to `startOfWeek()` (`@worktile/gantt` `GanttViewDay.rangeStartOf`). With the first task on Tuesday Jan 5, `minStart - 1 day` is Monday Jan 4, which is the week start, so the first column is Monday Jan 4 — one day before the first task — and it comes from the component's one-day padding. (No visual check here; browser walk is the owner's.)

## Y5 — Failed turn announced twice

The mock sends **one** failed turn, not too many; the real screen draws both announcements for that one event, so a bug is filed: `workdocs/ai/artifacts/BUG-24-12-2026-11-a-failed-turn-is-announced-twice.md`.

Comparison with the real server: `AgentLoopService.ts:1159-1179` writes one `turn/end` with `status: "failed"`, `finishReason: "error"` and `error: { name, message }` (plus the preceding `turn/start`, `step/start`, `user/message`). The fixture writes exactly that (no extra event). Both surfaces consume the same event:

- `sessionTranscript` (`harness-session-transcript.ts:108-119`) turns `turn/end` failed into a `data-error` message → `chat.component.html:28-46` block "The agent ran into a problem" with `workspace-error-retry`.
- `projectSessionTurns` (`src/shared/session/projections.ts:1316-1335`) sets `turn.status = "failed"` → `turnTelemetryByMessage` (`workspace-turn-state.ts:110-170`) → `chat.component.html:140-146` → `telemetry.component.html:22-48` card "The turn failed" with `turn-retry`.

No fixture change; the double is the real screen's behaviour.

## Y6 — SVG block overflows its card

Cause is the component, not the drawing; bug filed: `workdocs/ai/artifacts/BUG-24-12-2026-12-inline-svg-overflows-its-card-when-height-is-capped.md`. The "Dispatch windows" drawing and its `height: 220` are unchanged.

Cause: `DcfHarnessGenUiSvgComponent.figureStyle` (`plugins/gen-ui/src/ui/components/svg/svg.component.ts:70-74`) sets the figure `max-height: 220px` and `--svg-max-height: 220px`; `svg.component.html:1-10` puts the `figcaption` title inside that figure above the frame, and `svg.component.scss:9-16` caps the injected `svg` at `var(--svg-max-height)` (the full 220px). The caption's height is not subtracted and the figure does not clip, so `svg` 220px + caption exceeds the figure's `max-height: 220px` and hangs past the card bottom.

## Bugs filed

- `workdocs/ai/artifacts/BUG-24-12-2026-10-opened-running-session-never-follows-the-turn.md` (Y3)
- `workdocs/ai/artifacts/BUG-24-12-2026-11-a-failed-turn-is-announced-twice.md` (Y5)
- `workdocs/ai/artifacts/BUG-24-12-2026-12-inline-svg-overflows-its-card-when-height-is-capped.md` (Y6)

## What has no proof

- Y4's visual result (several Gantt bars visible at first sight in the browser): reasoned from the vendor day width and the component's 35 px/day + one-day padding, and the data passes the guard; no browser run here. The first column is Monday Jan 4 from the component.
- Y1's engine fallback: no engine in the repository, so Mermaid still shows its failure notice until an engine is installed and served.
- Y3/Y5/Y6 fixes are not applied (component/application changes forbidden); they are bug reports only.

## Gates

- `npm run storybook:types` — PASS.
- `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/plugins/gen-ui/story-sessions.test.ts` — PASS (4 tests).
- `npm run test:frontend -- ../../ui/stories/pages/mock-app.spec.ts` — PASS (13 tests), 0 `[mock]` warnings.
- `npm run test:frontend -- src/stories.spec.ts` — PASS (448 passed, 3 skipped).
- `npx vitest run tests/unit/structure` — PASS (29 files, 307 tests).
- `npx eslint src/ui/stories/pages/session-fixture.ts src/ui/stories/pages/sessions/project-plan.ts src/ui/stories/pages/sessions/waiting-for-permission.ts src/ui/stories/pages/mock-app.spec.ts` — PASS (`ESLint: No issues found`).
- `npx tsc -p tsconfig.json --noEmit` — PASS.
- `cd src/frontend && npx ng run harness-client:build-storybook` — PASS, output `dist/storybook`.
- `graphify update .` — run before the commit; `graphify-out/` is gitignored, nothing staged.

## Documented symbols touched

- `session-fixture.ts`: `MockSession.relativeToNow`, `sessionEvents` (comment updated), `OPEN_TURN_START_OFFSET_MS`.
- `sessions/project-plan.ts`: `projectPlan` data (doc unchanged; dates updated).
- `sessions/waiting-for-permission.ts`: `waitingForPermission` (fixture option added).
- `mock-app.spec.ts`: assertions for `Today: 2027-01-08` and the open-turn timer.

## Tokens

- Implementer: not available (harness exposes none in this run; never estimated).

STATUS: DONE
