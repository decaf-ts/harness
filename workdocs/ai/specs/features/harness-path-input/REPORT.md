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
- implementer: not available
