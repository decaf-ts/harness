# Harness path input report

**Base commit:** a8bd5bf95b073a408f92b709c71a5a8e5c89ad85

## Playbook

`feature`, spec route. The owner had already approved the plan ("ok, aprovado, commit e push"); this run
added `checks.md`, this report and both prompts.

## Decision

- **Data shape:** one `listed: { path, entries } | null` signal holds the last good listing, next to
  `requestedPath`, `loading` and one message each for a failed listing and a failed create. The rows,
  the breadcrumb segments and the disabled state of up are computed from them. A new request
  unsubscribes the previous one, which is the stale-response guard. Path rules are pure functions in
  `path-input-path.ts`.
- `DECISION FLAGGED FOR REVIEW: a relative `value` is resolved against `startDir` before listing (C38) vs passing it as typed` - after a relative pick the value is `docs/wiki`; the harness source refuses a path that is not absolute (`WorkspaceDirectoryPicker.ts`, `PICKER_INVALID_PATH`), so reopening would always fail.
- `DECISION FLAGGED FOR REVIEW: a typed path outside `startDir` lists `startDir` (C14) vs listing what was typed` - AC 4 and AC 14 collide here; AC 14 says never. The comparison is by path segment, after resolving `.` and `..`.
- `DECISION FLAGGED FOR REVIEW: the last good path and rows stay visible while a listing is pending and after it fails, with the status or alert line above them; when the first listing fails the header shows the requested path (C7, C44) vs replacing the rows, as the analog does` - the AC 9 example enters `b` while `a` is pending, and the state diagram leaves Failed by entering a folder; an empty header would leave the user without up or breadcrumb.
- `DECISION FLAGGED FOR REVIEW: Escape is heard on the document in the capture phase while the list is open, and acts only when the event target and the component share the same closest `[role="dialog"]` (C40) vs a keydown handler on the component` - `DcfHarnessModalComponent` listens on the document, and in the analog Escape closes the browser first from any field of the dialog.
- `DECISION FLAGGED FOR REVIEW: the breadcrumb is rendered by the component with the classes of `HarnessBreadcrumbComponent` vs using that component` - it renders every item without `href` as a button, except the current one, so it cannot show the plain segments above `startDir`; changing it is outside this task.
- `DECISION FLAGGED FOR REVIEW: the root `/` is the first segment, and the last segment is a control too, marked `aria-current="location"` vs starting at the first name, with a plain last segment` - AC 15 says one segment per level and any segment; the last one also retries a failed listing.
- `DECISION FLAGGED FOR REVIEW: when the source answers with a path outside `startDir`, the requested path stays the listed path vs showing the answered path` - the harness source answers with `realpath`, so a symlinked `startDir` would put every row outside the fence.
- `DECISION FLAGGED FOR REVIEW: a host-chosen path outside `startDir` is written absolute in `relative` mode (C41) vs a `../` path or ignoring it` - AC 22 has no relative form for it.
- `DECISION FLAGGED FOR REVIEW: choosing the path that `value` already holds closes the list without a `valueChange` vs a second output that always emits` - `valueChange` comes from the model and an equal value does not emit.

## Open questions for the owner

1. **Reopening in file mode on a value that is already a file.** Settled on 2026-12-21: the owner, asked
   whether reopening with a file already chosen should open the list in that file's folder, answered
   "sim, na pasta dele". AC 4 and C4 were amended.

## Throughput

- **Blocking first steps:** none; S1 starts now.
- **Independent workstreams:** none inside the task: S1 to S4 edit the same component files.
- **Shared mutable state:** the files under `## Shared files`.
- **Smallest safe decomposition:** one implementer, in sequence, S1 to S5, one commit per slice.

## Slices

| Slice | Content | Checks |
| --- | --- | --- |
| S1 | component shell, input, listing states, shared-file wiring | C1, C2, C3, C4, C5, C6, C7, C8, C9, C30, C36, C37, C38, C44 |
| S2 | rows, breadcrumb, up, fence, Escape, focus | C10, C11, C12, C13, C14, C15, C16, C39, C40 |
| S3 | folder and file choice, pick modes, titles | C17, C18, C19, C20, C21, C22, C23, C24 |
| S4 | create row, host chooser, `HarnessUiApi` as source | C25, C26, C27, C28, C29, C41, C42 |
| S5 | theme contract, README, `PARITY.md`, structure, live page | C31, C32, C33, C34, C35, C43 |

## Shared files

| File | Change | Slice | Also edited by |
| --- | --- | --- | --- |
| `src/ui/harness/public-api.ts` | the class export and an `export type` line for the door 2 types | S1 | nobody today |
| `src/frontend/tsconfig.spec.json` | `"../ui/harness/path-input/**/*.spec.ts"` in `include` | S1 | terminal, browser |
| `src/frontend/angular.json` | `"../../ui/harness/path-input/**/*.spec.ts"` in the `include` of the `test` target (note the extra `../`, as the modal line there has) | S1 | terminal, browser |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` | the `harness.pathInput` block | S1 | browser |
| `PARITY.md` | one section after the shared modal | S5 | terminal (uncommitted edits when this was written) |

Each file is edited only when `git status` shows it clean, and committed at once with explicit paths.

## Baseline gates (at the base commit)

| Gate | Result | Time |
| --- | --- | --- |
| `NO_COLOR=1 npm run test:frontend -- '../ui/harness/workspaces/harness-new-workspace-dialog/*.spec.ts'` | 1 file, 18 tests passed | 14 s |
| `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | exit 0 | 4 s |
| `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | exit 0 | 3 s |
| `npx eslint` on the analog folder and `src/ui/harness/public-api.ts` | exit 0 | under 1 s |

The checkout also held neighbours' uncommitted files during these runs. The full suite was not
measured. Without `--rootDir`, both `tsc` commands fail with TS6059, as `TICKET-17-12-2026-12` records.

## Complexity

- Score: 6
- Justification: 44 checks and 2 one-way doors, but one component of 8 files with a close analog, no server change and no stored data; the risk is in focus, Escape and overlapping requests.

## Regression test

required: the existing `harness-new-workspace-dialog.component.spec.ts` (18 tests, C35) guards the folder browser this component mirrors and the `@harness/ui` barrel it joins.

## Tokens

- planner: not available
- implementer: not available (the harness exposes no count for this run)

## Implementation

`DcfHarnessPathInputComponent` as decided: one good listing (`listed`), the requested path, a loading
flag and one message each for listing and create. Rows, breadcrumb and disabled states are computed. All
listing requests pass through the private `list()`, which applies the `startDir` limit and drops the
previous request. Path rules are pure functions in `path-input-path.ts`.

| Commit | Content |
| --- | --- |
| `7434242` | S1: the component, path rules, exports, spec wiring, README index, S1 tests, plan amendment |
| `28b3019`, `124b732`, `ed68bb7` | tests of S2, S3 and S4 |
| `1566c8e` | `PARITY.md` section 12 |
| `7558bef` | S5: README, theme tests, C45 and its fix, two bug reports |
| `2bc34ef`, `19de5db` | this report and `proofs.md` |

The `harness.pathInput` keys of `en.json` and `pt.json` entered history in `c357edb`, the commit of the
browser task: it committed both files while these keys were in the working tree. Their content is right
(C30 passes).

### Deviations

- The whole component landed in S1; S2 to S4 are test commits. The template is one piece, and splitting
  it would have committed states that do not work. S2 to S4 tests were therefore written after the code.
- AC 4 and C4 amended for file mode, on the owner's answer relayed by the orchestrator. Hop 2 of the plan
  follows.
- C45 added: the live walk showed a prefilled field going blank in the browser, while the unit tests
  passed. The kit input drops its value when any navigation starts, and through `valueChange` that would
  also have erased the caller's value. A test reproduced it before the fix.

### Decisions flagged by the implementer

- `DECISION FLAGGED FOR REVIEW: in file mode a value ending in `/` is a folder and is listed as it is vs listing its parent` - asked for by the orchestrator; not the owner's words.
- `DECISION FLAGGED FOR REVIEW: in file mode a lone relative name without `startDir` lets the source choose its root vs listing `/`` - its folder is unknown.
- `DECISION FLAGGED FOR REVIEW: a host-chosen path closes an open list vs leaving it open` - the plan's shape says choosing closes the list, its state diagram has no such edge.
- `DECISION FLAGGED FOR REVIEW: a created path outside `startDir` lists the listed path joined with the name vs listing `startDir`` - a source that resolves symlinks answers the real path (AC 14 with AC 27).
- `DECISION FLAGGED FOR REVIEW: after Escape the focus goes to the browse button unless it is outside the component vs always` - in a modal the user may be typing in another field.
- `DECISION FLAGGED FOR REVIEW: "use this folder" is also disabled while a listing is pending vs only after a failure` - it would write the folder the user has just left.
- `DECISION FLAGGED FOR REVIEW: the text is read from the kit's `valueChange` vs `inputEvent` as in the analog` - the kit's clear button emits no `inputEvent`, so clearing would leave the old value.
- `DECISION FLAGGED FOR REVIEW: the breadcrumb landmark uses the existing key `harness.breadcrumb.label` vs a ninth key`.

- `DECISION FLAGGED FOR REVIEW: files outside "Files to change"` - `plan.md` (AC 4 amendment and hop 2), `proofs.md` (written by the proof runner), and `BUG-21-12-2026-27-kit-input-loses-its-value-on-navigation.md` and `BUG-21-12-2026-28-app-stylesheet-hides-the-error-border-of-fields.md` in `workdocs/ai/artifacts/` (findings outside the task must become files).

### Changed files

- Created: the 8 files of `src/ui/harness/path-input/harness-path-input/`; the two bug reports; `proofs.md`, `checks.md` and `REPORT.md` of this folder (the last two written by the planner, then extended).
- `src/ui/harness/public-api.ts`: the class export and the four public types.
- `src/ui/harness/README.md`: the component and its 8 keys.
- `src/frontend/tsconfig.spec.json`, `src/frontend/angular.json`: the spec glob.
- `src/frontend/src/assets/i18n/en.json`, `pt.json`: the `harness.pathInput` block (in `c357edb`).
- `PARITY.md`: section 12. `plan.md`: AC 4 and hop 2.

### Proofs

`check_proofs.py harness-path-input`: 54 pass, 0 fail (tree dirty with neighbours' files only).

| Gate | Result | Time |
| --- | --- | --- |
| `tsc` app / spec | exit 0 / exit 0 | 4 s / 5 s |
| `eslint` on the component and the barrel | exit 0 | 1 s |
| unit | 2 files, 121 tests passed | 22 s |
| regression (`harness-new-workspace-dialog`) | 1 file, 18 tests passed | 18 s |
| probe build | complete, no error | 17 s |

C34, the unfiltered `--list-tests`:

```
../ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts
../ui/harness/path-input/harness-path-input/path-input-path.spec.ts
```

C45 before and after the fix:

```
× [C45] (then titled [C1]) keeps the value when a navigation makes the kit input drop its own
   → expected '' to be '/srv' // Object.is equality
Tests  1 failed | 72 passed (73)
---
Tests  73 passed (73)
```

`validate_plan.py`: 0 errors, 0 warnings. `validate_checks.py`: 0 errors, 3 warnings (C32, C34 and C43 name
no test selector; they are scripts by design).

### Live scenario

Every step holds, with no console error: loading then root; enter, up, breadcrumb and create; "use this
folder" writes `/projeto/new one` and focuses browse; failed and empty folders; file mode writes
`wiki/index.md` and reopens in `wiki`; keyboard only, the focus is never on `body`; in the modal the first
Escape closes the list and the second the modal, from the list and from the plain input. Computed
`text-transform` is `none` on a row and on a segment. Fix round 1 repeated it.

### Frontend report

**Reference map**

- Target: `src/ui/harness/path-input/harness-path-input/` (new).
- Analog: `src/ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.html:28` (path row), `:88` (browser).
- Kit: `src/ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.html:24` (label), `:30` (input), `:43` (button); `src/ui/harness/modal/harness-modal/harness-modal.component.html:72` and `:83` (icon-only button with tooltip and icon).
- Tokens and classes: `src/ui/harness/workspaces/harness-new-workspace-dialog/theme.ts:66`, `:67`, `:69`, `:71`, `:74`; breadcrumb `src/ui/harness/shell/harness-breadcrumb/theme.ts:47`, `:48`, `:49`, `:52`.
- Rules: `workdocs/ai/project/instructions.md:18` (naming); `workdocs/ai/skills/harness-ui-components/SKILL.md:115` (utilities only); `workdocs/ai/skills/decaf-angular-component/SKILL.md:41` (theme); `workdocs/ai/skills/decaf-angular-styling/SKILL.md:65` (dark pairs).
- Gaps: no kit component browses paths; the breadcrumb component cannot show plain segments (`## Decision`).
- ai-memory: no project page in `gotchas/` or `_rules/`; the global `_rules/` hits were not opened.
- Skills: the repository skills were read (`decaf-angular-component` and `decaf-angular-consumer` in part), and the openings of `angular`, `vitest`, `accessibility-audit`, `playwright-cli` and `skt-code-documenter`. `typescript` and `frontend-design` were not read.

**Deviations from the analog:** icons instead of the text glyphs; the up button has its own name and tooltip
(the analog calls it "Browse folders"); long names are cut with the path in `title` instead of wrapping;
the folder-name input lines up with the list (the analog's hidden label pushes it 8 px).

**Checklist:** loading, empty, error and disabled states verified; accessible names, focus and keyboard
verified; targets at least 24 px verified (smallest: breadcrumb, 24 x 24); no overflow at 390 px verified;
light and dark verified; screen reader not checked; contrast ratios not measured (tokens and pairs of the
analog and breadcrumb).

**Screenshots:** `evidence/after-{closed-error-disabled,folder,file,loading,failed,empty,modal,analog}-{wide,390}-{light,dark}.png`.
New component, so there is no BEFORE.

**Kit findings:** BUG-21-12-2026-27 (kit input loses its value on navigation), BUG-21-12-2026-28 (the app
stylesheet hides the error border, so an invalid path input shows only the caller's message).

### Fix round 1

Review finding (Major): taking the field off the page erased the value the caller had bound. The kit
input drops its value when it is destroyed, and `syncText()` took that for its clear button.

| Commit | Content |
| --- | --- |
| `91949a1` | C46, failing: removal with `@if` and host destroy |
| `fe0cb7f` | the fix, the late create answer, the rewritten tests, README and BUG-21-12-2026-27 |

- One rule replaces the navigation case: `undefined` from the kit is never a text, so the kit gets its
  text back. Only `handleClear()`, a click listener in the capture phase, empties the text. The component
  no longer reads the router.
- A create answer that arrives after the user went to another folder clears the name and does not move the
  list.
- `[C16]` with two lists used two fixtures, and the second one took the first off the page: both fields are
  now in one host. `[C40]` with a closed modal was also held by the dialog comparison: it now uses a panel
  that takes its content off the page. Each guard was removed in turn, and exactly its own test failed.

```
× [C46] keeps the value when the caller removes the field
   → expected { path: '', log: [ '' ] } to deeply equal { path: '/srv/project', log: [] }
× [C46] keeps the value when its host is destroyed
   → expected { path: '', log: [ '' ] } to deeply equal { path: '/srv/project', log: [] }
Tests  2 failed | 73 passed (75)
--- after the fix
Tests  77 passed (77)
```

- Proofs: `check_proofs.py` 55 pass, 0 fail; unit 125 tests, regression 18 tests. Two earlier runs failed
  on half-done work of other tasks in the shared checkout (a type error in
  `src/ui/agent/components/chat-message/chat-message.component.spec.ts`, then the regression run) and passed
  when repeated.
- Live scenario: same results as before, no console error. New step: the field is hidden, shown again and
  cleared; the bound value stays `/projeto` until the clear button empties it.
- `DECISION FLAGGED FOR REVIEW: AC 27 "list the returned path" holds only while the user is still where the folder was created vs always listing it` - a late answer would pull the user out of the folder they chose.
- `DECISION FLAGGED FOR REVIEW: a late create failure still shows its message after the user moved vs dropping it` - otherwise the user would believe the folder exists.

### Fix round 2

Review finding: in a modal, Escape right after the clear button of the field closed the whole modal. The
kit removes the button while it has the focus, the focus falls to `body`, and the key no longer comes from
the dialog.

| Commit | Content |
| --- | --- |
| `b61a95e` | failing tests: C40 after the clear button, and two late-answer cases of C27 |
| `08386d5` | the fixes, README, AC 27 and the checks |

- `handleClear()` puts the focus on the input it cleared.
- A late create answer clears the name only when it is still the one that was sent, and lists the parent
  again when the user is back there.
- AC 27 now says what C27 proves. The orchestrator accepted it, reversible, pending the owner's
  confirmation.

```
× [C40] closes the list before the modal after the clear button of the field
   → expected <body>…(1)</body> to be <input type="text" …(10)></input> // Object.is equality
Tests  3 failed | 77 passed (80)
--- after the fix
Tests  80 passed (80)
```

- Proofs: `check_proofs.py` 55 pass, 0 fail, in a clean copy of `08386d5`. In the shared checkout they
  cannot pass now: `b9358be` (task of the files plugin) moved the files tab and left
  `src/ui/harness/public-api.ts` pointing to the old path, so nothing that imports `@harness/ui` compiles.
  Rerun them there when that task lands.
- Live, on a build of the same copy: `review-round1-clear-escape.js` gives `list: 0, dialog: 1` with no
  clear, mouse and keyboard; `scenario.js` gives the same results as round 1, with no console error.

### Documented symbols

`DcfHarnessPathInputComponent` and its members; `IHarnessPathInputTheme`, `harnessPathInputTheme`,
`IPathInputListing`, `IPathInputEntry`, `PathInputTarget`, `PathInputPickMode`; `IPathInputSegment`,
`normalizePath`, `joinPath`, `parentPath`, `isInsidePath`, `fencePath`, `openingPath`, `writtenPath`,
`pathSegments`.
