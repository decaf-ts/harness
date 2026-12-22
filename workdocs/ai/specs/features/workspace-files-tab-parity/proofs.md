# workspace-files-tab-parity proofs

**HEAD**: 80016db6
**Tree**: dirty - tests/unit/core/skills/skill-fs-provider-parity.test.ts, workdocs/ai/specs/features/commands-parity/REPORT.md, workdocs/ai/specs/features/commands-parity/evidence/baseline/tsconfig.json, workdocs/ai/specs/features/hooks-parity/checks.md, workdocs/ai/specs/features/hooks-parity/plan.md
**Shell**: /bin/sh
**Result**: 51 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C13 | `run unit / ✓ C13 exclusion rules normalize refuse and restore like dsh` | pass |
| C9 | `run unit / ✓ C9 search matches names and paths and never enters excluded or hidden directories` | pass |
| C10 | `run unit / ✓ C10 gitignore applies only inside a git repository` | pass |
| C11 | `run unit / ✓ C11 search enforces result entry and time budgets and never follows symlinks` | pass |
| C12 | `run integration / ✓ C12 search route validates input and answers 200 400 401 404` | pass |
| C18 | `run unit / ✓ C18 watcher reports named directories only coalesces and closes on last unsubscribe` | pass |
| C20 | `run integration / ✓ C20 changes stream sends ready and change frames and answers 400 401 403 404 429` | pass |
| C25 | `run integration / ✓ C25 download serves attachments with safe headers and refuses bad paths` | pass |
| C23 | `run integration / ✓ C23 per-file open routes confine the path and refuse non-loopback peers` | pass |
| C24 | `run unit / ✓ C24 reveal and launch-path argv per platform without a shell` | pass |
| C34 | `run integration / ✓ C34 existing file routes and open-with launch keep their contracts` | pass |
| C39 | `run fe / ✓ C39 the default client authenticates every request and can be replaced` | pass |
| C44 | `run structure / STRUCTURE OK` | pass |
| C45 | `run standards / ✓ keeps a theme.ts in every B1 component folder` | pass |
| C1 | `run fe / ✓ C1 folders expand and collapse in place without a back-stack` | pass |
| C2 | `run fe / ✓ C2 levels sort folders first in natural order` | pass |
| C3 | `run fe / ✓ C3 rows draw folder and file-type icons` | pass |
| C4 | `run fe / ✓ C4 hidden entries are off by default and the eye shows them` | pass |
| C5 | `run fe / ✓ C5 each directory shows its loading empty hidden-only truncated or failed line` | pass |
| C6 | `run fe / ✓ C6 rows use the dsh indent padding gap and ellipsis classes` | pass |
| C7 | `run fe / ✓ C7 symlink and other entries neither expand nor open` | pass |
| C16 | `run fe / ✓ C16 header shows path reload search toggle and opener in order` | pass |
| C17 | `run fe / ✓ C17 reload refreshes expanded levels in place and reruns the search` | pass |
| C19 | `run fe / ✓ C19 change frames refresh only expanded directories and the stream reconnects with backoff` | pass |
| C8 | `run fe / ✓ C8 search draws highlighted pruned results with a count and clearing restores the tree` | pass |
| C14 | `run fe / ✓ C14 search preferences persist per root with only changed fields` | pass |
| C15 | `run fe / ✓ C15 search shows empty hint truncated incomplete and failure states` | pass |
| C21 | `run fe / ✓ C21 file and folder rows open the dsh menus in order` | pass |
| C22 | `run fe / ✓ C22 each menu item performs its action and failures raise an alert` | pass |
| C26 | `run fe / ✓ C26 menu and header drop the application items when open-with is disabled` | pass |
| C30 | `run fe / ✓ C30 a file opens in the file view beside the tree` | pass |
| C31 | `run fe / ✓ C31 navigator geometry and layout follow the dsh breakpoints` | pass |
| C32 | `run fe / ✓ C32 the tree resizes by keyboard and pointer and can be hidden` | pass |
| C33 | `run fe / ✓ C33 every files tab string is translated in en and pt` | pass |
| C27 | `run fe / ✓ C27 arrow keys move between the field and rows` | pass |
| C28 | `run fe / ✓ C28 a focus request opens the search and focuses the field` | pass |
| C29 | `run fe / ✓ C29 the current file is marked and revealed` | pass |
| C35 | `run host / ✓ C35 the right panel lists the files plugin instead of its stub` | pass |
| C36 | `run host / ✓ C36 the right panel forwards the workspace inputs` | pass |
| C37 | `run fe / ✓ C37 a hidden tab keeps its state and holds no stream` | pass |
| C38 | `run fe / ✓ C38 a workspace switch restarts the tree and destroy releases everything` | pass |
| C40 | `run fe / ✓ C40 without the files plugin routes the tree and the view keep working` | pass |
| C41 | `run host / ✓ C41 Mod+P opens the files entry shows the region and blocks print` | pass |
| C43 | `run host / ✓ C43 add to chat inserts the mention at the composer caret` | pass |
| C42 | `walk - screenshots of the tree, the search, the file menu and the file view, light and dark, with the right re` | pass (Walked) |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p plugins/files/tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p plugins/open-with/tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | pass |
| Build | `npx eslint --no-error-on-unmatched-pattern plugins/files/src plugins/open-with/src src/ui/harness/right-panel ` | pass |

## Output

`Run unit` - exit 0

```
    ✓ C12 a failed launch reports the application name and the reason as 502 (2 ms)

PASS tests/unit/plugins/open-with/packaging.test.ts
  open-with packaging and boundaries
    ✓ C23 packaging and docs list the open-with plugin and its boundaries (4 ms)

PASS tests/unit/plugins/open-with/workspace-default-editor.test.ts
  Workspace settings Default editor
    ✓ C15 the workspace form lists only discovered editors and saves the chosen id (2 ms)

Test Suites: 18 passed, 18 total
Tests:       81 passed, 81 total
Snapshots:   0 total
Time:        5.236 s
Ran all test suites matching tests/unit/plugins/files|tests/unit/plugins/open-with.
```

`Run integration` - exit 0

```
    ✓ C9 invalid launch bodies and unknown workspaces are rejected without launching (13 ms)
    ✓ C12 a launcher failure answers 502 naming the discovered app and the reason (3 ms)

PASS tests/integration/server/workspace-files-raw.test.ts
  workspace raw file endpoint hardening (B4)
    ✓ serves a raster PNG with hardened headers and sanitized disposition (4 ms)
    ✓ sanitizes Content-Disposition filenames and accepts uppercase raster extensions (5 ms)
    ✓ serves an image at the byte limit and rejects an over-limit image with 413 (8 ms)
    ✓ rejects non-raster extensions including svg and .env with 415 (12 ms)

Test Suites: 9 passed, 9 total
Tests:       20 passed, 20 total
Snapshots:   0 total
Time:        26.229 s
Ran all test suites matching tests/integration/server/files-workspace-search.test.ts|tests/integration/server/files-workspace-changes.test.ts|tests/integration/server/files-workspace-download.test.ts|tests/integration/server/files-workspace-open.test.ts|tests/integration/server/files-open.test.ts|tests/integration/server/files-plugin-v2.test.ts|tests/integration/server/files-plugin-inactive.test.ts|tests/integration/server/open-with-plugin.test.ts|tests/integration/server/workspace-files-raw.test.ts.
```

`Run fe` - exit 0

```
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C29 the current file is marked and revealed 81ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab launch fallback and malformed preferences > C22 launch-path falls back to the discovered file manager 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab launch fallback and malformed preferences > C14 malformed stored preferences read as defaults 10ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab visibility, workspace lifecycle and disabled plugin > C37 a hidden tab keeps its state and holds no stream 75ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab visibility, workspace lifecycle and disabled plugin > C38 a workspace switch restarts the tree and destroy releases everything 79ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab visibility, workspace lifecycle and disabled plugin > C38 null workspace shows the pick-a-workspace line and sends no request 10ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab visibility, workspace lifecycle and disabled plugin > C40 without the files plugin routes the tree and the view keep working 27ms

 Test Files  5 passed (5)
      Tests  42 passed (42)
   Start at  00:59:29
   Duration  4.52s (transform 2.73s, setup 1.23s, import 3.98s, tests 2.06s, environment 1.57s)


vite-runner memory (8 workers): min: 0.6 GB, avg: 2.3 GB, max: 3.8 GB
```

`Run structure` - exit 0

```
STRUCTURE OK
```

`Run standards` - exit 0

```
    ✓ every package export maps to a source file the plugin compiles (8 ms)
    ✓ the settings model and the environment share the same defaults (2 ms)
    ✓ the frontend configs and Tailwind point at the plugin ui entry (2 ms)
    ✓ the documents describe the plugin-owned terminal ui (1 ms)

PASS tests/unit/structure/ui-specs-run.test.ts
  the default frontend run holds every UI spec
    ✓ matches each spec in the include list of the Angular test target (26 ms)
    ✓ compiles each spec with tsconfig.spec.json (79 ms)

Test Suites: 8 passed, 8 total
Tests:       47 passed, 47 total
Snapshots:   0 total
Time:        2.663 s
Ran all test suites matching tests/unit/frontend/harness-ui/b1-standards.test.ts|tests/unit/structure.
```

`Run host` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C24 an unknown typed command is never downgraded to a prompt 30ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C15 the Skills section lists user-invocable skills and a skill row sends a message 57ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C29 bare feedback opens the dialog and submits 162ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C41 a new conversation lists commands and creates the session on dispatch 45ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C42 a command sent during a turn is dispatched not queued 35ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C43 a finished command shows one transcript row 34ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C43 a linked compaction event shows its counts and a linked feedback shows its description 38ms

 Test Files  6 passed (6)
      Tests  55 passed (55)
   Start at  00:59:55
   Duration  5.28s (transform 10.59s, setup 1.34s, import 18.84s, tests 2.35s, environment 1.87s)


vite-runner memory (8 workers): min: 0.7 GB, avg: 2.6 GB, max: 5.9 GB
```
