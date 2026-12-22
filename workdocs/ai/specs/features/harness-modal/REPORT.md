# Harness modal report

**Base commit:** 97e8125814b0fceb28da9d6149d517f6f3ab4bc2

## Playbook

`feature`, spec route. The plan was already approved by the owner ("Aprovo o plano"); this run added
`checks.md`, this report and both prompts.

## Decision

- **Data shape:** the open modals are one ordered module-level stack (`modal-layer-stack.ts`); the last
  entry is topmost and alone owns Escape and Tab. The view mode is `fullscreen: boolean` plus
  `draggedSize: {width, height} | null`, both reset on open. The resize arithmetic is a pure function
  (`modal-resize.ts`).
- `DECISION FLAGGED FOR REVIEW: closeEvent is emitted only for user exits (close button, Escape, mask) vs also when the caller sets open=false` - AC 3 lists only the user exits and the analog behaves this way; the plan's Shape step 5 reads more broadly.
- `DECISION FLAGGED FOR REVIEW: whether a slot has content is detected inside the component vs exported marker directives` - directives would add public API to door 1, and a caller that forgets the import would lose its footer silently. The regions must be absent from the DOM, so hiding them with CSS is not enough.
- `DECISION FLAGGED FOR REVIEW: the dragged size uses dynamic [style.width.px] and [style.height.px] bindings vs classes` - a pixel value from a drag has no utility class; the styling skill forbids static `[style.*]` and `style` attributes, not dynamic values.
- `DECISION FLAGGED FOR REVIEW: the i18n keys are wired in S4 vs in S2` - the browser task edits the same two files; a path commit would carry its unfinished lines.
- `DECISION FLAGGED FOR REVIEW: a drag that starts in the dialog and ends on the mask does not close (C30), and a destroyed modal leaves the stack (C29) vs only the 28 plan criteria` - both are failures a user would hit with resize and stacking.

## Throughput

- **Blocking first steps:** none; S1 starts now.
- **Independent workstreams:** none inside the task: S1, S2 and S3 edit the same component files.
- **Shared mutable state:** the files under `## Shared files`, all isolated in S4.
- **Smallest safe decomposition:** one implementer, in sequence, S1 to S4, one commit per slice.

## Slices

| Slice | Content | Checks | Can start |
| --- | --- | --- | --- |
| S1 | component shell, overlay, layer stack, focus, dark palette, `public-api.ts` export | C1-C10, C29, C31 | now |
| S2 | header, body and footer projection, headless, section component | C12-C19 | after S1 |
| S3 | size presets, fullscreen, resize | C11, C21-C28, C30 | after S2 |
| S4 | spec glob, i18n keys, `PARITY.md`, structure, live page | C20, C32-C36 | after S3 and when the shared files carry no uncommitted change of a neighbour |

## Shared files

| File | Needed by | Also edited by |
| --- | --- | --- |
| `src/frontend/tsconfig.spec.json` (one `include` line, `../ui/harness/modal/**/*.spec.ts`) | S4 | terminal, browser |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` (`harness.modal` block) | S4 | browser (its `browser` block) |
| `PARITY.md` (one entry) | S4 | terminal, browser |

`src/ui/harness/public-api.ts` is on no neighbour's list.

## Baseline gates (at the base commit)

| Gate | Result | Time |
| --- | --- | --- |
| `npm run test:frontend -- '../ui/harness/workspaces/harness-new-workspace-dialog/*.spec.ts'` | 1 file, 18 tests passed | 13 s |
| `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | exit 0 | 3 s |
| `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | exit 0 | 2 s |
| `npx eslint` on the analog folder and `src/ui/harness/public-api.ts` | exit 0 | 1 s |

The full suite was not measured. Without `--rootDir`, both `tsc` commands already fail at the base
with TS6059 (files outside `src/frontend`); that includes the command `AGENTS.md` documents.

## Complexity

- Score: 7
- Justification: 36 checks, 2 one-way doors and about 21 files, but one isolated component area, no data and no server; forecast tokens not measured.

## Regression test

required: the existing `harness-new-workspace-dialog.component.spec.ts` (18 tests, C35) guards the `@harness/ui` barrel and the top-layer dialog behaviour the change sits next to.

## Tokens

- planner: not available
