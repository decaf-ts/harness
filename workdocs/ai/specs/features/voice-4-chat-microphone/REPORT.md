# Report: voice-4-chat-microphone

**Base commit:** f99f4470

When this step is dispatched, replace the base commit above by the commit that closed `voice-3-settings-screen`.

## Playbook

feature

## Data shape

`ComposerInsertionPoint`, the place of the text, and the phase of `DictationRun`

## Throughput

- blocking first steps: `voice-3-settings-screen` closed and approved
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

The seat takes the row through a signal of its registry, and the server stops recording. Rejected: a second bar outside the composer, and keeping two ways to record. Proposals by the planner itself: it runs as a subagent.

## Live scenario

caret after "a" in "abc", F8, speak, F8: the bars move, then the draft is "axbc" and nothing was sent (C2, C5, C10). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 6
- Justification: about 25 files, 21 checks, 2 one-way doors; it touches the composer that every conversation uses and removes three routes

## Regression test

required: the present specs of the workspace chat and of the composer (C21), used by every conversation

## Tokens

- Planner: not available

## Lane B (second round): the chat side

Built: doors 1 and 2 in `src/ui/harness/workspaces/**`, `src/ui/harness/public-api.ts` and
`src/ui/agent/components/chat-composer/**`. Skills: harness-ui-components, decaf-angular-component,
decaf-angular-styling, decaf-angular-testing, frontend-design, accessibility-audit, skt-code-documenter.

Reference Map (printed here, with the report: this delegate has no channel before the first edit)
- Target: `composer-insert.service.ts`, `composer-mic.registry.ts`, `harness-workspace-chat.component.{ts,html}`, `chat-composer.component.ts`.
- Analog: the seat and theme override already in the chat (`harness-workspace-chat.component.ts` `micSeat`, `theme.ts` `harnessWorkspaceComposerTheme`).
- Primitives: `ngx-decaf-chat-composer` `[theme]` input and its `start`, `end`, `send` slots (`chat-composer/theme.ts`).
- Styles: Tailwind `hidden`; no new colour or token.
- Repo rules: no semantic class, classes in `theme.ts`, hide and do not destroy (plan facts).
- Gaps: none visual beyond Stop staying visible (flagged below).

### Checks

- `✓ C5 puts the text where the caret was`
- `✓ C6 loses no typed letter`
- C21: `Test Files 16 passed (16)`, `Tests 334 passed (334)`
- Also: `✓ refuses a text meant for a conversation that is not the open one`, `✓ hides the other controls while the mic seat has the row, and keeps Stop`. They are the chat half of C7 and of C1/C17, not those checks: the latter need the button.
- `tsc` (root, `tsconfig.app.json` without TS6059, `tsconfig.spec.json` on the touched folders) and `eslint` on the touched folders: no error.

### How the Angular gates were run

In this worktree `node_modules/@decaf-ts/for-angular` links to `angular-lib` of the main checkout, which resolves a
second `@angular`: the test build fails with thousands of type errors. For the run only, the link was moved
aside and replaced by a copy of `angular-lib`, and `src/frontend/node_modules` linked to `../../node_modules`
(else `apexcharts.scss` does not resolve). Both were put back. The next step needs the same, or a fixed worktree.

### Decisions

- DECISION FLAGGED FOR REVIEW: Stop of a running agent stays visible during a recording vs hidden with the other controls - a hidden button cannot be pressed (AC 17, C17).
- DECISION FLAGGED FOR REVIEW: `insert(text, at)` returns `boolean` (`false`: another conversation, or no chat on screen; keep the text) vs `void` - the button needs it for "Inserir aqui".
- DECISION FLAGGED FOR REVIEW: a request with `at` is consumed (`request` set to `null`) vs kept - else a chat mounted again writes the dictated text twice. The plain call is unchanged: `BUG-23-12-2026-20`.
- DECISION FLAGGED FOR REVIEW: `ComposerInsertionPoint.sessionId` holds the service's conversation key vs the raw session id - `""` is shared by the unstarted conversations of every workspace.

### Needed from the rest of step 4 (nothing needed in lane A files)

- Button: `const at = insert.captureInsertion()` at the press; on arrival `if (text && !insert.insert(text, at ?? undefined))` keep the text and offer "Inserir aqui" (`insert.insert(text)`). Skip an empty text (AC 8).
- `at === null` (no chat) falls back to the present caret.
- Button: set `workspaceComposerMicExpanded` (from `@harness/ui`) while recording, `false` when it ends and on destroy (C16); its host takes the width (`flex-1`).

### Documented symbols

`ComposerInsertRequest.at`, `ComposerInsertionPoint`, `DcfHarnessComposerInsertService` (class, `registerCaret`,
`captureInsertion`, `insert`), `workspaceComposerMicExpanded`, `harnessWorkspaceCaptureComposerTheme`,
`insertionPoint`, `insertAtCursor`; READMEs of the chat and of the composer. The repository `docs` script was not run.

### Not visually verified

No browser, by the owner's decision. His steps are in `IMPLEMENTER-PROMPT.md`; they need the button of the rest of step 4.

### Tokens

- Lane B implementer: not available
