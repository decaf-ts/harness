# Review — workspace-files-tab-parity

**Head reviewed:** code at `054fcf5f` (task commits `7fb6a20d`..`054fcf5f`), plus reviewer doc-only commit `0ef7687c`.
Scratch copy: `/tmp/claude-1000/s/495706334736/scratchpad/files-review.QZ3NtU` (`git archive` of HEAD, isolated `node_modules` with local plugin links, built lib + files + open-with). Own servers on 46411-46416, own `HARNESS__HOME`/`PERSISTENCE__ROOT`, mock LLM, fixture open-with apps (`/bin/true`), temporary git and git-less workspaces.

## Gates at the head

| Gate | Result |
| --- | --- |
| 5 `tsc` commands (`Build:`) | exit 0 each (local tsc 6.0.3) |
| `eslint` (`Build:`) | exit 0 |
| `Run unit` | 18 suites / 81 tests pass |
| `Run integration` (after plugin builds) | 9 suites / 20 tests pass |
| `Run fe` (names the 5 spec files) | 5 files / 42 tests pass |
| `Run host` | 6 files / 55 tests pass |
| `Run standards` | 8 suites / 47 tests pass (run in place: scratch has no `.git` for the two git-based tests; those two failed in scratch only for that reason) |
| `Run structure` | `STRUCTURE OK` (check script created at `7fb6a20d`, never edited after) |
| `check_proofs.py workspace-files-tab-parity` | 51 pass, 0 fail |
| Live walk C42 | all 8 steps pass; evidence `review-head-*` (32 images, light/dark, 320/640, 390 drawer; dark images measured dark) |
| Token server (dummy bearer) | list/search/changes/download/read/open/open-with all work from browser; no token in any URL; every request has `Authorization` |
| Disabled-files server | tree + file view work; search/reveal/add-to-chat/download/save-as absent; one changes request then no reconnect |
| Scope | no files-task commit touches `src/core`, `src/server`, `workspace.service.ts`, topbar or chat template; no amendment-1 feature; no new package |

## Security and probe results (all at head)

- Path validation: search/CHANGES/download/open refuse NUL, absolute, `..`, overlong, extra keys, >64 values, and `../x`-style escapes (403 or 400 as the criteria state). `GET /files/search` and non-image `files/raw` keep their base contracts.
- Loopback: `POST /files/open` (with `workspaceId`) and `/open-with/launch-path` answer 403 before body validation or lookup for a non-loopback peer (LAN 192.168.0.200), with `X-Forwarded-For: 127.0.0.1`; a loopback peer with `X-Forwarded-For: 8.8.8.8` is accepted. `{}` without `workspaceId` keeps the legacy no-workspace contract (400), as flagged.
- Symlinks: `link-out -> /etc` is refused 403 by download/open/launch-path/changes; search never enters or lists links.
- Content-Disposition: quote and newline filenames are sanitized/percent-encoded (`%0A`, `_`), no header injection; five door-3 headers present; errors send no bytes.
- Git: `.gitignore` applies only in a git repo; `gitignore=false` shows ignored files; no git binary → warning and no filter; submodule files are searchable; newline filename returned; unreadable directory sets `incomplete`.
- Search timing on a repo-sized tree (7770 files): 0.24 s.
- Watchers (`/proc/<pid>/fdinfo`): two named dirs add exactly 2 inotify watches; a second stream on `.` adds none; `dir=.` alone adds 1 (non-recursive); closing streams returns to baseline; SIGKILL of the client releases; 8 streams accepted, 9th 429, slot freed on close → 200; deleting a watched dir drops its watch without ending the stream; all return to baseline.
- Token never in URL; SSE stream, search and download carry the bearer header.
- Sensitive data in the diff: none.

## Refusing findings

### 1. Blocker — download confinement is bypassed by a symlink swapped after the check (`FileOpenService.download`)

`plugins/files/src/backend/services/FileOpenService.ts:288` resolves the target with `resolveOpenTarget` (realpath at `plugins/files/src/backend/open.ts:151`), then `:297` calls `open(target.path, "r")` without `O_NOFOLLOW`/post-open identity check. Replacing `race.txt` with a symlink to `/etc/passwd` between the check and the open makes the route stream `/etc/passwd`.

Proof (script `race-dl3.cjs`, 8 s, 12 concurrent GETs, toggler unlinking/symlinking `race.txt`; result saved in `evidence/review-head-race-download.json`):

```
GET /workspaces/<id>/files/download?path=race.txt
attempts 28605, escaped 1454, safe 2250, denied 8041, missing 13319
sample: {"status":200,"contentType":"application/octet-stream",
 "disposition":"attachment; filename=\"race.txt\"; filename*=UTF-8''race.txt",
 "firstLinePrefix":"root:x:0:","bytes":3290}
```

Required: expired/refused request (403) and no bytes; the same pattern applies to `POST /files/open` and `/open-with/launch-path` between realpath and launch. Fix by opening with `O_NOFOLLOW` (plus a post-open handle realpath/fd check inside the canonical root) before reading size/streaming.

### 2. Blocker — Ctrl+P/Meta+P does not open the Files entry while the terminal has focus (AC 26)

`handleModP` (`src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.ts:281`) listens on `document:keydown` in bubble phase. The terminal's `.xterm-helper-textarea` consumes the key event and stops propagation, so the listener never runs.

Live probe on `/workspace/<id>` (1440 px, Files and Terminal tabs open, terminal textarea focused, `Control+P`):
- capture listener saw the event at TEXTAREA with `defaultPrevented: false`; bubble listener never saw it;
- result: `activeTab: "Terminal"`, `focusedSearch: false`, `filesHiddenAttr: true`.
Required for AC 26: prevent the browser default, activate `files.panel`, pass a new `focusRequest` (search focused). Composer focus and closed region cases passed. Fix with a capture-phase listener (e.g. `document.addEventListener("keydown", ..., { capture: true })` or `@HostListener(..., ["$event"])` equivalent) so descendant handlers cannot swallow it.

### 3. Major — Escape from the search settings panel drops focus to `<body>`

`handleRootKeydown` (`plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.ts:1614`, Escape branch `:1618-1627`) calls `handleCloseSearchSettings` (`:1062`) which closes the panel without restoring focus; the focused control inside the removed panel takes focus to the document body.

Live probe (search open, settings open, focus on the "Close search settings" button, Escape):
```
before: {"tag":"BUTTON","aria":"Close search settings"}
after:  {"settingsOpen":false,"activeTag":"BODY","activeTestId":null,"inFiles":false}
```
Required: focus on a sensible remaining control (the settings toggle button or the search field), never `body` (frontend rule 7 and the reviewer probe). A spec for the keyboard close is missing. (Menu Escape and search-text Escape keep focus inside the component.)

### 4. Major — Download / Save-as fallback object URLs are never revoked

`triggerDownload` (`...component.ts:1544-1560`) registers the blob URL in `this.objectUrls` but never revokes it; `saveFileAs` (`:1570-1571`) reuses it as fallback. They are revoked only on workspace switch/destroy (`revokeAllObjectUrls`, `:549`, `:587`, `:1607`). Each download pins the whole blob (up to 32 MiB) in memory for the tab's lifetime.

Live probe after one Download (`review-head-results.json` `objectUrls.afterDownload`):
```
created: ["blob:http://127.0.0.1:46412/..."]  revoked: []
```
Required: revoke the URL after the anchor click (image URLs are already revoked on replace/close/switch/destroy; add a spec for download revocation).

## Notes (non-refusing)

- `src/ui/harness/api/sse.ts:104` still reports `Workflow stream rejected with status ...` for every stream, including the files change stream; status is carried correctly, so behaviour is unaffected.
- `Content-Disposition` `filename*` carries the encoded relative path (`src%2Fa.ts`) while the ASCII fallback is the basename; Chrome suggests `app.ts` and CR/LF/quote are neutralised, so it is safe; matches door 3 loosely.
- At fill width (320 px) `toggle` brings the tree back as a full overlay that covers the file header; the user re-hides it by opening a row (`review-head-fileview-toggle-320-light.png`). Recoverable; consider a visible dismiss control.
- `git ls-files` absent logs two warnings per search (spawn error plus close `-2`); noise only.
- `src/ui/harness/api/sse.ts` `streamWorkflowRun` still does not pass a bearer token; base issue listed in REPORT, not newly reached by this change beyond the new `headers` option.
- Running `check_proofs.py` in place refreshed `workdocs/ai/specs/features/workspace-files-tab-parity/proofs.md` (HEAD line and timings, still 51 pass / 0 fail). Auto mode blocked reverting it; restore with `git checkout -- workdocs/ai/specs/features/workspace-files-tab-parity/proofs.md` if the original is wanted. The untracked `harness/` directory predates this review (Dec 8) and was not touched.

## dsh comparison

Spot-checked against `/home/demerson/development/saaskit/harness/upstream` (read-only): budgets 512 / 100000 / 30000 ms and `maxFileBytes` 32 MiB (`packages/api/workspace-files/src/index.ts:226-233`), the 19 default exclusion rules and `normalizeRulePath` (`ui-sidebar-files/src/client/search-rules.ts:48-87`), "Preview, not editing" (`ui-sidebar-documentpreview/README.md:152`), navigator width 260/min 180 (`ui-sidebar-files/src/client/store.ts:19-22`). Gap table is consistent; no dsh screenshots exist, so no visual parity is claimed.

## Flagged decisions (all judged sound unless listed above)

Backend: shared `resolveRegisteredWorkspaceRoot`; directory matches + VCS name skip with symlinks closed (C11); `FileWatchService.configure({ watch })` seam; loopback before body validation (with `workspaceId`); launch-path accepts file or directory; git failures other than no-repo behave as no filter; download keeps lexical-escape 403; `FilesValidationError` naming. Client: optional transport `apps()`; `readSseStream` headers/status and export; U1 registration; single U1-U7 commit; preference persistence split; `Run fe` path fix; single request signal for Mod+P; `DcfHarnessComposerInsertService.addReference`; disabled-plugin hiding set; C42/docs closure; two live fixes (`:host` fill, fixed menu wrapper). Planner: plugin-owned move; keep class/selector name; expanded-dir watches (64) instead of recursive; `/workspaces/:id/files/*` in the plugin; reveal through `/files/open`; chat token instead of output; visibility from measured width; follow active workspace; upstream wins; files plugin left out of default plugins (owner question 2). The data shape in `## Decision` is followed. `amendment-1.md` is not implemented.

## Documentation fixes (reviewer commit `0ef7687c`)

- DOC FIXED: `plugins/files/src/backend/http/FilesWorkspaceController.ts:52-59` - class summary no longer says "in later slices"; lists search, changes (SSE) and download.
- DOC FIXED: `plugins/files/src/backend/http/FilesWorkspaceController.ts:160-177` - moved the change-stream JSDoc off the download method to the `@Sse(":workspaceId/files/changes")` method it documents.
- DOC FIXED: `src/ui/harness/api/sse.ts:78-79` - `readSseStream` `@param options` now documents the optional extra headers.
- Validated after edits: `tsc -p plugins/files/tsconfig.json --noEmit`, `tsc -p tsconfig.json --noEmit`, `eslint` on both files: exit 0.

## Token report

- reviewer token counts: not available

CHANGES REQUESTED
STATUS: DONE
