# Workspace files tab parity — U8 final report

**Base HEAD:** `35ee4937` (U8 implementation), live fixes at `80016db6`. Branch `spec/terminal-plugin-owned-ui`, in place; nothing pushed. U1-U7 were delivered in `b9358be` and `de0cdb8d` and are recorded in `CLIENT-REPORT.md`.

## What was built (U8)

- **Right panel host contract:** `workspaceId`, `workspacePath` and `defaultEditor` are forwarded to right-panel entries only when named in `hostInputs`; `RightPanelEntry.shortcut` drives document-level `Mod+P` (`Ctrl+P`/`Meta+P`, no Shift/Alt) which prevents print and calls the existing `requestRightPanelEntry(id, { focusRequest })` signal; the root shell opens the right region or narrow drawer. `files.panel` registers `shortcut: "Mod+P"`. No second signal was added.
- **Chat receiver:** root `DcfHarnessComposerInsertService` (`src/ui/harness/workspaces/composer-insert.service.ts`) carries the last insertion request (`{ id, text }`); `addReference(path)` wraps `@path `; `app.config.ts` provides `WORKSPACE_FILES_CHAT` with `useExisting` of the service; `HarnessWorkspaceChatComponent` calls `composer.insertAtCursor` once per request. Chat template, session strip and `workspace.service.ts` were not changed.
- **Lifecycle / disabled plugin:** C37 (width 0 keeps state and holds no stream; showing relists and reopens one stream), C38 (workspace switch aborts requests/stream, clears state, ignores late answers; `null` shows pick-a-workspace and sends nothing; destroy closes stream and revokes object URLs) and C40 (`files/changes` 404 while list 200 marks plugin disabled, stops reconnect and hides search/Show in folder/Add to chat/Download/Save as... while tree/file view keep working) are covered by component specs; duplicate `return` removed.
- **Docs:** `plugins/files/AGENTS.md`, `plugins/files/README.md`, component README, `src/ui/harness/README.md`, right-panel README, root `AGENTS.md`, `PARITY.md` files section; `workdocs/ai/specs/STATE.md` AD-060..AD-065; `checks.md` `Run fe` path corrected to `../../../plugins/...`, Handoff walk/close updated; `REPORT.md` U8 section added; `proofs.md` generated.
- **Live walk fixes:** fixed the files-tab host not filling the right-panel tabpanel (body height 0) and the context menu fixed child rendering below the viewport; C21 now guards the fixed menu wrapper coordinates.

## Commits

| Commit | Subject |
| --- | --- |
| `35ee4937` | `DECAF-895 feat(files): U8 host contract, lifecycle checks and docs` |
| `80016db6` | `DECAF-895 fix(files): fill files tab host and position context menu` |

(Earlier client lane: `b9358be` move, `de0cdb8d` U1-U7 implementation.) Evidence, final report and doc closure are in the final docs commit.

## Proofs (verbatim result)

`PATH="$PWD/node_modules/.bin:$PATH" python3 /home/demerson/development/saaskit/utils/ai/skills/spec-lean/scripts/check_proofs.py workspace-files-tab-parity` at `80016db6`:

```text
**HEAD**: 80016db6
**Tree**: dirty - neighbour-lane uncommitted files (tests/unit/core/skills, commands-parity, hooks-parity and others)
**Shell**: /bin/sh
**Result**: 51 pass, 0 fail
```

All 45 checks passed their proofs, including C35-C38, C40-C41, C43 and walk C42; Build (5 `tsc` + `eslint`) passed. `Run fe`: 5 files / 42 tests; `Run host`: 6 files / 55 tests; `Run unit`: 18 suites / 81 tests; `Run standards`: 8 suites / 47 tests; `Run structure`: `STRUCTURE OK`. The `PATH` prefix is required in this environment because `/bin/sh -c npx tsc` otherwise resolves global TypeScript 5.8.3, which rejects the repository's `ignoreDeprecations: "6.0"`; local `tsc` 6.0.3 passes all five commands.

## Live walk C42

Scratch copy of HEAD at `80016db6` in `/tmp/claude-1000/s/495706334736/scratchpad/files-live.0CqZwL` (deleted after the walk with `node_modules/.bin/rimraf`, servers stopped by PID; `node_modules` and `src/frontend/node_modules` linked with `ln -sfn`), own ports `46311` (API) and `46312` (Angular dev server), isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`, mock LLM, scratch workspace, plugins `@decaf-ts/harness-files` + `@decaf-ts/harness-open-with` (restarted with open-with only for the disabled phase). Scripts `evidence/live-enabled.cjs` / `live-disabled.cjs`; results `live-enabled-results.json` / `live-disabled-results.json` both `FAILURES []`; logs are gitignored (`*.log`) but results are committed.

- Step 1: Files launcher opens tree; root rows folders first, no dot-files.
- Step 2: live file in expanded `src` appeared in 278 ms; file created in collapsed `docs` changed no rows.
- Step 3: search `app` 2 results; disabling `node_modules` in settings -> 5 results including `node_modules/pkg/app-helper.js`; Escape restored tree.
- Step 4: at 320 px file view hides tree and toggle brings it back; at 640 px tree sits beside file.
- Step 5: file menu items present; Show in folder 201; Open in Visual Studio Code 201; Copy path `Path copied` + clipboard absolute path; Add to chat turned `hello world` into `hello @src/app.ts world`; Download suggested `app.ts`.
- Step 6: Files -> Terminal -> Files kept search text `live`, file `src/live-new.ts` and search results after closing the file.
- Step 7: closing region + Ctrl+P prevented print (`defaultPrevented: true`), opened the region, one active Files tab, focused search field; at 390 px the drawer opened; same result in dark.
- Step 8: server restarted without files plugin: list/read 200 and tree/file view work; only `files/changes` 404; search control, Show in folder, Add to chat, Download and Save as... absent; Open, Open in app and Copy path remain.

Screenshots (`evidence/after-*.png`, 60 files) cover tree, search, settings, file menu, folder menu, file view, empty folder, empty search, error file view, Ctrl+P and disabled plugin at 320 px, 640 px and 390 px drawer, light and dark. Reviewed visually; no dsh screenshots exist, so appearance was checked against cited CSS values.

## Deviations / flagged decisions

- `requestRightPanelEntry` is the single request signal reused for Mod+P; `RightPanelEntry.shortcut` selects the entry; no second signal.
- `DcfHarnessComposerInsertService` implements `addReference` structurally so `WORKSPACE_FILES_CHAT` binds via `useExisting`.
- Disabled plugin hides Save as... too together with Download/Show in folder/Add to chat/search (C40/AC 38).
- `checks.md` `Run fe` corrected from `../../plugins/...` to `../../../plugins/...`; `checks.md` Handoff updated with walk and closure.
- Workspace at 320 px fill mode keeps the tree hidden while a file is open; selecting a file again hides the overlay tree; this is existing layout behavior and was exercised in the walk.
- Scratch live run launched Visual Studio Code for the Open in editor action; its PID was stopped after the walk.

## Documented symbols

- `ComposerInsertRequest`, `DcfHarnessComposerInsertService` (`request`, `insert`, `addReference`) exported from `@harness/ui`.
- `RightPanelEntry.shortcut` and workspace host context (`workspaceId`, `workspacePath`, `defaultEditor`) in `right-panel.registry.ts` / `harness-right-panel.component.ts`.
- Component host-fill scss contract and fixed context-menu wrapper documented in the component README.
- State entries AD-060..AD-065 in `workdocs/ai/specs/STATE.md` (search, changes, download, open routes, search prefs key, host-agnostic UI/tokens).

## Tokens

- implementer (U8): not available (no token estimate; usage unavailable in this environment)

STATUS: DONE
