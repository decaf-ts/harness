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
- implementer: not available

## Implementation

S1 to S4 are built and all 36 checks pass.

| Commit | Content |
| --- | --- |
| `64cd612` | S1: shell, top-layer overlay, layer stack, focus, dark palette, `public-api.ts` export; `checks.md` and this report |
| `6855968` | S2: header, body, footer, headless, `DcfHarnessModalSectionComponent` |
| `26ca189` | S3: presets, fullscreen, resize, component README |
| `25afbbf` | S4, part: `harness.modal` keys in `en.json` and `pt.json` |
| `75a4076`, `b6bd7f7` | This report, the keyboard-resize ticket, `src/ui/harness/README.md` |
| `f580739` | S4: modal specs in `tsconfig.spec.json` and in the test target of `angular.json` |
| `5a1728a` | S4: `PARITY.md` section 11 |

**Files:** the 16 files of `src/ui/harness/modal/`, two lines in `src/ui/harness/public-api.ts`, the
two catalogues, `src/frontend/tsconfig.spec.json`, `src/frontend/angular.json`, `PARITY.md`, this folder's `checks.md` and `REPORT.md`, and
`workdocs/ai/artifacts/TICKET-22-12-2026-02-harness-modal-resize-has-no-keyboard-way.md`.
`src/ui/harness/README.md` names both components and lists the three new consumer-supplied keys.

### Proofs

| Checks | Result |
| --- | --- |
| C1-C19, C21-C31 | pass with the official `Run unit` command: 4 files, 53 tests |
| C20 | pass (node one-liner, exit 0) |
| C32, C33 | pass (both scripts exit 0) |
| C34 | pass: the official command names the four spec files |
| C35 | pass: `harness-new-workspace-dialog`, 18 tests |
| C36 | pass: probe build (10 s) and live scenario |
| `tsc` app, `tsc` spec, `eslint` | no errors, modal specs included |
| `check_proofs.py` | 45 proofs pass, 0 fail at `4d4880c` (`proofs.md`). It exits 1 only because the tree was not clean: a neighbour's `AGENTS.md` edit and this spec's uncommitted `evidence/` |

Final `Run unit`:

```text
ui/harness/modal/harness-modal-section/harness-modal-section.component.spec.ts
ui/harness/modal/harness-modal/harness-modal.component.spec.ts
ui/harness/modal/harness-modal/modal-layer-stack.spec.ts
ui/harness/modal/harness-modal/modal-resize.spec.ts
 Test Files  4 passed (4)
      Tests  53 passed (53)
```

Regression (C35): 18 passed in the planner's baseline; after:

```text
 Test Files  1 passed (1)
      Tests  18 passed (18)
```

### Live scenario

Chromium through `playwright-cli`, probe page, script in `evidence/scenario.js`. Every step holds:

| Step | Measured |
| --- | --- |
| open with Enter on the opener | 1 dialog, `:popover-open` `true`, focus on the marked input |
| Tab nine times | focus stays inside and wraps |
| open the second modal | 2 dialogs, both `:popover-open` |
| drag its handle by +200/+120 | 384x108 becomes 584x228, `data-resizing` present during the drag, still open after release over the mask |
| fullscreen on and off | 1280x800 at 0,0, then 584x228 again |
| Escape, Escape | 1 dialog, then 0, focus back on the opener |
| long text body | dialog 16 to 784 of 800 px, body scrolls and is a Tab stop |

The console errors were 404 responses for `/projects` (the analog dialog loads its catalog on open and
the probe page has no backend) and `favicon.ico`.

### Deviations and difficulties

- C13 needs the fullscreen toggle, which is S3 work: S2 proved actions before close, S3 the full order.
- The theme gained slots the plan does not name (`windowed`, `overlayInset`, `resized`), because two
  conflicting utilities on one element are decided by CSS order, not class order.
- The dialog is centred, so the handle moves half the pointer distance during a drag. AC 26 fixes
  width = start + dx.
- AGENTS.md typecheck failure (TS6059): not filed again. `TICKET-17-12-2026-12` already covers it.
- The probe build stays in `dist/harness-modal-probe` (git-ignored): the command that deleted it was
  denied by the permission rules.

### Flagged decisions

- `DECISION FLAGGED FOR REVIEW: src/frontend/angular.json changed, outside "Files to change" vs tsconfig.spec.json alone` - the `include` of the test target selects the specs of a run without arguments; the tsconfig only compiles them. `ng test --list-tests` now lists the four modal specs. The other `src/ui/harness` specs are still missing there (`TICKET-20-12-2026-04` covers `src/ui` specs left out of the suite).
- `DECISION FLAGGED FOR REVIEW: slot presence is read from the root nodes of a never-attached view of each slot template vs marker directives or the fallback content of ng-content` - public Angular API, no caller import, and it follows a caller `@if` at runtime, which fallback content does not.
- `DECISION FLAGGED FOR REVIEW: the icon buttons use a native title tooltip vs ngx-decaf-tooltip` - the directive forces `role="button"` on its host (`TICKET-21-12-2026-15`), which would nest two buttons. The directive is already used that way in `src/ui/harness/open-with/` (`limit: 0`), so the two differ now. The native tooltip does not show on keyboard focus.
- `DECISION FLAGGED FOR REVIEW: returning from fullscreen restores the dragged size vs the preset` - AC 24 only says fullscreen ignores it; closing discards it (AC 11).
- `DECISION FLAGGED FOR REVIEW: when a lower modal closes first, the one above inherits its return target vs focusing the opener at once` - focus would leave the modal still open on top.
- `DECISION FLAGGED FOR REVIEW: the width values (max-w-sm, lg, 2xl, 4xl, 6xl, full) and the 320x200 minimum vs other steps of the scale` - the plan leaves the values open.
- `DECISION FLAGGED FOR REVIEW: footer content starts at the left, as in the analog vs right-aligned` - the caller can still align its own content.

### Frontend report

**Reference Map**

- Target: `src/ui/harness/modal/`.
- Analog: `src/ui/harness/workspaces/harness-new-workspace-dialog/`: overlay markup
  (`harness-new-workspace-dialog.component.html:2`), overlay and surface classes (`theme.ts:61-64`),
  hint and footer (`theme.ts:66`, `:77`), dark palette (`.component.ts:187`), `showPopover`
  (`:224-225`), focus return (`:250`), Escape (`:308`), Tab wrap (`:329`).
- Kit: `ngx-decaf-button`, `ngx-decaf-icon`, `DcfTranslatePipe`, `NgxMediaService`; icon-only close as in
  `src/ui/agent/components/chat-history/chat-history.component.html:17-19`.
- Tokens: `--dcf-harness-alias-surface-scrim`, `--dcf-harness-color-bg-elevated`,
  `--dcf-harness-color-border`, `--dcf-harness-fg`, `--dcf-harness-fg-muted`
  (`src/ui/harness/styles/tokens.css:264`, `:141`, `:169`, `:353`, `:354`).
- Rules: `harness-ui-components`, `decaf-angular-component`, `decaf-angular-styling`,
  `decaf-angular-testing`. ai-memory returned no gotcha for this area.

**Deviations from the analog:** Escape and Tab are heard on the document (stacked modals, focus
outside); links count as Tab stops and Tab never leaves an empty dialog; the backdrop is blurred by
default (AC 10); a press that starts inside does not close.

| Quality | State |
| --- | --- |
| No reflex decoration, tokens only | verified |
| Focus on open, wrap, return; Escape; accessible names | verified in the browser |
| Targets at least 24x24 (icon buttons 28x28, handle 24x24) | verified for the buttons; handle from its class |
| Light and dark, 1280 and 390 px | verified on the screenshots |
| Contrast ratios | not checked (tokens shared with the analog) |
| Reduced motion | not applicable, no animation |
| Screen reader, Firefox, Safari | not checked |
| Keyboard resize | missing, `TICKET-22-12-2026-02` |

**Screenshots** (`evidence/`, uncommitted):
`after-{default,stacked,resized,fullscreen,headless,analog}-{wide,390}-{light,dark}.png`.
New component: there is no BEFORE. They carry the translated labels.

**Documented symbols:** `DcfHarnessModalComponent` and its members, `DcfHarnessModalSectionComponent`,
`IHarnessModalTheme`, `harnessModalTheme`, `HarnessModalSize`, `IHarnessModalSectionTheme`,
`harnessModalSectionTheme`, `IModalLayer`, `pushModalLayer`, `removeModalLayer`, `isTopModalLayer`,
`modalLayerCount`, `resetModalLayers`, `IModalSize`, `resizeModal`.

## Fix round 1

**Finding (Major):** a resize drag interrupted by fullscreen never ended. The drag was cleared only by
a release on the handle or by closing; when the handle left the DOM mid-drag, the release never
arrived, so `data-resizing` stayed, hovering the handle resized the dialog and the next drag was refused.

**Fix:** an effect ends the drag whenever `canResize()` is `false`, which covers fullscreen and a
mid-drag change of `size`, `resizable` or `headless`. Release, close and this effect now share one
`endDrag()`. The size reached before the interruption is kept.

| Commit | Content |
| --- | --- |
| `a52d9e7` | Failing spec first: 4 cases, one per cause |
| `3dabb62` | Fix and component README |

Spec before the fix, then after:

```text
      Tests  4 failed | 53 passed (57)
      Tests  57 passed (57)
```

Reviewer's scripts on the rebuilt probe page (`evidence/fix1-review-head-*.log`):

| Measure | Before | After |
| --- | --- | --- |
| `data-resizing` after the interrupted release | present | absent |
| width while hovering with no button held | 542, 519, 525.5 | 542, 542, 542 |
| next drag of +80 | 542 to 527 | 542 to 622 |

The live scenario was repeated with the same results as before. C35 (18 tests), both `tsc`, `eslint` and
the structure checks pass. `check_proofs.py` at `3dabb62`: 45 proofs pass, 0 fail; it exits 1 only because the
tree holds other tasks' changes and this spec's uncommitted `evidence/`.

**Documented symbols:** `endDrag` (private), new.

## Fix round 2

**Finding:** the two modal specs that check the dark palette failed in an unfiltered
`npm run test:frontend` and with `'../../ui/harness/modal/**/*.spec.ts'`, the path form of the
`angular.json` test target. The official `'../ui/...'` form passed and hid it.

**Root cause:** the runner loaded two copies of `@decaf-ts/for-angular`, not the component.

- `vitest.config.ts` keeps symlinks as they are and inlines that package. `src/frontend/node_modules`
  is a link to the root one, so one package has two paths and becomes two modules.
- With `'../../ui/...'` the spec is `src/ui/...` and loads the root path, while the compiled component
  loads the `src/frontend` path. The spec then provided its `NgxMediaService` stand-in under a
  different token, and the component kept the real service.
- With `'../ui/...'` the spec is found through the `src/frontend/ui` link, so both sides load the same
  path.

**Fix:** `resolve.dedupe: ['@decaf-ts/for-angular']` in `src/frontend/src/vitest.config.ts`. The
component, the specs and their assertions did not change.

| Commit | Content |
| --- | --- |
| `4488e46` | The `dedupe` line |

| Run | Before | After |
| --- | --- | --- |
| unfiltered `npm run test:frontend` | 2 failed, 144 passed | 146 passed, 22 files |
| `'../../ui/harness/modal/**/*.spec.ts'` | 2 failed, 55 passed | 57 passed |
| `'../ui/harness/modal/**/*.spec.ts'` | 57 passed | 57 passed |
| C35 regression | 18 passed | 18 passed |

C34 now also runs the `'../../ui/...'` form (`Run suitepath` in `checks.md`), with C31 and the section's
dark palette spec among its proofs. `check_proofs.py` at `e35f101`: 49 proofs pass, 0 fail; exit 1
only for the tree other tasks are editing. An earlier run at `80fa333` failed because the shared spec
program did not compile while other tasks were editing it; it was repeated once it compiled.

- `DECISION FLAGGED FOR REVIEW: src/frontend/src/vitest.config.ts changed, outside "Files to change" vs importing the token another way in the modal specs` - every spec outside `src/frontend` that provides a for-angular token has the same problem, so the fix belongs in the runner.
