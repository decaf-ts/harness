# REPORT: gen-ui in the workspace chat

**Base commit:** f14c39f9413e5e999931e8f4ae273318a9836043

Sources: workdocs/ai/artifacts/BUG-21-12-2026-02-chat-renders-gen-ui-from-the-stale-libra.md, workdocs/ai/artifacts/BUG-21-12-2026-01-gen-ui-action-loop-posts-to-the-web-orig.md. Route: bug. Worktree .claude/worktrees/genui, branch task/genui-2f58d598.

## Playbook
bug-fix. small-fix does not fit: 9 files, and the reproduction found two causes beyond the bug files.

## Reproduction
evidence/REPRO.md: reproduced 2/2 in the browser with the real model `pdm` (custom provider), isolated data and free ports.

## Hypotheses
- H1 (BUG-02): the chat renders the stale library gen-ui. KEPT. Block root class is genui-block, 0 elements have a dcf-genui class. chat-message.component.ts:25-32 imports @decaf-ts/for-angular/gen-ui; src/ui theme root is dcf-genui-block (genui-block/theme.ts:45).
- H2 (BUG-01): relative actionUrl resolves against the web origin. KEPT. POST on the web origin /genui/actions => 404 while the API serves it. app.config.ts provides no GENUI_CONFIG (default genui.config.ts:35). assetBaseUrl has the same mechanism (genui-asset-loader.service.ts:87), seen in code only.
- H3: the action carries an empty sessionId. KEPT. API answers 400 "A genui action requires a sessionId" (plugins/gen-ui/src/backend/services/GenuiActionService.ts:168). Neither host binds [sessionId] (harness-workspace-chat.component.html:47, agent-chat.component.html:103).
- H4: one shared status signal. KEPT. One click gives a "failed" box on 2 blocks. GenuiActionService is providedIn root with one provenance signal; both blocks carry the same ids.
- H5: gen-ui plugin or route missing. DROPPED.
- H6: bearer token missing. DROPPED.

## Decision
Proposals in evidence/PROPOSALS.md.
- C1: import from @harness/gen-ui in chat-message.component.ts. Change doc texts at src/ui/agent/public-api.ts:2 and chat-reference-text/reference-tokens.ts:78 to @harness/agent.
- C2: provideGenui({actionUrl, assetBaseUrl}) in src/frontend/src/app/app.config.ts, both from resolveHarnessApiBase() (analog app.config.ts:47).
- C3: bind [sessionId] on ngx-decaf-chat-message. Workspace chat needs a read-only accessor over its private chat (harness-workspace-chat.component.ts:130). Agent chat uses service.sessionId (agent-chat.component.ts:168).
- C4: providers: [GenuiActionService] on GenuiBlockComponent (analog agent-chat.component.ts:118). Update its JSDoc.
- Not done here: per-segment fence ids (filed as BUG-21-12-2026-07).
- DECISION FLAGGED FOR REVIEW: one service instance per block vs per-segment ids with id-filtered status; per block chosen (changes no stored keys).
- DECISION FLAGGED FOR REVIEW: one task folder named after BUG-02 instead of one per bug; BUG-02 is fixed first.
- DECISION FLAGGED FOR REVIEW: regression test not needed at score 5.

## Files to change
- src/ui/agent/components/chat-message/chat-message.component.ts
- src/ui/agent/public-api.ts
- src/ui/agent/components/chat-reference-text/reference-tokens.ts
- src/frontend/src/app/app.config.ts
- src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts
- src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html
- src/ui/agent/components/agent-chat/agent-chat.component.html
- src/ui/gen-ui/components/genui-block/genui-block.component.ts
- PARITY.md

## Commits
Exactly two, per IMPLEMENTER-PROMPT.md:
1. DECAF-895 fix(ui): render chat gen-ui from @harness/gen-ui
2. DECAF-895 fix(ui): send gen-ui actions to the API with the chat session and scope their status per block (includes the flow folder and the BUG-21-12-2026-07 file)

## Baseline gates (base f14c39f)
- cd src/frontend && npx tsc -p tsconfig.app.json --noEmit: exit 2, 265 errors, all TS6059 (pre-existing), 0 others. Pass at head: 0 errors other than TS6059.
- cd src/frontend && npx ng build --configuration development --output-path <scratch>: exit 0.
- npx eslint <files>: crashes at base (BUG-20-12-2026-02).
- src/ui specs do not run at base (TICKET-20-12-2026-04).

## Complexity
Score: 5/10. 8 code files plus PARITY.md, frontend only, no one-way door; shared across both chat hosts and every gen-ui block, and only a live real-model run proves the chain.

## Regression test
not needed: no cheap local test path (src/ui and app specs do not run at base). The check is the live REPRO run plus frontend typecheck and build.

## Out of scope (filed)
- workdocs/ai/artifacts/BUG-21-12-2026-07-gen-ui-blocks-of-one-fence-part-share-on.md

## Tokens
- planner: not available
- implementer: not available

## Implementer report

### Reference Map
- Target: `src/ui/agent/components/chat-message/chat-message.component.ts:25-32` (stale `@decaf-ts/for-angular/gen-ui` import); session-id binding missing at `harness-workspace-chat.component.html:47` and `agent-chat.component.html:103`; missing gen-ui config at `src/frontend/src/app/app.config.ts:47`; root-scoped action service at `genui-block.component.ts:46-56`.
- Analog: `src/frontend/src/app/app.config.ts:47` (`HARNESS_UI_API_BASE` from `resolveHarnessApiBase()`); `src/ui/agent/components/agent-chat/agent-chat.component.ts:118` (`providers: [AgentChatService]`) and `:275` (`sessionId` host to chat); `src/ui/harness/workspaces/workspace.service.ts:417,463` (`chat.configure({ sessionId })`).
- Kit primitives: `GenuiBlockComponent`, `GenuiFenceComponent` from `@harness/gen-ui` (`src/ui/gen-ui/index.ts`); `provideGenui` from `src/ui/gen-ui/genui.config.ts:63`; bearer injection in `src/frontend/src/app/services/harness-api-base.interceptor.ts:31-41`.
- Inherited styles/tokens: none changed; `dcf-genui-block` root and Tailwind theme from `src/ui/gen-ui/components/genui-block/theme.ts:45`, node theme from `genui-node/theme.ts`.
- Repo rules/skills applied: `AGENTS.md` (`src/ui` is the only gen-ui copy; `@harness/*` aliases), `workdocs/ai/skills/{decaf-angular-consumer,decaf-angular-component,decaf-angular-styling,harness-plugin}`, global `angular`, `playwright-cli`, `accessibility-audit`; `memory_query` gotchas/_rules had no project hit.
- Gaps: none in the kit; `modelsOf` hides the `custom` provider when its model ids collide with `deepseek` (see findings).

### What changed
- C1: `chat-message.component.ts` imports the GenUI renderer from `@harness/gen-ui`; the two doc texts now say `@harness/agent` (`src/ui/agent/public-api.ts:2`, `reference-tokens.ts:78`).
- C2: `app.config.ts` spreads `provideGenui({ actionUrl: `${resolveHarnessApiBase()}/genui/actions`, assetBaseUrl: `${resolveHarnessApiBase()}/genui/assets` })` next to `HARNESS_UI_API_BASE`; the relay now posts to the API origin (the interceptor already attaches the bearer token for URLs under the API base).
- C3: `harness-workspace-chat.component.ts` exposes a read-only `protected get sessionId()` over the private `chat`; both chat hosts bind `[sessionId]` on `ngx-decaf-chat-message` (`sessionId` getter / `service.sessionId`).
- C4: `GenuiBlockComponent` declares `providers: [GenuiActionService]` so each block owns its relay/provenance; class JSDoc updated to state per-block status.
- `PARITY.md`: updated the client gen-ui wiring (renderer path `@harness/gen-ui`, app-provided action/asset URLs, session id, per-block action service) and the stale `for-angular/gen-ui` mentions.
- Compile fixes outside the file list (see flagged decisions): `social-text.ts` callback param typed; `genui-node.component.ts` loose `GenuiNodeView` mapped type for `n()` and `isNodeItem(item: unknown)`.

### Gates
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` — exit 2, 321 errors all `TS6059`, 0 other errors (pass criterion met). ~2.8 s.
- `cd src/frontend && npx ng build --configuration development --output-path /home/demerson/.claude/jobs/a1eaa4be/tmp/ng-build` — exit 0, bundle complete, 10.1 s.
- `npx eslint <changed files>` — exit 2: `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'angular-eslint' imported from src/frontend/eslint.config.mjs` (same base crash, BUG-20-12-2026-02); recorded, not a blocker.
- Full suite: not run (local frontend change).

### REPRO before / after
Before (base f14c39f, from `evidence/REPRO.md`):

```
{"btnClass":"genui-button","w":68,"h":35,"bg":"rgb(37, 99, 235)","border":"0px none","radius":"8px","blockRootClass":"genui-block","dswCount":0,"dcfGenuiCount":0}
170. [POST] http://127.0.0.1:4281/genui/actions => [404] Not Found
request body: {"sessionId":"","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:5:inline","blockId":"text:5"}
response body: <!DOCTYPE html> ... <title>Error</title> (Angular dev server, web origin)
status box: "Action:pick-a Action could not be sent ..."
```

```
{"blocks":2,"buttons":["Pick A","Pick B"],"rootClasses":["genui-block","genui-block"]}
after clicking only "Pick A": {"provenanceBoxes":["failed","failed"],"blocks":2}
184. [POST] http://127.0.0.1:4281/genui/actions => [404] Not Found
request body: {"sessionId":"","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:6:inline","blockId":"text:6"}
block identities: [["text:6","text:6:inline"],["text:6","text:6:inline"]]
```

After (evidence/after-run1.txt, after-run2.txt, after-palette.txt, after-model-turns.txt):

```
{"blocks":1,"roots":["bg-white border border-gray-200 dark:bg-white/[0.03] dark:border-gray-700 dark:text-white dcf-genui-block flex flex-col gap-3 p-[0.85rem] rounded-lg text-gray-900"],"dcfGenuiCount":6,"libBlockCount":0,"libButtonCount":0,"btnStyle":{"bg":"rgb(37, 99, 235)","border":"0px solid rgb(255, 255, 255)","radius":"8px","w":68,"h":35}}
190. [POST] http://127.0.0.1:3681/genui/actions => [201] Created
request body: {"sessionId":"agent-chat-1797816629939-1","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:5:inline","blockId":"text:5"}
response body: {"accepted":true,"sessionId":"agent-chat-1797816629939-1","name":"pick-a","queuedAt":1797816831980}
```

```
{"blocks":2,"buttons":["Pick A","Pick B"],"dcfGenuiCount":7,"libBlockCount":0,"libButtonCount":0,"provenanceBefore":0}
after clicking only "Pick A": {"perBlock":[{"index":0,"provCount":1,"dataStatus":"sent"},{"index":1,"provCount":0,"dataStatus":null}],"totalProvenance":1,"failedBoxes":0}
376. [POST] http://127.0.0.1:3681/genui/actions => [201] Created
request body: {"sessionId":"2c23862c-9358-4e79-96ee-5e508888f0e8","name":"pick_a","payload":{"label":"Pick A"},"specId":"text:6:inline","blockId":"text:6"}
response body: {"accepted":true,"sessionId":"2c23862c-9358-4e79-96ee-5e508888f0e8","name":"pick_a","queuedAt":1797816960308}
```

Both turns ran with `provider: custom, model: pdm`; the action enqueued the `[genui-action]`
turn and the model answered (`Picked A. Alpha → 1.` in run 1; a terse reply in run 2) in the
session event log. Palette measurements: light button `rgb(37, 99, 235)`, border 0, radius 8px;
dark button `oklch(0.799606 0.100365 254.634)`, radius 8px; dark root `oklab(... / 0.03)` + white
text. Table row hover background measured `rgba(0, 0, 0, 0)` in light and dark (see findings).

### Commits
1. `744cc6a` `DECAF-895 fix(ui): render chat gen-ui from @harness/gen-ui` (C1 files + the two compile-fix files flagged below).
2. `11cd12a` `DECAF-895 fix(ui): send gen-ui actions to the API with the chat session and scope their status per block` (this commit: C2-C4 files, `PARITY.md`, flow folder `REPORT.md`/`evidence/`, and the `BUG-21-12-2026-07`, `-08`, `-09` artifact files).

### Deviations / flagged decisions
- DECISION FLAGGED FOR REVIEW: added `src/ui/gen-ui/social-text.ts` and `src/ui/gen-ui/components/genui-node/genui-node.component.ts` (outside `## Files to change`) to commit 1 — importing `@harness/gen-ui` brings `src/ui/gen-ui` into the Angular app compile for the first time, which failed `ng build` with 355 `TS4111` (index-signature dot access under `noPropertyAccessFromIndexSignature`) plus one `TS7031`. Fixed by typing the `findXUrls` callback param, replacing `n(): Record<string, unknown>` with an index-signature-free mapped `GenuiNodeView`, and widening `isNodeItem` to `unknown`.
- DECISION FLAGGED FOR REVIEW: `PARITY.md` updated — it described the client renderer as `for-angular/gen-ui` and the relay wiring; both changed in this fix.
- DECISION FLAGGED FOR REVIEW: filed `BUG-21-12-2026-08` (action follow-up turn is persisted server-side but not rendered live in the chat: SSE stream closes at the first `turn/end` and is not reopened) and `BUG-21-12-2026-09` (gen-ui table rows have hover background `rgba(0,0,0,0)` in both palettes) — measured during the live proof, outside the chosen proposals.
- DECISION FLAGGED FOR REVIEW: a source-map/import check is not part of this commit; the proof is the live run above.

### Screenshots (scratch, never committed; owner override)
- `/home/demerson/.claude/jobs/a1eaa4be/tmp/repro/screens/after-light-wide.png`
- `/home/demerson/.claude/jobs/a1eaa4be/tmp/repro/screens/after-dark-wide.png`
- `/home/demerson/.claude/jobs/a1eaa4be/tmp/repro/screens/after-light-390.png`
- `/home/demerson/.claude/jobs/a1eaa4be/tmp/repro/screens/after-dark-390.png`
- BEFORE screenshots: not captured by the planner (broken state recorded as measured values in `evidence/REPRO.md`); no base-revision BEFORE shot taken.

### Quality checklist
- Decoration: verified — src/ui/gen-ui Tailwind theme renders (`dcf-genui-block`, 0 `genui-*` library classes), no new decoration added.
- States and feedback: verified — provenance `sent` on the clicked block only, 0 failed boxes, 2-block isolation verified by DOM position.
- Accessibility: keyboard walk verified (`Tab` reaches `Pick A`, `:focus-visible=true`, visible outline in dark screenshot); accessible names present on the rendered buttons/tables; contrast not measured numerically.
- Visual verification: verified in browser for the changed states (light/dark, wide/390px).

### Documented symbols
- `@harness/agent` JSDoc in `src/ui/agent/public-api.ts`; `parseReferenceTokens` `@example` in `chat-reference-text/reference-tokens.ts`; `GenuiBlockComponent` class JSDoc (per-block action service); `HarnessWorkspaceChatComponent.sessionId` JSDoc; `GenuiNodeComponent.n()` JSDoc/return type and `isNodeItem` `@param`; `findXUrls` callback param annotation.

### Kit findings worth a ticket
- Model selector hides the `custom` provider: `WorkspaceService.modelsOf` dedupes models by `model.id` across providers and `deepseek` comes before `custom`, whose catalogue ids (`deepseek-flash`, `deepseek-v4-pro`) collide. Already covered by `BUG-21-12-2026-04` (API provider catalogue); left untouched (out of scope).

STATUS: DONE
