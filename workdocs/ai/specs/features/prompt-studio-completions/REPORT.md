# Prompt Studio 4 (completions): build report

**Base commit:** b5d069614d1d46a1cf60f4be4d5f89b7fafa6f78
## Playbook: feature (approved spec)
## Baseline
52 checks in 5 slices · 0 one-way doors · 0 open. Build gates from `checks.md`:
`npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`;
`(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`;
`npx eslint src plugins harness-plugin-sdk desktop/server`;
`npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`.
Backend proofs: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-completions.test.ts --reporter=verbose`,
`npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-search-perf.test.ts --reporter=verbose`.
Frontend proofs: `npm run test:frontend -- '<spec globs>'`.
## Skills
- `harness-plugin`: plugin structure, controllers, services, update source.
- `harness-ui-components`: component folders, theme.ts, README, spec, dialogs/menus/transport.
- `harness-ui`: markdown, code block, artifact diff, menu, modal.
- `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`.
- `accessibility-audit`: grade colours plus text names, focus, contrast.
- `frontend-design`: visual direction inside the harness kit.
- `skt-code-documenter`: JSDoc updates on touched symbols.
Code index: a CodeGraph query answered from the main checkout index and lacked the prompt-studio symbols of this branch; files were read directly. The worktree has no `.codegraph/` index of its own.

## Completion report

Implemented all five slices of the approved spec: S1 rating (C1-C9), S2 traceability (C10-C21),
S3 finding and arranging, S4 keeping and removing, S5 surface, authorization, updates, performance and docs.

Commits (branch `DECAF-895-prompt-studio`):
- `edfedb252` feat(prompt-studio): completion rating, archive, delete, filters and version history routes
- `13bcf64d7` feat(prompt-studio): rating control, fragments trail, prompt dialog, version history and completion list controls
- docs commit: docs(prompt-studio): spec 4 report, component READMEs and parity

Backend: `plugins/prompt-studio/src/backend/services/completions.ts` owns the completion routes;
`PromptStudioService` delegates to it; `Get/Post/Patch/Delete` routes as in the Surface;
`PromptStudioSource.emitPromptStudioChanged` publishes `changed()` with no piece on every
completion change. `PromptStudioCompletionPage` gains `allTotal` (every completion of the prompt,
archived included) beside `total` (matching rows), `costs` and `unpricedCount`.
`tests/integration/plugins/prompt-studio/prompt-studio-completions.test.ts` (27 tests, C1-C6,
C10-C12, C18-C25, C35-C41, C46-C48) and `prompt-studio-search-perf.test.ts` (C49, 5000 completions
under 2000 ms) pass; `prompt-studio-api.test.ts` updated for `allTotal`.

Frontend: new components `rating` (C7), `fragments` (C13, C14), `prompt-dialog` (C15),
`version-history` (C17); `completion-card` gains modes, formats, collapse, copy, prompt dialog,
rating edge, archive/restore/delete (C32, C34, C43); `variant-bar` rating bar and History menu
(C8, C16); `block` item rating bars and highlight control (C8); `workspace` owns filters, archive
view, totals, delete confirmations, rating reloads and localStorage mode/format through
`workspace/completions.ts` (`PromptStudioCompletionDesk`). Page spec proves C9, C26-C31, C33,
C42, C44; details spec proves C45. C50 own-texts, C51 docs and C52 structure pass.

Gates (all green, zero errors):
- `npm --prefix harness-plugin-sdk run build` -> 0
- `npx tsc -p tsconfig.json --noEmit` -> 0
- `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` -> 0
- `npm run build:plugins` -> 0
- `npx eslint src plugins harness-plugin-sdk desktop/server` (via `./node_modules/.bin/eslint`)
  -> 0 errors (pre-existing warnings only); max-lines config -> 0
- backend prompt-studio suites: 75 passed (completions, search-perf, api)
- frontend prompt-studio UI + page specs: 28 files, 246 passed
- structure tests: 3 files, 340 passed (plugin-structure, settings-layouts, own-texts)

Deviations / flagged decisions:
- DECISION FLAGGED FOR REVIEW: `PromptStudioCompletionPage.allTotal` added (vs deriving the
  unfiltered total from `total`); needed so Details and the side menu count archived completions
  while the list is filtered (C29, C45).
- DECISION FLAGGED FOR REVIEW: clearing `rating` or `archivedAt` stores `null` in the row and
  `completionView`/`isArchived` treat `null` as absent (vs `undefined`); decaf update with
  `undefined` did not clear the stored optional field.
- DECISION FLAGGED FOR REVIEW: `variant-bar` History item is now enabled and opens version history
  (the spec 1/2 spec expected it disabled until spec 4); the old C16 assertion was updated.
- DECISION FLAGGED FOR REVIEW: `completion-card` mode/format and delete/archive events live on the
  card, while all requests, confirmations and rating refreshes are owned by `workspace/completions.ts`.
- `prompt-studio-api.test.ts` empty-page expectation updated to include `allTotal: 0`.
- Real-app visual walk (light/dark, 390 px): not run in this session (no server/browser walk);
  UI behaviour is proven by the component and page specs above.

Documented symbols: new/changed JSDoc on `PromptStudioCompletionDesk`, `PromptStudioCompletionPage`,
`PromptStudioRatingCounts`, `PromptStudioVariantVersion`, new components (`rating`, `fragments`,
`prompt-dialog`, `version-history`), changed card/variant-bar/block/message/editor inputs and
outputs; four new component READMEs plus updated completion-card, variant-bar, block, message,
editor and workspace READMEs; plugin README and AGENTS; PARITY entry for spec 4.

Token report: not available (no token counters exposed to the delegate).

## Verification fixes (fix round 1)

Fixed all 5 major and 4 minor findings and the 4 test claims of `verification.md`; each find closed
there with its test and walk evidence.

- Finding 1: `PromptStudioCompletionDesk.load` keeps a request sequence; late answers of an earlier
  search/filter are dropped. Test: page spec `[finding 1]`.
- Finding 2: an empty page past the last page reloads the last page with rows. Test: page spec
  `[finding 2]`.
- Finding 3: `PromptStudioService.withCompletionQueue` is the shared per-completion queue for the
  run writes and the rating/archive/delete patches; `patchCompletion`, `deleteCompletion`,
  `deletePromptCompletions` and `deletePrompt` run inside it. Test: backend `[finding 3]` (forced
  interleave with a held PATCH write; failed before the fix with the row stuck `running`).
- Finding 4: `composePrompt` freezes editor default names (`Block#<short id>`, `Variant N`,
  `Item N`); `block` shares `shortBlockId`. Tests: template unit test, fragments spec, walk.
- Finding 5: workspace `syncHighlightRef` clears a highlight whose ref is no longer active in any
  block and reloads without `ref`. Test: page spec `[finding 5]`, walk.
- Finding 6: text fragments freeze their raw `template`; `substituteTemplateParts` marks only
  composed positions (fallback marks a value only when it occurs once). Tests: unit, fragments spec.
- Finding 7: `allArchived` empty state with "Show archived" (`prompt-studio-all-archived`, new
  en/pt keys). Test: page spec `[finding 7]`.
- Finding 8: card/rating hosts are block boxes with `min-width: 0`; header/actions/footer wrap at
  390 px (walked at 390x844: document 390/390, section 316/316).
- Finding 9: `ngx-decaf-harness-chat-code-block` gains `wrapLines` (wrap applies to `pre` and
  `code`); `prompt-dialog` uses it (walked with an 882-char single-line text: pre 296/296).
- Finding 10: C17 asserts diff inputs; C45 backend test sums archived costs; C48 page spec re-reads
  ratings on an update; C51 verified with the expanded README grep of all four components.

Gates (fix round): style change only, zero value changes to existing checks.
- `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` -> 0
- `npm --prefix harness-plugin-sdk run build` and `npm run build:plugins` -> 0
- `./node_modules/.bin/eslint src plugins harness-plugin-sdk desktop/server` -> 0 errors (41 pre-existing warnings)
- `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk` -> 0
- prompt-studio integration suite (13 files, 159 tests) -> pass, including `[finding 3]` and `[C45]`
- prompt-studio unit tests + structure/own-texts/tags (9 files, 376 tests) -> pass
- frontend specs (fragments, version-history, completion-card, rating, code-block, prompt-dialog, workspace, PromptStudioPage) -> pass (23 in PromptStudioPage including findings 1/2/5/7 and C48)
- real-app walk (dev server, port 3096/4211, fresh home, mock LLM): findings 1, 2, 4, 5, 6, 8, 9
  and the 390 px card/dialog verified; server stopped, temp screenshots deleted,
  `environment.ts` restored.
- Docs: component READMEs (fragments, block, completion-card, prompt-dialog, code-block), workspace
  README, plugin `AGENTS.md`, `PARITY.md` and the Closed cells of `verification.md`.

Token report: not available.
