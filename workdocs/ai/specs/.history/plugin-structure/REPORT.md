# Report: plugin structure

**Base commit:** 88a5f661afe0a196b63d8b4e9f0e4a9fb901960d

## Playbook

`refactoring`, as far as it fits: structure changes and behaviour does not.

- Pin: the specs and tests that exist, per plugin (`checks.md`, `Run` lines). In the slices that only add specs, the new specs are the pin.
- Subtraction list: empty. Nothing dead was found in what the slices touch; the renamed `index.ts` of browser and files is not kept.
- Equivalence proof: the pin before and after. No script is needed: S2 and S6 move bodies without changing them.

## Decision

One shape is obvious in each slice, so no fix proposals were written.

- DECISION FLAGGED FOR REVIEW: `digestJson` and `newMemoryId` leave `@decaf-ts/harness-memory/shared` and stay in the root and `/backend` vs keeping both names in `shared` with a SHA-256 written by hand - nobody in the repository imports them from `shared`, and hand-written hashing is code to maintain for no one.
- DECISION FLAGGED FOR REVIEW: `src/ui/index.ts` of browser and files is renamed to `public-api.ts` vs a second file that exports the first - two entries drift, and only three tsconfigs, one test and the READMEs name the old path.
- DECISION FLAGGED FOR REVIEW: the creator models go to `src/backend/models/`, one file each, with `@expose("never")` on the class and `@decaf-ts/for-nest` as an optional peer vs a call `expose("never")(Row)` in the bundle - the decorator is what browser, files, commands and hooks do on a backend model; both ways need the same line in the tests that simulate Nest.
- DECISION FLAGGED FOR REVIEW: `package-lock.json` gets the new optional peer by hand vs leaving it out of step until the next install - no install is allowed here, and `npm ci` compares the two files.
- DECISION FLAGGED FOR REVIEW: the orchestrator's reviewer replaces the Verifier and `check_proofs.py` of `spec-lean` vs running both - the script reads `.specs/`, which does not exist here, and the flow already has an independent reviewer.
- DECISION FLAGGED FOR REVIEW: `prompt-frontend.md` is not attached vs attaching it - no component, template, style or text changes; the owner forbids the browser, which is most of what it asks for.

Order: sequential, one plugin at a time, in the order of the handoff. Not in parallel: every slice edits `PENDING`, and the owner answers after each.

## Baseline gates

`evidence/BASELINE.md`. Two runs are red before any change and stay as they are: `core` exits 1 with 91 of 91 tests passing (3 unhandled errors
from `section.component.spec.ts`), and `usage plugin structure > C48`. No implementer measures the baseline again.

## Complexity

- Score: 7
- Justification: 75 checks in 12 slices, 17 new specs, 3 one-way doors, more than one agent; each slice alone is a 2 to 5, the widest being `providers` (5 components, 1,200 lines to read).

## Regression test

required: the specs of `checks.md`, one for each of the 17 components that have none, and `tests/unit/plugins/memory/identity.test.ts` for the
digest and the ids. They guard behaviour nothing guards at the level of the component today. For S6 to S8 the existing suites are the guard.

## Tokens

- planner: not available
- implementer workspaces: not available
- reviewer workspaces: not available
- implementer memory: not available
- reviewer memory: not available
- implementer skills: not available
- reviewer skills: not available
- implementer git: not available
- reviewer git: not available
- implementer core: not available
- reviewer core: not available
- implementer creator: not available
- reviewer creator: not available

- implementer browser: not available
- implementer files: not available
- reviewer browser: not available
- reviewer files: not available
- implementer commands: not available
- reviewer commands: not available
- implementer chat: not available
- reviewer chat: not available
- implementer providers: not available
- reviewer providers: not available
- implementer close: not available
- reviewer close: not available

## S1 - workspaces

### Implementer

Commits: `08ed9384` (owner approval in `plan.md`, `PLANNER-STATUS.md`), `43889f2b` (slice).

Files:
- `plugins/workspaces/AGENTS.md`: new, 33 lines.
- `plugins/workspaces/README.md`: removed the claim that this plugin contributes the Files tab (`plugins/files` does); "harness core" owner of registry and files API corrected to "outside it".
- `plugins/workspaces/src/backend/bundle.ts`: JSDoc of `workspacesBundle` corrected, no code change.
- `tests/unit/structure/plugin-structure.test.ts`: `workspaces` out of `PENDING`.

Proofs:
- C1: both shell proofs exit 0 (`C1a ok`, `C1c ok`); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones (1007 ms)`, `Tests: 111 passed, 111 total`.
- `tests/unit/structure/` with `tests/unit/plugins/workspaces`: `Tests: 1 failed, 299 passed, 300 total`; the failure is the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend `tsc` app and spec, `eslint plugins/workspaces tests/unit/structure`: exit 0.

No new spec, so no line was broken to see one red. Nothing in `src/ui/components/chat/` touched. `PARITY.md` searched for `workspaces`: the slice moves and renames nothing, nothing made stale.

Flagged:
- DECISION FLAGGED FOR REVIEW: `plugins/workspaces/src/backend/bundle.ts` (outside `Files to change`) got its JSDoc corrected vs leaving it and filing a ticket - the comment claimed a files inspector tab the bundle does not contribute, and the new guide would contradict it.

Bugs filed: none. Simpler: one entry less in `PENDING`. Documented symbols: `workspacesBundle`.

### Reviewer

**Verdict: APPROVED** (head `3c5d1393`, plus the documentation commit `bc13fdab`).

Checks, run at `3c5d1393`:

- C1: `workspaces` not in `PENDING`: ok; run struct: `✓ every plugin of the folder follows the rules, but for the pending ones`, 111/111; `AGENTS.md` present: ok.
- Build: root `tsc`, frontend `tsc` app and spec, `eslint` of the 11 plugins and tests of the line: exit 0.
- Pin: `tests/unit/structure/` with `tests/unit/plugins/workspaces`: 299/300, only the known `usage > C48`; `plugins/workspaces/src/ui` specs: 64/64.
- `plugin-rules.ts` and `plugins/voice` are the ones of the base; only the `workspaces` entry left `PENDING`.
- `AGENTS.md` read against bundle, controller, service, slots, plugin, shell, section helper and the approval check of the server: nothing invented.
- Can it fail: no new spec. With `plugins/workspaces/AGENTS.md` moved away, `plugin-structure.test.ts` went red (`workspaces: agents`, 1 failed of 95); put back.
- No sensitive data in the diff. `code-reviewer` scripts skipped: the slice changes 4 files; no score.

DOC FIXED: `plugins/workspaces/README.md:25` - the list of slots left out the composer microphone (`eslint plugins/workspaces` and root `tsc` rerun: exit 0).

Refusing findings: none.

Notes:

- `plugins/workspaces/package.json` still says "files inspector contributions" in `description` (and `board` in `keywords`); the plugin contributes neither. Same text at the base.

Flagged for the owner: the implementer's, JSDoc of `bundle.ts` corrected outside `Files to change`. Checked: the bundle contributes no Files tab, the new text is right.

## S2 - memory

### Implementer

Commits: `a6768b14` (pin: C3 against the old place), `1333e091` (move).

Structure that changed: `plugins/memory/src/shared` imports nothing from Node; `digestJson` and `newMemoryId` live in the backend.

Files:

- `plugins/memory/src/backend/helpers/identity.ts`: new; both functions, same bodies and JSDoc.
- `plugins/memory/src/backend/index.ts`: exports it.
- `backend/services/LayeredMemoryService.ts`, `MemorySkillLedgerService.ts`, `MemoryViewService.ts`, `backend/providers/local.ts`: import from `../helpers/identity`.
- `src/shared/defaults.ts`: both functions and the `node:crypto` import removed; JSDoc of the constants re-export corrected.
- `src/shared/constants.ts`: file comment corrected.
- `tests/unit/plugins/memory/identity.test.ts`: new; C3 and C4.
- `tests/unit/structure/plugin-structure.test.ts`: `memory` left `PENDING`.
- `plugins/memory/AGENTS.md`, `PARITY.md`: name the backend helpers.

Pin, on the base (before the move, C3 included):

```
Test Suites: 11 passed, 11 total
Tests:       61 passed, 61 total
```

After the move:

```
    ✓ C3 keeps the digest and the ids (2 ms)
    ✓ C4 exports both from the root and the backend, not from shared (1 ms)
    ✓ pins read grants to the View revision so later writes are not visible without recompiling (32 ms)
Test Suites: 11 passed, 11 total
Tests:       62 passed, 62 total
```

Checks:

- C2: `memory` not in `PENDING` (command exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones (1030 ms)`, 111/111.
- C3, C4, C5: the lines above.
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`; the one is the known `usage plugin structure > C48`.
- Build: root `tsc` exit 0; `tsc -p plugins/memory/tsconfig.json` exit 0; frontend `tsc` app and spec exit 0 (`rtk proxy ../../node_modules/.bin/tsc`, 6.0.3).
- `eslint plugins/memory/src tests/unit/plugins/memory tests/unit/structure`: exit 0. The `eslint` line of `checks.md` exits 1, only on files under build folders (`lib`, `dist`, `content`, `tools`); with those filtered out, 0 files with errors.

Can it fail: `export const digestJson = 1;` appended to `src/shared/defaults.ts` turns `C4 exports both from the root and the backend, not from shared` red (C3 too, the name clashes at the root); line removed after. The same line in `src/shared/constants.ts` leaves C4 green, as `shared/index` does not export it from there. No component spec in this slice.

Difficulties: `npx tsc` in `src/frontend` through the `rtk` wrapper answers `TS5103` on `ignoreDeprecations`; the local compiler passes.

Deviations: none. Flagged decisions: none beyond the planner's (the two names leave `shared`; `src/defaults.ts` stays as it is, so it no longer exports them either).

Note for the owner: the `eslint` line of `Build` now lints build output present in this folder; the line or the ignore list needs a look before `close`.

Bugs filed: none. Simpler: one entry less in `PENDING`; `shared` of memory is free of Node imports. Documented symbols: `digestJson`, `newMemoryId` (moved with their JSDoc), JSDoc of the constants re-export, comment of `constants.ts`.

### Reviewer

**Verdict: APPROVED** (head `37f2bbc4`, commits `a6768b14`, `1333e091`, `d83b5114`, `37f2bbc4`).

Checks, run at `37f2bbc4`:

- C2: `memory` not in `PENDING` (exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones`, 111/111.
- C3, C4, C5: run memory 11 suites, 62/62, the three lines `✓`.
- Pin: at `a6768b14` (detached, then back to the branch) 11 suites, 61/61, C3 and C5 green; green at the head.
- `tests/unit/structure/`: 284/285, only the known `usage > C48`.
- Build: root `tsc`, `tsc -p plugins/memory`, frontend `tsc` app and spec, full `eslint` line of `checks.md`: exit 0.
- Both function bodies and JSDoc are the removed ones; `shared/` and `ui/` of memory import nothing of Node; the four importers use `../helpers/identity`; root and `/backend` export both names, `/shared` neither; no other user of the names in the repository.
- `plugin-rules.ts` and `plugins/voice` are the ones of the base; only the `memory` entry left `PENDING` in this slice. `AGENTS.md` and `PARITY.md` name the new place. No new spec of a component.
- Can it fail: `.digest("hex")` changed to `.digest("base64")` in `helpers/identity.ts`; `C3 keeps the digest and the ids` went red (1 failed of 2); restored, `git status` clean of it.
- Sensitive data: manual scan of the added lines, nothing. No AI attribution in the commits. `code-reviewer` scripts: 100/100, Approve, 0 issues.

DOC FIXED: none.

Refusing findings: none.

Notes:

- The implementer's note that the `eslint` line of `Build` exits 1 on build folders did not reproduce: exit 0 at this head, in the folder as it is now.

Flagged for the owner: the planner's one, `digestJson` and `newMemoryId` leave `@decaf-ts/harness-memory/shared` (and `/ui`); root and `/backend` keep them.

## S3 - skills

### Implementer

Commits: `684a3bd2` (slice).

Files:

- `plugins/skills/src/ui/components/preferences/preferences.component.spec.ts`: new; C7 to C11, the form mounted alone over a fake transport.
- `plugins/skills/src/ui/components/preferences/README.md`: it spoke of an Update button; now says it saves on each change, and names the spec.
- `tests/unit/structure/plugin-structure.test.ts`: `skills` left `PENDING`.

Checks:

- C6: `skills` not in `PENDING` (command exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones (996 ms)`, 111/111.
- C7 to C11, run skills (`Test Files 3 passed (3)`, `Tests 16 passed (16)`):

```
✓ preferences.component.spec.ts > DcfHarnessSkillsPreferencesComponent > C7 draws what is stored and sends nothing unchanged
✓ preferences.component.spec.ts > DcfHarnessSkillsPreferencesComponent > C8 keeps the names switched off meanwhile
✓ preferences.component.spec.ts > DcfHarnessSkillsPreferencesComponent > C9 sends an invalid field with its saved value
✓ preferences.component.spec.ts > DcfHarnessSkillsPreferencesComponent > C10 reads again on retry
✓ preferences.component.spec.ts > DcfHarnessSkillsPreferencesComponent > C11 sends a refused save again on retry
```

- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`; the one is the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend `tsc` app and spec, the `eslint` line of `checks.md`: exit 0.

Can it fail: in `preferences.component.ts`, `if (control.invalid) values[key] = this.saved[key];` changed to `if (control.invalid) continue;` turns `C9 sends an invalid field with its saved value` red (1 failed, 15 passed; `expected "vi.fn()" to be called 1 times, but got 2 times`). Restored; `git diff` of the component is empty.

Stderr of the run, not failures: Angular's "disabled attribute with a reactive form directive" notice (the layout spec prints it too) and three `NG0953` in C11. A stack trace puts the `NG0953` in the library toast (`DcfToastComponent.present`/`dismiss` called by `NgxToast`), which keeps a toast host that outlived its `TestBed`; not in this component. No bug filed: the application has one injector.

Deviations: none. Flagged decisions: none. Bugs filed: none. `PARITY.md` searched for the skills preferences: the slice adds a spec only, nothing stale. Simpler: one entry less in `PENDING`. Documented symbols: none new (module comment of the spec).

### Reviewer

**Verdict: APPROVED** (head `02d5c4ca`, commits `684a3bd2`, `02d5c4ca`).

Checks, run at `02d5c4ca`:

- C6: `skills` not in `PENDING` (exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones`, 111/111.
- C7 to C11: run skills 3 files, 16/16, the five lines `✓` (baseline 11, plus the 5 new).
- Pin: the suites that existed (list, layout) are green; `tests/unit/structure/` 284/285, only the known `usage > C48`.
- Build: root `tsc`, frontend `tsc` app and spec, full `eslint` line of `checks.md`: exit 0.
- Each test against its criterion (AC 7 to 11): asserts the written values, types into the fields and presses the Retry button.
- `git diff 88a5f661..HEAD` of `plugins/skills`: the spec and the README, no component. `plugin-rules.ts` and `plugins/voice` are the ones of the base; only the `skills` entry left `PENDING` in this slice. README matches the component.
- Can it fail: the "nothing changed" guard of `commit` disabled turned C7 red (and C9), 2 failed of 16; a save merging the loaded `excludedSkills` instead of the server's turned C8 red, 1 failed of 16. Both restored, component clean.
- Sensitive data: manual scan of the added lines, nothing. No AI attribution in the commits. `code-reviewer` scripts skipped: the slice changes 3 files of code and README; no score.

DOC FIXED: none.

Refusing findings: none.

Notes:

- The `settle` helper of the spec waits eight macrotask turns, where `decaf-angular-testing` asks for `vi.waitFor` on a condition; it guards the "nothing sent" assertions, and C7 did go red with the guard broken.
- The three `NG0953` on stderr are not failures; the component declares no output, so it does not emit them.

Flagged for the owner: none.

## S4 - git

### Implementer

Commits: `e16a56cd` (slice).

Files:
- `plugins/git/src/ui/components/commit-rows/commit-rows.component.spec.ts`: new; C13 to C15, the component mounted alone over its inputs with the real `en.json` texts.
- `plugins/git/src/ui/components/session/session.component.spec.ts`: new; C16 to C18, the component mounted alone over its inputs with the real `en.json` texts.
- `plugins/git/src/ui/components/commit-rows/README.md`, `plugins/git/src/ui/components/session/README.md`: `Spec` line points to each component spec.
- `tests/unit/structure/plugin-structure.test.ts`: `git` left `PENDING`.

Checks:

- C12: `git` not in `PENDING` (command exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones (996 ms)`, `Tests: 111 passed, 111 total`.
- C13 to C18, run git (`Test Files 11 passed (11)`, `Tests 73 passed (73)`):

```
✓ commit-rows.component.spec.ts > DcfHarnessGitCommitRowsComponent > C13 lists the commits and emits the one pressed
✓ commit-rows.component.spec.ts > DcfHarnessGitCommitRowsComponent > C14 names the refs
✓ commit-rows.component.spec.ts > DcfHarnessGitCommitRowsComponent > C15 gives every row the same rails and an age
✓ session.component.spec.ts > DcfHarnessGitSessionComponent > C16 groups the operations by file with their size
✓ session.component.spec.ts > DcfHarnessGitSessionComponent > C17 filters by kind
✓ session.component.spec.ts > DcfHarnessGitSessionComponent > C18 tells its states apart and emits the operation pressed
```

- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`; the one is the known `usage plugin structure > C48`.
- Build: root `tsc` exit 0; frontend `tsc` app and spec exit 0 (local `../../node_modules/.bin/tsc`, 6.0.3); the `eslint` line of `checks.md` with `./node_modules/.bin/eslint`: exit 0 (the `npx eslint` run printed a proxy summary `201 errors`; the binary on the same paths reports none). `eslint plugins/git/src tests/unit/structure/plugin-structure.test.ts`: No issues found, exit 0.

Can it fail (component file put back cleaned after each; `git diff` of both components empty before the commit):
- C13: `[attr.aria-pressed]="selected() === row.entry.hashFull"` changed to `"true"` in `commit-rows.component.html` → C13 red (`expected 'true' to be 'false'`), 1 failed of 3.
- C14: `.filter((ref) => ref !== "HEAD")` changed to `.filter(() => true)` in `commit-rows.component.ts` → C14 red (`expected '…HEAD author…' not to contain 'HEAD'`), 1 failed of 3.
- C15: `width: Math.max(28, laneX(row.laneCount) + 2)` changed to `width: 28` in `commit-rows.component.ts` → C15 red (`expected 28 to be greater than 28`), 1 failed of 3.
- C16: `if (op.kind === "read" || op.isError) return undefined;` changed to `if (op.kind === "read") return undefined;` in `session.component.ts` → C16 red (`expected 'Editerror13 Bjust now' not to match`), 1 failed of 3.
- C17: `[ariaPressed]="filter() === entry.value"` changed to `"false"` in `session.component.html` → C17 red (`expected 'false' to be 'true'`), 1 failed of 3.
- C18: `harness.git.session.filterEmpty` changed to `harness.git.session.empty` in `session.component.html` → C18 red (the filter text became the empty text), 1 failed of 3.

Deviations: none. Flagged decisions: none. `PARITY.md` searched for `commit-rows`, `components/session`, `DcfHarnessGitCommitRows`, `DcfHarnessGitSession`: the slice adds specs and README lines only, nothing stale. `plugins/git/AGENTS.md` Tests section already says Angular specs live beside their source; nothing stale. Simpler: one entry less in `PENDING`; the commit rows and the session side are guarded on their own. Documented symbols: module JSDoc of both spec files; no component comment changed.

### Reviewer

**Verdict: APPROVED** (head `2f69a87c`, commits `e16a56cd`, `2f69a87c`).

Checks, run at `2f69a87c`:

- C12: `git` not in `PENDING` (exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones`, 111/111.
- C13 to C18: run git 11 files, 73/73 (baseline 67, plus the 6 new); the six titles `✓` in the two new specs.
- Pin: the suites that existed are green at the head; `tests/unit/structure/`: 284/285, only the known `usage > C48`.
- Build: root `tsc`, frontend `tsc` app and spec, full `eslint` line of `checks.md`: exit 0.
- Each test against its criterion (AC 13 to 18): asserts the written values and presses the row, the filter and the pick control; real `en.json` texts.
- `git diff 88a5f661..HEAD -- plugins/git`: only the two specs and the two README `Spec` lines, no component changed. `plugin-rules.ts` and `plugins/voice` are the ones of the base; only the `git` entry left `PENDING` in this slice. No AI attribution in the commits.
- Can it fail: `[attr.aria-label]="label() || null"` changed to `"null"` in `commit-rows.component.html` → C13 red (1 failed of 3); `bytes < 1024` changed to `bytes < 4096` in `session.component.ts` → C16 red (`expected 'Edit2048 Bjust now' to contain '2.0 KB'`, 1 failed of 3). Both restored, components clean.
- Sensitive data: manual scan of the added lines, nothing. `code-reviewer` scripts skipped: the slice changes 5 files of specs, READMEs and the table; no score.

DOC FIXED: none.

Refusing findings: none.

Notes:

- `mount` of `commit-rows.component.spec.ts` calls `TestBed.resetTestingModule()` without destroying the previous fixture first (`session.component.spec.ts` does); harmless here, both afterEach and within-suite remounts pass.
- `2f69a87c` also carries the two skills `STATUS-*` files, left uncommitted by the skills slice; documentation only.

Flagged for the owner: none.

## S5 - core

### Implementer

Commits: `d226c085` (slice).

Files:
- `plugins/core/src/ui/components/settings/form/form.component.spec.ts`: new; C20 to C22, the form drawn by the renderer as the settings pages do, over a model of the spec.
- `plugins/core/src/ui/components/settings/preview/preview.component.spec.ts`: new; C23 and C24, the preview mounted alone, one mount for each way of closing.
- `plugins/core/src/ui/components/settings/form/README.md`, `.../preview/README.md`: the proof lines name the specs.
- `tests/unit/structure/plugin-structure.test.ts`: `core` left `PENDING`.

Checks:

- C19: `core` not in `PENDING` (command exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones (1033 ms)`, `Tests: 111 passed, 111 total`.
- C20 to C24, run core: `Test Files 20 passed (20)`, `Tests 96 passed (96)`, `Errors 3 errors`, exit 1. The 3 errors are the known ones, all from `section.component.spec.ts`.

```
✓preview/preview.component.spec.ts > DcfHarnessSettingsPreviewComponent > C23 shows the source as text 62ms
✓preview/preview.component.spec.ts > DcfHarnessSettingsPreviewComponent > C24 closes in three ways 37ms
✓form/form.component.spec.ts > DcfHarnessSettingsFormComponent > C20 says when a value is ready 86ms
✓form/form.component.spec.ts > DcfHarnessSettingsFormComponent > C21 keeps its button without autosave 27ms
✓form/form.component.spec.ts > DcfHarnessSettingsFormComponent > C22 draws the fields asked for, behind their gate 17ms
```

- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`; the one is the known `usage plugin structure > C48`.
- Build: root `tsc` 0, frontend `tsc` app 0 and spec 0, the `eslint` line of `checks.md` 0.

Can it fail (component put back after each; no component file in the diff):
- C20: `event.target instanceof HTMLInputElement` changed to `true` in `form.component.ts` → C20 red.
- C21: `if (this.autosave()) this.commitEvent.emit();` changed to `this.commitEvent.emit();` in `form.component.ts` → C21 red.
- C22: `[gate]="gate() ?? ''"` changed to `[gate]="''"` in `form.component.html` → C22 red. A first mutation (`return fields` to `return false` in `form.component.ts`) printed no test result and is not counted.
- C23: `>{{ content() }}</pre>` changed to `[innerHTML]="content()"></pre>` in `preview.component.html` → C23 red.
- C24: `(openChange)="closed.emit()"` removed from `preview.component.html` → C24 red.

Deviations: none. Flagged decisions: none. Bugs filed: none. The run of the form specs prints the Angular forms warning about the `disabled` attribute on stderr; no test or component was changed for it. `PARITY.md` searched for `form.component`, `preview.component`, `settings/form`, `settings/preview`: nothing stale. `plugins/core/AGENTS.md` Tests section already says specs live beside the components. Simpler: one entry less in `PENDING`; the two components every settings page uses are guarded on their own. Documented symbols: module JSDoc of both spec files; no component comment changed.

### Reviewer

Verdict: APPROVED (first round). Reviewed `d226c085` and `da1dcefa`.

- C19: command exit 0; struct 111/111.
- C20 to C24: run core 96/96, `Test Files 20 passed (20)`, each named test green; exit 1 from the 3 known unhandled errors, all from `section.component.spec.ts`.
- `tests/unit/structure/`: 284/285, only the known `usage plugin structure > C48`. `tsc` (root, app, spec) and the `eslint` line: 0.
- Scope: `plugin-rules.ts` and `plugins/voice` unchanged since the base, only the `core` entry left `PENDING`, no component changed. No sensitive data.
- `code-reviewer` scripts: 90/100, approve.
- Can it fail, each restored with `git checkout`, none on the lines the implementer broke:
  - `form.component.ts`, `fields` filter dropped: C22 red (`length of 2 but got 3`).
  - `form.component.html`, `(keydown.enter)` removed: C20 red (`expected 1 to be 2`).
  - `preview.component.html`, `[description]="path()"` removed: C23 red.
  - `preview.component.html`, `(clickEvent)="closed.emit()"` removed: C24 red (`called 0 times`).

Refusing findings: none. Flagged decisions: none.

Notes: C20 stands for "leaving the field" with a synthetic `change` event, which is what a browser fires when an edited field is left.

## S6 - creator

### Implementer

Commits: `08078af7` (slice).

Files (under `plugins/creator/` unless said):
- `src/backend/models/CreatorRequest.ts` (`git mv` of `src/backend/console/models.ts`), `src/backend/models/CreatorAuditEvent.ts` (split out of it): one model per file, each with `@expose("never")`; table names, columns and field order unchanged.
- `src/backend/bundle.ts`, `src/backend/console/CreatorPipelineService.ts`, `src/backend/console/index.ts`: new import paths; the barrel still exports both.
- `tests/unit/creator-console-bundle`, `tests/integration/creator-wp6`, `creator-wp6-integrity`, `creator-console-pipeline`: import paths.
- `tests/unit/creator-bundle`, `creator-console-bundle`, `tests/integration/creator-unlock`, `creator-console-pipeline`: `jest.mock` of `@decaf-ts/for-nest`, because each simulates only part of `@nestjs/common`.
- `package.json` and root `package-lock.json` (entry `plugins/creator`): `@decaf-ts/for-nest` `^1.2.0` as optional peer. No install.
- `tests/unit/structure/plugin-structure.test.ts`: `creator` and its comment left `PENDING`.

Pin: the existing creator suites (C26 to C28); no new spec, so no separate pin commit and no break-to-red proof. Equivalence: the same suites, `Tests: 8 skipped, 131 passed, 139 total`, as in `evidence/BASELINE.md`.

Checks:

- C25: command exit 0; run struct: `✓ every plugin of the folder follows the rules, but for the pending ones (1017 ms)`, `Tests: 111 passed, 111 total`.
- Run creator: `Test Suites: 14 passed, 14 total`.
- C26: `✓ mounts the requests controller, models, and pipeline when registerModel is exposed (8 ms)`
- C27: `✓ keeps CreatorRequest and CreatorAuditEvent off the generated CRUD routes (2 ms)`. This test simulates `expose`, so it guards the map of `module.ts`; the decorator itself is guarded statically by the structure rule `backend-expose` (C25).
- C28: `✓ drives install request -> plan -> build -> approve -> apply -> rollback end to end (367 ms)`
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`, the known `usage plugin structure > C48`. `creator-scaffold`: `3 failed, 16 passed`, the three known ones.
- Build: `tsc` of `plugins/creator`, root `tsc`, frontend `tsc` app and spec, the `eslint` line of `checks.md`: all 0.

Deviations: none. Flagged decisions: none beyond the planner's (models to `src/backend/models/`, `package-lock.json` edited by hand). Bugs filed: none. `PARITY.md` and the plugin `*.md` searched for `console/models`: no hit; the README line on the generated routes is still true. Simpler: one entry less in `PENDING`; each model declares itself off the generated routes. Documented symbols: `CreatorRequest`, `CreatorAuditEvent` (the `expose` sentence).

### Reviewer

**APPROVED**, head `e3ade884`, slice `08078af7`. No refusing finding.

- C25: `creator` out of `PENDING`; struct 111/111.
- C26 to C28: the three named tests green; creator 14 suites, 131 passed, 8 skipped (baseline).
- Build: root, app, spec and creator `tsc` 0; `eslint plugins/creator tests/unit/structure` 0.
- `tests/unit` structure and creator: 4 failures, all known (usage `C48`, 3 of `creator-scaffold`).
- `plugin-rules.ts` and `plugins/voice` equal to `88a5f661`; no other `PENDING` entry changed.
- Table names, columns, order and keys of both models unchanged in the diff; `expose` from `@decaf-ts/for-nest` (1.2.0 installed); `package.json` and lock agree; the four new mocks are only in suites that simulate Nest; the map of `module.ts` still has both; no tracked file outside `workdocs` names `console/models`.
- Broke: removed `@expose("never")` from `CreatorAuditEvent`; `structure/plugin-structure` failed (`backend-expose`, 1 of 95); restored. No new spec in this slice.
- `code-reviewer` scripts: Approve, 100/100, 0 issues. Manual scan: no sensitive data.

Notes: `for-nest` is an optional peer but imported statically by the models, so the bundle needs it to load (planner's choice, as `plugins/commands`). The suites that mock `expose` do not exercise the real decorator; `creator-wp6` suites load it unmocked and pass.

Flagged decisions for the owner: the planner's two for this slice (models in `src/backend/models/` with `@expose("never")`; `package-lock.json` edited by hand).

## S7 - browser

### Implementer

Commit `2894e4c9` (product).

What changed: `plugins/browser/src/ui/index.ts` renamed to `public-api.ts`, content untouched (it already exported both components; no `index.ts` left). The `ui` path in `src/frontend/tsconfig.json`, `tsconfig.spec.json` and `src/app/plugins/tsconfig.browser-app.json`. `tests/unit/plugins/browser/structure.test.ts`: tree, export rule and its message, synthetic sources of `[C67]`. `tests/unit/structure/plugin-structure.test.ts`: `browser` left `PENDING`. `package.json` unchanged (`./ui` serves the `shared` build).

`PARITY.md`, `plugins/browser/README.md`: searched for the old entry, nothing names it, not changed.

Pin: the existing suites; a rename, so no new spec, no separate pin commit, no break-to-red proof. Equivalence: the moved file is 100% identical (`git show -M` 0 lines) and the suites pass over it.

Proofs:

- C29: `browser` out of `PENDING` (grep exit 0); struct `✓ every plugin of the folder follows the rules, but for the pending ones`, `Tests: 111 passed, 111 total`.
- C30: `✓ [C67] keeps the agreed tree and reports what does not match it`, `Tests: 12 passed, 12 total`; `sources["ui/public-api.ts"]` present.
- C31: `git grep plugins/browser/src/ui/index` outside `workdocs/ai`: no match; Run browser `Test Files 12 passed (12)`, `chrome-install.component.spec.ts` green.
- Run outside: `Test Files 6 passed (6)`.
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`, the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend app, spec and browser-app `tsc`, `eslint` (line of `checks.md` plus `tests/unit/plugins/browser`): all 0.

Flagged decisions: none. Bugs filed: none. Documented symbols: none (no symbol added or changed). Simpler: one entry name across plugins, one pending row less.

### Reviewer

**Verdict: APPROVED** (head `ba1f3ae7`, slice `2894e4c9`). No refusing finding.

- C29: `browser` out of `PENDING` (exit 0); run struct: `✓ every plugin of the folder follows the rules, but for the pending ones`, 111/111.
- C30: `✓ [C67] keeps the agreed tree and reports what does not match it`, 12/12; `sources["ui/public-api.ts"]` present.
- C31: no tracked file outside `workdocs/ai` names `plugins/browser/src/ui/index`; run browser 12 files, 89/89, `chrome-install.component.spec.ts` included.
- Run outside: 6 files, 125/125. `tests/unit/structure/`: 284/285, only the known `usage > C48`.
- Pin: no pin commit; the existing suites give the counts of `BASELINE.md` (struct 111, browsertree 12, browser 89, outside 125).
- Build: root `tsc`, frontend `tsc` app, spec and browser-app, `eslint` (line of `checks.md` plus `tests/unit/plugins/browser`): all 0.
- Diff: `index.ts` renamed to `public-api.ts` at 100% similarity, so the exports are the ones before; no `index.ts` left; three tsconfigs and the plugin test follow. `plugin-rules.ts` and `plugins/voice` equal to `88a5f661`; only the `browser` entry left `PENDING`.
- Can it fail (no new spec): the `chrome-install` export removed from `public-api.ts`; `[C67]` and `every plugin of the folder follows the rules` went red (2 failed of 97); restored with `git checkout`.
- Sensitive data: manual scan of the diff, nothing. No AI attribution in the slice commits. `code-reviewer` scripts: 100/100, Approve, 0 issues.

DOC FIXED: none.

Refusing findings: none. Notes: none. Flagged decisions for the owner: the planner's one for this slice (`index.ts` renamed to `public-api.ts`, no second entry).

## S8 - files

### Implementer

Commit `502f2b4a` (product).

What changed:

- `plugins/files/src/ui/index.ts` renamed to `public-api.ts` (no `index.ts` left); one export added, `DcfHarnessFileFrameComponent`; the module summary names the document frame.
- `src/frontend/tsconfig.json`, `tsconfig.spec.json`, `src/app/plugins/tsconfig.browser-app.json`: the `ui` path.
- `plugins/files/README.md` (Angular surface: new file name and the frame) and `src/ui/components/tab/README.md`: the file name.
- `tests/unit/structure/plugin-structure.test.ts`: `files` left `PENDING`.

`PARITY.md`: searched, its files entry already names the frame and no `index.ts`; not changed.

Pin: the existing suites; a rename and one export, so no new spec and no separate pin commit.

Proofs:

- C32: `files` out of `PENDING` (exit 0); struct `✓ every plugin of the folder follows the rules, but for the pending ones`, `Tests: 111 passed, 111 total`.
- C33: `git grep plugins/files/src/ui/index` outside `workdocs/ai`: no match (exit 0).
- C34: run files `Test Files 18 passed (18)`, `Tests 108 passed (108)`, `tab.component.spec.ts` green.
- Run outside: `Test Files 6 passed (6)`, `Tests 125 passed (125)`.
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`, the known `usage plugin structure > C48`. `tests/unit/plugins/plugin-ui-exports`: 6/6.
- Build: root `tsc`, frontend app, spec and browser-app `tsc`, `eslint` (line of `checks.md`): all 0.
- Can it fail: the frame export line removed from `public-api.ts`, `every plugin of the folder follows the rules` red (`DcfHarnessFileFrameComponent: export it from src/ui/public-api.ts`, 1 failed, 94 passed); restored.

Flagged decisions: none. Bugs filed: none. Documented symbols: the `harness-files/ui` module comment (the frame class already had its header). Simpler: one entry name across plugins, one pending row less.

### Reviewer

**Verdict: APPROVED** (head `dc23e164`, slice `502f2b4a`). No refusing finding.

- C32: `files` out of `PENDING` (exit 0); run struct `✓ every plugin of the folder follows the rules, but for the pending ones`, 111/111.
- C33: no tracked file outside `workdocs/ai` names `plugins/files/src/ui/index` (exit 0).
- C34: run files 18 files, 108/108, `tab.component.spec.ts` green.
- Run outside: 6 files, 125/125. `tests/unit/structure/` with `plugin-ui-exports`: 290/291, only the known `usage > C48`.
- Pin: no pin commit; the existing suites give the counts of `BASELINE.md` (struct 111, files 108, outside 125).
- Build: root `tsc`, frontend `tsc` app, spec and browser-app, `eslint` (line of `checks.md`): all 0.
- Diff: `index.ts` renamed to `public-api.ts`, the exports are the ones before plus `DcfHarnessFileFrameComponent`; three tsconfigs and two READMEs follow; no component source changed. `plugin-rules.ts` and `plugins/voice` equal to `88a5f661`; only the `files` entry left `PENDING`. Every slice commit since the base is accounted for.
- Can it fail (no new spec): the `DcfHarnessFileEditorComponent` export removed from `public-api.ts`, the structure test went red (`editor.component.ts:89 ... export it from src/ui/public-api.ts`, 1 failed, 110 passed); restored with `git checkout`.
- Sensitive data: manual scan of the diff, nothing. No AI attribution in the slice commits. `code-reviewer` scripts: 100/100, Approve, 0 issues.

DOC FIXED: workdocs/ai/specs/features/plugin-structure/REPORT.md - the S8 section was appended a second time after S12; merged into its place.

Refusing findings: none. Notes: none. Flagged decisions for the owner: the planner's one for this slice (`index.ts` renamed to `public-api.ts`, no second entry).

## S9 - commands

### Implementer

Commit `1e86bca3` (product).

What changed:

- `plugins/commands/src/ui/public-api.ts`: exports `DcfHarnessCommandsFormComponent` and `DcfHarnessCommandsImportComponent`.
- New specs beside `form`, `import` and `list`: each mounts its component alone, over the real `DcfHarnessCommandsService` and a fake transport.
- The three component READMEs: the "Spec" line.
- `tests/unit/structure/plugin-structure.test.ts`: `commands` left `PENDING`.

No component, template or layout source changed; `CommandsLayoutModel.ts` untouched. `PARITY.md` searched (`harness-commands`, `commands/src/ui`): nothing stale. The Tests section of the plugin `AGENTS.md` already covers the specs of `src/ui`.

Proofs:

- C35: `commands` out of `PENDING` (`C35-ok`); struct `✓ every plugin of the folder follows the rules, but for the pending ones`, `Tests: 111 passed, 111 total`.
- C36 to C44: run commands `Test Files 4 passed (4)`, `Tests 20 passed (20)`, with `✓ C36 opens empty and cancels`, `✓ C37 refuses a field until it changes`, `✓ C38 deletes only what was confirmed`, `✓ C39 lists the programs closed`, `✓ C40 selects what can be imported`, `✓ C41 imports as a link and reports`, `✓ C42 tells its states apart`, `✓ C43 offers what each row can do`, `✓ C44 deletes a link and says why it failed`.
- Run outside: `Test Files 6 passed (6)`, `Tests 125 passed (125)`.
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`, the known `usage plugin structure > C48`. `plugin-ui-exports` with `tests/unit/plugins/commands/`: 23/23.
- Build: root `tsc`, frontend app and spec `tsc`, `eslint` (line of `checks.md`): all 0.
- Can it fail, three lines broken in one run and put back with `git checkout` (3 failed, 6 passed): `form.component.html` `(clickEvent)="state.remove(confirmDelete)"` replaced, C38 red; `import.component.html` `[disabled]="!candidate.importable"` set to `false`, C40 red; `list.component.html` `[disabled]` of the row delete set to `false`, C43 red.

Flagged decisions: none. Bugs filed: none. Documented symbols: none new (the two exported classes already had their headers; each spec has its module header). Simpler: one pending row less. The run of commands prints one `NG0953` from the existing `CommandsLayoutModel.spec.ts` ("lists another scope..."), not from the new specs.

### Reviewer

## S10 - chat

### Implementer

Commits `60203518` (product), `a421994e` (fix round 1).

What changed:

- Fix round 1: C55 passed with the reply guard of the template removed. It now also mounts a mark with `preview: ''`, asserts the card holds only the title and no `[data-slot="preview-text"]`. With `@if (true)` and `{{ item.preview || item.title }}` in `navigation.component.html`: `Test Files 1 failed | 43 passed (44)`, `AssertionError: expected 'Unanswered questionUnanswered question' to be 'Unanswered question'`; restored: `Test Files 44 passed (44)`, `✓ C55 keeps the card while the mark is pointed at or focused`; `tests/unit/structure/` `Tests: 1 failed, 284 passed, 285 total` (known usage C48); 3 `tsc` and `eslint plugins/chat tests/unit/structure` 0.
- New specs beside `at-file-picker`, `markdown`, `mic-button` and `navigation`: each mounts its component alone.
- The four component READMEs: a "Spec" line.
- `tests/unit/structure/plugin-structure.test.ts`: `chat` left `PENDING`.
- `workdocs/ai/artifacts/`: `BUG-24-12-2026-01` and `BUG-24-12-2026-02`.

No component, template, parser or layout source changed. `components/chat/README.md` and `theme.ts` untouched. `PARITY.md` searched (`harness-chat`, `chat/src/ui`): only specs added, nothing stale. The Tests section of the plugin `AGENTS.md` already covers the specs of `src/ui`.

Proofs:

- C45: `chat` out of `PENDING`; struct `✓ every plugin of the folder follows the rules, but for the pending ones`, `Tests: 111 passed, 111 total`.
- C46 to C55: run chat `Test Files 44 passed (44)`, `Tests 665 passed (665)`, with `✓ C46 keeps the active row inside the list`, `✓ C47 emits one terminal event after the leave, and navigates folders only`, `✓ C48 tells its states apart`, `✓ C49 draws each block as its element`, `✓ C50 draws an unsafe target as text and opens only http links in a new tab`, `✓ C51 keeps an open fence as code and draws one caret on streaming text`, `✓ C52 stays focusable and silent while disabled, its default`, `✓ C53 toggles once for each click, reflects recording and takes the label`, `✓ C54 emits the message of the pressed mark, marks the active one and draws nothing when empty`, `✓ C55 keeps the card while the mark is pointed at or focused`.
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`, the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend app and spec `tsc`, `eslint` (line of `checks.md`): all 0.
- Can it fail, four lines broken in one run and put back with `git checkout` (`Tests 4 failed | 661 passed (665)`): `at-file-picker.component.ts` clamp of `safeActiveIndex` reduced to `Math.max(this.activeIndex(), 0)`, C46 red; `markdown.component.html` `[attr.target]` always `_blank`, C50 red; `mic-button.component.ts` `toggleEvent.emit()` doubled, C53 red; `navigation.component.ts` `handleBlur` clearing focus and hover, C55 red.

Flagged decisions:

- DECISION FLAGGED FOR REVIEW: C47 asserts `navigateActive` and that nothing more is emitted after a click, and asserts nothing about the double click, vs pinning that a double click does not navigate - it is a bug (`BUG-24-12-2026-01`, confirmed with the full event sequence: `pick` 1, `navigate` 0), and the queue forbids a test that fixes it in place.
- DECISION FLAGGED FOR REVIEW: the navigation JSDoc says the marks appear from two messages on, while the template draws them from one; C54 pins none (no `nav`) and two, vs changing either - the host already decides with `showTurnRail` (`items > turnRailThreshold`, `chat.component.ts:360`), so only the JSDoc of the class is inaccurate and no source was to change.
- DECISION FLAGGED FOR REVIEW: the four READMEs got a "Spec" line although `## Files to change` does not list them, vs leaving them - the playbook asks for the READMEs the spec makes stale, as in the commands slice.

Bugs filed: `BUG-24-12-2026-01` (double click on a folder never navigates), `BUG-24-12-2026-02` (markdown link ends at the first `)`). Documented symbols: none new (each spec has its module header). Simpler: one pending row less.

### Reviewer

Verdict: **CHANGES REQUESTED** (head `45ca49e8`, one documentation commit after it: `4d482542`).

Checks:

- C45: passes; struct `Tests: 111 passed, 111 total`. C46 to C54: pass; run chat `Test Files 44 passed (44)`, `Tests 665 passed (665)`. C55: runs green, but does not prove its "no reply, no reply text" example (below).
- Build: root `tsc`, frontend app and spec `tsc`, `eslint` (line of `checks.md`): all 0 (run through `rtk proxy`; the rtk wrapper picks another binary and prints false errors).
- `tests/unit/structure/`: 1 failed, 284 passed (known `usage plugin structure > C48`).
- `chat` left `PENDING`, no other entry changed; `plugin-rules.ts` and `plugins/voice` as in the base; no component source in the slice diff; `components/chat/README.md` and `theme.ts` untouched.
- `code-reviewer` scripts: 80/100, approve with suggestions (only non-null assertions in specs). No sensitive data.

Broken lines (all restored with `git checkout`): `at-file-picker` loading branch off, C48 red; `markdown` `[attr.start]="1"`, C49 red; `mic-button` `disabled = input(false)`, C52 red; `navigation` `aria-current` always `true`, C54 red.

Refusing finding:

- `navigation.component.spec.ts`, C55: no item has an empty `preview`, so "no reply, no reply text" (checks.md C55; the README says the card then shows only the title) is not asserted. Proof: in `navigation.component.html` changed `@if (item.preview) {` to `@if (true) {` and `{{ item.preview }}` to `{{ item.preview || item.title }}`, then run chat: `Test Files 44 passed (44)`, `Tests 665 passed (665)`. Required: C55 red. Fix: in C55, point at a mark whose `preview` is `''` and assert the card has the title and no `[data-slot="preview-text"]`.

Notes:

- DOC FIXED: `plugins/chat/src/ui/components/navigation/navigation.component.ts:35` - the class comment said the marks need two items; the host decides.
- `BUG-24-12-2026-01` and `-02` filed and not fixed, as the slice requires.

Flagged decisions for the owner: the three of the implementer stand (C47 pins nothing about double click; navigation draws from one mark; READMEs outside the file list). The second is now settled in the comment.

Round 2: **APPROVED**, head `c8213ca4` (fix `a421994e`; incremental diff `4d482542..c8213ca4`: the C55 spec, this report, `checks.md`).

- C55: green; run chat `Test Files 44 passed (44)`, `Tests 665 passed (665)`.
- Can it fail, in `navigation.component.html`, restored with `git checkout`: `@if (true) {` alone, C55 red (`expected <p …> to be null`); with `{{ item.preview || item.title }}` too, C55 red (`expected 'Unanswered questionUnanswered question' to be 'Unanswered question'`).
- `tests/unit/structure/`: 1 failed, 284 passed (known `usage plugin structure > C48`). Root, app and spec `tsc`, `eslint plugins/chat tests/unit/structure`: 0.
- `plugins/voice` and `plugin-rules.ts` as in the base; no component source changed. No sensitive data.

Refusing findings: none. Notes: none new. Flagged decisions: those of round 1 stand.

## S11 - providers

### Implementer

Commit: `51d65462` (`DECAF-895 test(providers): spec of the list, pane, models, accordion and quota, export them and leave the pending table`); this report and `checks.md` in the next one, with the two `STATUS-chat-*.md` of the slice before.

Files:

- `plugins/providers/src/ui/public-api.ts`: exports the list, models, pane, accordion and quota components.
- Specs (new): `src/ui/components/{list,pane,models}/*.component.spec.ts`, `src/cli/ui/components/{accordion,quota}/*.component.spec.ts`.
- README of the five components: "Spec" line. `plugins/providers/AGENTS.md`: Tests names the specs.
- `tests/unit/structure/plugin-structure.test.ts`: `providers` left `PENDING` (both rules). No rule changed.

No component source, template, style or text changed.

Checks:

- C56: `providers` not in `PENDING` (`grep -cE '^  providers:'` gives 0); struct `✓ every plugin of the folder follows the rules, but for the pending ones`, `Tests: 111 passed, 111 total`.
- C57 to C71 (`--reporters=verbose`, the five new specs, `Tests  15 passed (15)`):
  - `list.component.spec.ts > ... > C57 tells its states apart`, `C58 moves with the keyboard`, `C59 saves on the way out`
  - `pane.component.spec.ts > ... > C60 renames in place`, `C61 removes only what was confirmed`, `C62 reports the save and the program`
  - `models.component.spec.ts > ... > C63 searches a long list`, `C64 refuses what the window cannot save`, `C65 adds what the provider lists`, `C66 only fetches and switches for a program`
  - `accordion.component.spec.ts > ... > C67 opens one row at a time`, `C68 tells its states apart and saves on the way out`
  - `quota.component.spec.ts > ... > C69 creates a profile`, `C70 saves a token without showing it`, `C71 tells its states apart`
- Run providers: `Test Files  10 passed (10)`, `Tests  83 passed (83)` (baseline 68 plus 15), three runs.
- Run outside: `Test Files  6 passed (6)`, `Tests  125 passed (125)`.
- `tests/unit/structure/` with `plugin-ui-exports`: 290 passed, 1 failed (known `usage plugin structure > C48`).
- Build: root `tsc`, frontend app and spec `tsc`, `eslint` (line of `checks.md`): 0 (through `rtk proxy`).

Can it fail (one line broken in each component, one run, restored with `git checkout`; `Tests  6 failed | 77 passed (83)`):

| Line broken | Red |
| --- | --- |
| `list.component.html`: `[tabIndex]="0"` | C58 |
| `pane.component.ts` `endRename`: `save &&` removed | C60 |
| `models.component.ts`: `SEARCH_FROM = 7` | C63 |
| `accordion.component.ts` `toggle`: `this.state.select(id)` | C67 (and `CliLayoutModel.spec.ts`, "keeps one row open") |
| `quota.component.ts` `create`: name not trimmed | C69 |

Difficulty: in C68 a value typed right after the form showed its stored values was overwritten by a late render; the spec waits for the fixture to settle before typing, as `CliLayoutModel.spec.ts` does. In C59 the list is mounted alone, so the form of the section is a plain `FormGroup` handed to the service by `attach`, which is what the form handler does.

`PARITY.md` searched (`providers/src/ui`, `providers/src/cli/ui`, `harness-providers/ui`, `DcfHarnessProviders`): only specs and exports added, nothing stale.

DECISION FLAGGED FOR REVIEW: the five READMEs and `AGENTS.md` got the spec mention vs leaving them - all are in `## Files to change` except the wording, and the playbook asks for what the spec makes stale.

Bugs filed: none. Documented symbols: none new (each spec has its module header). Simpler: one pending entry less; `PENDING` holds only `voice`.

Fix round 1 (finding on C71): commit `e67662b0`, spec only.

- `quota.component.spec.ts`: the `stale` answer has one window and the test asserts its `cli-quota-row`; a signed out CLI (the `get` of the transport) shows `quotaSignIn` and no row.
- C71: `✓ quota.component.spec.ts C71 tells its states apart` in Run providers, `Test Files  10 passed (10)`, `Tests  83 passed (83)`.
- Red, one line of `quota.component.html` broken at a time, restored with `git checkout`: `&& !usage()?.stale` on the rows -> C71 `expected  to have a length of 1 but got +0`; `quotaSignIn` text replaced by `BROKEN` -> C71 `expected 'BROKEN' to be 'Sign in to see the quota.'` (and `CliLayoutModel.spec.ts` C55).
- Gates: struct 111/111; `tsc -p tsconfig.spec.json` 0; `eslint plugins/providers` 0. The other gates were not re-run: the only change is this spec.
- Flagged decisions: none. Bugs filed: none. Documented symbols: none new. Tokens: not available.

### Reviewer

Verdict: **CHANGES REQUESTED** (round 1), diff `2cba3d38..87256691`.

Checks run at the head:

- Run providers: 10 files, 83/83. Struct 111/111. `unit/structure` with `plugin-ui-exports`: 290 passed, 1 failed (known usage C48). Run outside: 125/125.
- Build: root `tsc`, frontend app and spec `tsc`, `eslint`: 0.
- `providers` left `PENDING` (only `voice`), no other entry touched; `plugin-rules.ts` and `plugins/voice` equal the base; no component source in the diff.
- C56 to C70 assert their criteria. C71 does not (below).
- Docs (READMEs, `AGENTS.md`) match the code.

Can it fail (one line broken in each component, one run: 5 failed, 13 passed of 18; restored):

| Line broken | Red |
| --- | --- |
| `list.component.ts`: `discardDraft()` removed | C59 |
| `pane.component.ts`: `escapeHtml(title)` removed | C61 |
| `models.component.ts`: `enabled: true` on added models | C65 |
| `accordion.component.ts`: `commitForm()` on destroy removed | C68 |
| `quota.component.ts`: token not cleared | C70 |

Refusing finding:

1. `quota.component.spec.ts` C71 does not assert two examples of AC 71.
   - `stale` must give the windows with a note; every answer of the spec has `windows: []`. Broke `quota.component.html` to
     `@if (view.installed && view.signedIn && !usage()?.stale)` and ran Run providers: `Test Files 10 passed (10)`, `Tests 83 passed (83)`. Required: C71 red.
   - Signed out must ask to sign in (`quotaSignIn`); no case of the spec has `view.signedIn: false` (it asserts only the profile row). Replaced the
     `quotaSignIn` text by `BROKEN`: C71 stays green; only `CliLayoutModel.spec.ts` C55 goes red. Required: C71 red.
   - Fix: give the `stale` answer one window and assert its `cli-quota-row`; add a signed-out CLI and assert `text.quotaSignIn`.

Notes:

- `review_report_generator.py`: BLOCK 55/100, one "critical" `hardcoded_secrets` in `quota.component.spec.ts:105-112`. It is the literal placeholder of the token test, not a credential. The owner may list it in `secret-allowlist.md`.
- C61 stands in for the confirmation window by replacing `confirmRemoval`.
- The other medium items of the scripts are non-null assertions in specs.

DECISION FLAGGED FOR REVIEW: the scripts' secret hit is a note vs a refusal - the value is an invented placeholder, and the review prompt's criterion is a token that looks like a real one.

## S12 - the end of the queue

### Implementer

Proof only, at head `544bec55`. No product file, spec or test changed.

Commits: the report commit of this slice (`REPORT.md`, `checks.md`, the two `STATUS-providers-*.md`).

Checks:

- C72: the `PENDING` shell proof exit 0 (only `voice`); run struct `✓ every plugin of the folder follows the rules, but for the pending ones`, `Tests: 111 passed, 111 total`.
- C73: `git diff --quiet 88a5f661 -- tests/unit/structure/plugin-rules.ts` exit 0.
- C74: `git diff --quiet 88a5f661 -- plugins/voice` exit 0.
- C75: run outside `Test Files 6 passed (6)`, `Tests 125 passed (125)`, with tests of `places.spec.ts`, `plugin-settings.registry.spec.ts` and `main.component.spec.ts`.
- `tests/unit/structure/`: `Tests: 1 failed, 284 passed, 285 total`, the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend app and spec `tsc`, `eslint` (line of `checks.md`): all exit 0.

No new spec, so no line was broken. Flagged decisions: none. Bugs filed: none. Documented symbols: none (no code changed).

Left as found: under this section, the `### Reviewer` text holds two reviews of earlier slices (commands, head `891723de`, while the S9 `### Reviewer` is empty; providers round 2). Sections of other roles are not moved. `evidence/FIX-chat.md` and `evidence/FIX-providers.md` stay untracked: the dispatch asks to commit the `STATUS-*.md` files only.

### Reviewer

Verdict: **APPROVED**, head `891723de` (product `1e86bca3`).

Checks:

- C35: `commands` out of `PENDING` (`C35-ok`); struct 111/111, `every plugin of the folder follows the rules` green. No other entry changed; `plugin-rules.ts` and `plugins/voice` have no diff from `88a5f661`.
- C36 to C44: run commands 4 files, 20/20 (11 of the baseline plus 9 new).
- Run outside: 6 files, 125/125.
- `tests/unit/structure/` with `plugins/commands/` and `plugin-ui-exports`: 307/308, the one red is the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend app and spec `tsc`, eslint: 0 (run through `rtk proxy`; the `rtk` wrapper alone gives a false `TS5103` and lints `lib/`).
- Each new test against its criterion: values and examples asserted, controls pressed. No component, template or layout source in the diff; `CommandsLayoutModel.ts` untouched. READMEs, `AGENTS.md` and `PARITY.md` right. No sensitive data. No bug filed, none found.
- `code-reviewer` scripts: 85/100, 0 critical, 0 high.

Can it fail (lines other than the report's; restored with `git checkout`, `git status` clean of them):

- `form.component.html` Cancel `state.form.set(null)` replaced: C36 red (`expected <div …> to be null`).
- `import.component.html` link mode sent as `'copy'`: C41 red (`called once with arguments`).
- `list.component.ts` `confirmDelete(false)`: C44 red (`called once with arguments: [ true ]`).

Refusing findings: none. Flagged decisions: none.

Notes:

- C38 and C44 stand in for the confirmation window by replacing the component's `confirmDelete`; the real helper is exercised only by `CommandsLayoutModel.spec.ts`.

#### Round 2

Verdict: **APPROVED**, incremental diff `87256691..418b315e` (`quota.component.spec.ts`, `REPORT.md`, `checks.md`).

- Run providers: 10 files, 83/83. Struct 111/111. Run outside: 6 files passed. Build (root `tsc`, frontend app and spec `tsc`; `eslint plugins/providers tests/unit/structure`): 0.
- `PENDING` holds only `voice`; `plugin-rules.ts` and `plugins/voice` equal the base; no component source in the diff.
- The two breaks of the round 1 finding, run again on `quota.component.html`: `&& !usage()?.stale` on the rows -> C71 red (`length of 1 but got +0`); `quotaSignIn` as `BROKEN` -> C71 and C55 red.
- Two other breaks: rows ignore `view.signedIn` -> C71 red (`to be null`); stale note off -> C71 red (`expected '' to be 'This is the last quota read.'`). Restored, tree as before.
- The round 1 finding is closed. Refusing findings: none. Quality scripts skipped (diff of 3 files); manual sensitive-data scan: nothing.
- Not re-run: `unit/structure` as a whole (spec-only change).
- Flagged for the owner, unchanged: the scripts' secret hit of round 1 (invented placeholder) is a note, not a refusal.
- Tokens: not available.

#### S12 review

Verdict: **APPROVED**, head `c38e43a9`, diff `88a5f661..HEAD`.

Checks:

- C72: passes (`PENDING` holds only `voice`); struct 111/111.
- C73: `plugin-rules.ts` equals the base. C74: `plugins/voice` equals the base, nothing uncommitted there.
- C75: run outside 6 files, 125/125.
- Every slice run at the final head: skills, git, browser, files, commands, chat, providers pass; core 96/96, exit 1 with the 3 known unhandled errors, all from `section.component.spec.ts`; creator 131 passed, 8 skipped.
- `unit/structure` with `plugins/memory`, `plugin-ui-exports`, `plugins/commands` and the browser structure, docs and texts: 375/376, the red is the known `usage plugin structure > C48`.
- Build: root `tsc`, frontend app and spec `tsc`, `eslint` (line of `checks.md`): 0.
- No tracked file outside `workdocs` names `plugins/{browser,files}/src/ui/index` or `console/models`. Product diff matches `## Changes underneath` and `## Landing` of the plan.
- Can it fail: S12 adds no spec, so no line was broken.

Refusing findings: none.

Notes:

- `code-reviewer` scripts over the whole range: BLOCK 0/100. The one "critical" is the literal placeholder of the token test in `quota.component.spec.ts`; the rest are non-null assertions in specs. No sensitive data found by reading the added lines.
- The `### Reviewer` of S9 is empty: the commands review and providers round 2 sit under S12 `### Reviewer`.
- `evidence/FIX-chat.md` and `FIX-providers.md` remain untracked (both slices were approved in a later round).

Flagged for the owner:

- DECISION FLAGGED FOR REVIEW: the scripts' secret hit is a note vs a refusal - the value is an invented placeholder; the owner may list it in `secret-allowlist.md`.
- The flagged decisions of the earlier slices stand. Bugs open from the queue: `BUG-24-12-2026-01` and `-02`.
- Tokens: not available.
