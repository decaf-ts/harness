# Harness path input checks

Build: npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .; npx eslint --no-error-on-unmatched-pattern src/ui/harness/path-input src/ui/harness/public-api.ts
Run unit: NO_COLOR=1 npm run test:frontend -- '../ui/harness/path-input/**/*.spec.ts'
Run regression: NO_COLOR=1 npm run test:frontend -- '../ui/harness/workspaces/harness-new-workspace-dialog/*.spec.ts'
Plan: workdocs/ai/specs/features/harness-path-input/plan.md

46 checks in 5 slices · 2 one-way doors · 0 open, of which 0 block

Test titles start with the check id: `it('[C1] ...')`. C1 to C31 are criteria 1 to 31 of the plan.

## Checks

### S1 - Input and opening the list

**C1** - Typing in the text input sets `value` to the typed text and emits `valueChange` with it (AC 1)
Proof: run unit | ✓ [C1]

**C2** - `label`, `placeholder`, `required`, `error`, `ariaDescribedBy` and `disabled` reach the `ngx-decaf-label` / `ngx-decaf-input`, and the browse button carries the translation of `harness.pathInput.browse` (AC 2)
Proof: run unit | ✓ [C2]

**C3** - With `disabled` the browse button is disabled, the list does not open and `listEntries` gets 0 calls (AC 3)
Proof: run unit | ✓ [C3]

**C4** - Browse calls `listEntries` once: `' /srv/a '` gives `'/srv/a'`, `''` with `startDir` `/w` gives `'/w'`, both empty gives no argument; with `target` `file`, `/projeto/docs/leia.md` gives `/projeto/docs`, `/leia.md` gives `/`, `/projeto/docs/` stays, and `docs/leia.md` with `startDir` `/w` gives `/w/docs` (AC 4)
Proof: run unit | ✓ [C4]

**C5** - Browse on an open list closes it with 0 further `listEntries` calls (AC 5)
Proof: run unit | ✓ [C5]

**C6** - While a listing is pending an element with `role="status"` shows `harness.pathInput.loading` (AC 6)
Proof: run unit | ✓ [C6]

**C7** - A failed latest listing shows its message in `role="alert"`; the up button and breadcrumb still list, also when the first listing failed (the header then shows the requested path) (AC 7)
Proof: run unit | ✓ [C7]

**C8** - A listing with no entry the `target` shows renders `harness.pathInput.empty` in `role="status"` (AC 8)
Proof: run unit | ✓ [C8]

**C9** - Enter `a`, then `b` before `a` answers, with `a` answering last: the list shows `b`'s entries and path (AC 9)
Proof: run unit | ✓ [C9]

**C30** - The 8 `harness.pathInput.*` keys are non-empty strings in both `en.json` and `pt.json` (AC 30)
Proof: `node -e "for(const l of ['en','pt']){const m=require('./src/frontend/src/assets/i18n/'+l+'.json').harness.pathInput;for(const k of ['browse','loading','empty','up','useFolder','newFolder','createFolder','chooseOnDisk'])if(!m||typeof m[k]!=='string'||!m[k].trim())throw new Error(l+' harness.pathInput.'+k)}"`

**C36** - The component exposes the `IDecafComponent` surface (`className`, `uid`, `locale`, `refreshing`, `enableDarkMode`) and its host toggles the dark palette class with `NgxMediaService`, not when `enableDarkMode` is `false`
Proof: run unit | ✓ [C36]

**C37** - A listing, create or host-chooser result that arrives after the component is destroyed changes nothing, and a listing or create result that arrives after the list closed does not reopen it or call `listEntries`
Proof: run unit | ✓ [C37]

**C38** - With `pickMode` `relative` and `startDir` `/w`, opening with `value` `docs/wiki` lists `/w/docs/wiki` (AC 4 with AC 22)
Proof: run unit | ✓ [C38]

**C44** - A failed listing keeps the last good path and rows, and "use this folder" and create stay disabled until a listing succeeds
Proof: run unit | ✓ [C44]

**C45** - A router navigation that starts while the field is on screen, the first one of the application included, leaves the value, the shown text and the typed folder name unchanged and emits nothing (AC 1, found in the live walk)
Proof: run unit | ✓ [C45]

**C46** - Removing the field from the page or destroying its host leaves the value of the caller unchanged and emits nothing; shown again, the field has its text (AC 1, review round 1)
Proof: run unit | ✓ [C46]

### S2 - Navigating folders

**C10** - A click on a directory row lists the joined path and leaves `value` unchanged: `/srv/` + `a` gives `/srv/a`, `/` + `a` gives `/a`, `/srv` + `a b` gives `/srv/a b` (AC 10)
Proof: run unit | ✓ [C10]

**C11** - Entry names render exactly as the source returns them: the text is unchanged and the computed `text-transform` is `none` on rows and breadcrumb segments (AC 11)
Proof: run unit | ✓ [C11]
Proof: walk - on the probe page read `getComputedStyle(...).textTransform` as `none` on the button of a row and of a breadcrumb segment

**C12** - Up lists the parent: `/srv/a/b` gives `/srv/a`, `/srv` gives `/` (AC 12)
Proof: run unit | ✓ [C12]

**C13** - Up is disabled when the listed path is `/`, is empty, or equals `startDir` (AC 13)
Proof: run unit | ✓ [C13]

**C14** - With `startDir` `/w` no action calls `listEntries` with a path outside it: a typed `/etc`, `/work` or `/w/../etc` lists `/w`, and up and breadcrumb stop at `/w` (AC 14)
Proof: run unit | ✓ [C14]

**C15** - The breadcrumb has one segment per path level: listed `/srv/a/b`, a click on `a` lists `/srv/a`; with `startDir` `/srv/a` the segment `srv` is plain text, not a control (AC 15)
Proof: run unit | ✓ [C15]

**C16** - Escape with the list open closes it, sets `defaultPrevented` and leaves `value` unchanged; with the list closed the event stays untouched (AC 16)
Proof: run unit | ✓ [C16]

**C39** - Focus is never lost: after a listing replaces or disables the focused control it is inside the list, and after the list closes by a choice or Escape it is on the browse button
Proof: run unit | ✓ [C39]

**C40** - Inside an open `DcfHarnessModalComponent`, with focus in the list or in another field of the modal, the first Escape closes only the list and the second closes the modal, also right after the clear button of the field (AC 16)
Proof: run unit | ✓ [C40]

### S3 - Choosing a folder or a file

**C17** - `target` `folder` shows only `directory` entries and the button `harness.pathInput.useFolder` (AC 17)
Proof: run unit | ✓ [C17]

**C18** - "Use this folder" sets `value` to the listed path in `pickMode`, emits `valueChange` once and closes the list (AC 18)
Proof: run unit | ✓ [C18]

**C19** - `target` `file` shows directories first, then files, each in source order, and no "use this folder" button (AC 19)
Proof: run unit | ✓ [C19]

**C20** - A click on a file row sets `value` to the joined path in `pickMode`, emits `valueChange` once and closes the list (AC 20)
Proof: run unit | ✓ [C20]

**C21** - An entry of type `other` shows in neither target (AC 21)
Proof: run unit | ✓ [C21]

**C22** - With `startDir` `/w`, `relative` writes `docs/wiki` for `/w/docs/wiki` and `''` for `/w`; `absolute` writes `/w/docs/wiki` (AC 22)
Proof: run unit | ✓ [C22]

**C23** - `relative` without `startDir` writes the absolute path (AC 23)
Proof: run unit | ✓ [C23]

**C24** - Each row has a `title` with the path it would write, in both pick modes (AC 24)
Proof: run unit | ✓ [C24]

### S4 - Creating a folder and the host chooser

**C25** - With `createFolder` the folder-name input and the create button render with their translated labels; without it neither renders (AC 25)
Proof: run unit | ✓ [C25]

**C26** - The create button is disabled for a blank name and while a create is pending (AC 26)
Proof: run unit | ✓ [C26]

**C27** - Create calls `createFolder(listedPath, trimmedName)` once, clears the name and lists the returned path, or the listed path when the source returns `''`; an answer that arrives after the user went to another folder does not move the list nor erase a name typed since, and refreshes the parent when the user is back there (AC 27)
Proof: run unit | ✓ [C27]

**C28** - A failed create shows its message in `role="alert"` and keeps the typed name (AC 28)
Proof: run unit | ✓ [C28]

**C29** - With `pickPath` the button `harness.pathInput.chooseOnDisk` renders: a resolved path is written in `pickMode` and emitted, `null` leaves `value` unchanged, a rejection hides the button for good (AC 29)
Proof: run unit | ✓ [C29]

**C41** - `relative` with a host-chosen path outside `startDir` writes the absolute path, never a `../` path
Proof: run unit | ✓ [C41]

**C42** - `HarnessUiApi.workspacePickerList` and `workspacePickerCreate` bind to `listEntries` and `createFolder` without a cast and drive the list (door 2)
Proof: run unit | ✓ [C42]

### S5 - Structure, regression and live page

**C31** - Every colour utility in `theme.ts` is a `var(--dcf-harness-*)` token or has its `dark:` pair in the same string (AC 31)
Proof: run unit | ✓ [C31]

**C32** - `src/ui/harness/path-input/` holds exactly the 8 files of the target tree, none missing and none extra (door 1)
Proof: `python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/harness/path-input'); want=set('harness-path-input/README.md harness-path-input/harness-path-input.component.html harness-path-input/harness-path-input.component.scss harness-path-input/harness-path-input.component.spec.ts harness-path-input/harness-path-input.component.ts harness-path-input/path-input-path.spec.ts harness-path-input/path-input-path.ts harness-path-input/theme.ts'.split()); got={p.relative_to(r).as_posix() for p in r.rglob('*') if p.is_file()}; sys.exit(0 if want==got else 'STRUCTURE MISMATCH missing=%s extra=%s' % (sorted(want-got), sorted(got-want)))"`

**C33** - The component has the door 1 class name and selector, `@Dynamic()`, `OnPush`, `templateUrl`, `styleUrl`, a typed theme and `public-api.ts` exports of the class and of the door 2 types, with no `styles:`, `style=`, `dsw-`, hex or rgb colour, or `src/frontend` import (doors 1 and 2)
Proof: `python3 -c "import pathlib,re,sys; r=pathlib.Path('src/ui/harness/path-input/harness-path-input'); t=lambda p:(r/p).read_text(); m=t('harness-path-input.component.ts'); h=t('theme.ts'); a=pathlib.Path('src/ui/harness/public-api.ts').read_text(); need=[(m,k) for k in ('export class DcfHarnessPathInputComponent','ngx-decaf-harness-path-input','@Dynamic()','ChangeDetectionStrategy.OnPush','templateUrl:','styleUrl:')]+[(h,k) for k in ('export interface IHarnessPathInputTheme','as const satisfies IHarnessPathInputTheme','export interface IPathInputListing')]+[(a,k) for k in ('export { DcfHarnessPathInputComponent } from','./path-input/harness-path-input/harness-path-input.component','IPathInputListing','./path-input/harness-path-input/theme')]; bad=['missing '+k for c,k in need if k not in c]; rx=re.compile(r'\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|src/frontend|harness-ui-testing|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\('); bad+=[p.name+': '+x.group(0) for p in r.rglob('*') if p.suffix in ('.ts','.html','.scss') and not p.name.endswith('.spec.ts') for x in [rx.search(p.read_text())] if x]; sys.exit('CONVENTION MISMATCH '+repr(bad) if bad else 0)"`

**C34** - The official runner selects both new spec files without a filter (`angular.json`) and names them when it runs them (`tsconfig.spec.json`)
Proof: `(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) | grep -cE 'harness-path-input/(harness-path-input\.component|path-input-path)\.spec\.ts' | grep -qx 2`
Proof: run unit | ✓ harness-path-input/harness-path-input.component.spec.ts
Proof: run unit | ✓ harness-path-input/path-input-path.spec.ts

**C35** - `harness-new-workspace-dialog`, whose inline browser this component mirrors, keeps its behaviour (regression, 18 tests)
Proof: run regression | ✓ browses folders: lists directories, goes in and up, uses one and creates one
Proof: run regression | ✓ shows a browser alert when listing fails
Proof: run regression | ✓ closes on Escape, closing the folder browser first when it is open

**C43** - The component compiles with strict AOT templates in a caller and the live scenario holds in a real browser
Proof: `cd src/frontend && npx ng build harness-client --browser ../../workdocs/ai/specs/features/harness-path-input/evidence/probe/main.ts --ts-config ../../workdocs/ai/specs/features/harness-path-input/evidence/probe/tsconfig.json --output-path ../../dist/harness-path-input-probe`
Proof: walk - run the live scenario of `IMPLEMENTER-PROMPT.md` on the probe page

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1 inputs (13) | `value` C1 · `target` C17 · `pickMode` C22 · `startDir` C14 · `label` C2 · `placeholder` C2 · `required` C2 · `error` C2 · `ariaDescribedBy` C2 · `disabled` C3 · `listEntries` C4 · `createFolder` C27 · `pickPath` C29 | - |
| door 1 output (1) | `valueChange` C1 | - |
| door 2 sources (3) | `listEntries` C42 · `createFolder` C42 · `pickPath` C29 | - |
| entry type by target (6) | folder/directory C17 · folder/file C17 · folder/other C21 · file/directory C19 · file/file C19 · file/other C21 | - |
| opening path, AC 4 (7 examples) | trimmed value C4 · `startDir` C4 · no argument C4 · file in a folder C4 · file at the root C4 · value ending in `/` C4 · relative file C4 | - |
| typed value against `startDir` (4) | outside C14 · sibling prefix `/work` C14 · `..` segment C14 · relative C38 | - |
| path join, AC 10 (3 examples) | `/srv/` + `a` C10 · `/` + `a` C10 · `/srv` + `a b` C10 | - |
| parent path, AC 12 (2 examples) | `/srv/a/b` C12 · `/srv` C12 | - |
| up disabled, AC 13 (3) | `/` C13 · empty C13 · `startDir` C13 | - |
| breadcrumb, AC 15 (2 examples) | inside segment C15 · segment above `startDir` C15 | - |
| written value, AC 22 (3 examples) | relative child C22 · relative root C22 · absolute C22 | - |
| host chooser results (3) | path C29 · `null` C29 · rejection C29 | - |
| state edges (12) | open C4 · listed C10 · failed C7 · enter folder C10 · up C12 · breadcrumb C15 · folder created C27 · use this folder C18 · pick a file C20 · Escape C16 · browse closes C5 · leave Failed by up or breadcrumb C7 | - |
| i18n keys by locale (16) | en browse C30 · en loading C30 · en empty C30 · en up C30 · en useFolder C30 · en newFolder C30 · en createFolder C30 · en chooseOnDisk C30 · pt browse C30 · pt loading C30 · pt empty C30 · pt up C30 · pt useFolder C30 · pt newFolder C30 · pt createFolder C30 · pt chooseOnDisk C30 | - |

## Swept

- validation: C14, C26
- failure modes: C7, C28, C44
- idempotency: C26
- authorization: existing - the source owns access (`src/core/workspace/WorkspaceDirectoryPicker.ts`, `assertAllowedPath`); the `startDir` fence is a UI limit
- concurrency: C9, C27, C37
- data lifecycle: C37, C38, C45, C46
- dependency failure: C7, C28, C29
- state transitions: C5, C16, C39, C40
- observability: n/a - no logging requirement for a presentational component

## Handoff

- **Settled mid-build:** AC 4 in file mode, 2026-12-21, relayed by the orchestrator - owner, asked whether reopening with a file already chosen should open the list in that file's folder: "sim, na pasta dele"
- **Dispatched:** none
- **Boundary:** C1-C9, C30, C36-C38, C44 closed at `7434242`; C10-C16, C39, C40 at `28b3019`; C17-C24 at `124b732`; C25-C29, C41, C42 at `ed68bb7`; C31-C35, C43, C45 at `7558bef`; C46 and the late answer of C27 at `fe0cb7f`; the clear button of C40 and the rest of C27 at the fix of review round 2
- **Abandoned:** none
- **Walked:** C11 and C43 on the probe page (`evidence/probe`, script `evidence/scenario.js`), Chromium, 2026-12-21: the five steps of the live scenario, from the browse button of each field and from the modal
