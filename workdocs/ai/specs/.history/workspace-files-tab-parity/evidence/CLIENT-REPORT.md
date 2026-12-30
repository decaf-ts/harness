# Client lane report - workspace-files-tab-parity (U1-U7)

**Commits:** `b9358be` (pure `git mv`), `de0cdb8d` (`DECAF-895 feat(files): U1-U7 workspace files tab client parity`).

## Slices
- U1-U7 implemented together after the pure move commit; see `REPORT.md` `## Implementation: client lane (U1-U7)` for what was built, data shape, files and deviations.
- Pure structure gate C44: `STRUCTURE OK`.
- Standards C45: 8 suites / 47 tests passed.

## Proofs
Frontend runner (explicit five specs):
```text
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/navigator-layout.spec.ts > navigator layout geometry > C31 navigator geometry and layout follow the dsh breakpoints 7ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C2 levels sort folders first in natural order 7ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C3 rows draw folder and file-type icons 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C4 hidden entries are off by default and the eye shows them 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C5 each directory shows its loading empty hidden-only or failed state 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C7 symlink and other entries neither expand nor open 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > matches name ranges case-insensitively and splits highlights 0ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > mentions reject whitespace and @ 0ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/search-preferences.spec.ts > workspace search preferences storage > C14 search preferences persist per root with only changed fields 10ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/search-preferences.spec.ts > workspace search preferences storage > malformed stored values read as defaults 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/transport/workspace-files.client.spec.ts > DcfHarnessWorkspaceFilesService > C39 the default client authenticates every request and can be replaced 23ms
 ✓ |harness-client| ../../plugins/files/src/ui/transport/workspace-files.client.spec.ts > DcfHarnessWorkspaceFilesService > C39 provideWorkspaceFilesTransport makes the component use Fake 55ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C1 folders expand and collapse in place without a back-stack 105ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C2 levels sort folders first in natural order 24ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C3 rows draw folder and file-type icons 22ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C4 hidden entries are off by default and the eye shows them 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C5 each directory shows its loading empty hidden-only truncated or failed line 79ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C6 rows use the dsh indent padding gap and ellipsis classes 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C7 symlink and other entries neither expand nor open 20ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab header, reload and live refresh > C16 header shows path reload search toggle and opener in order 70ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab header, reload and live refresh > C17 reload refreshes expanded levels in place and reruns the search 75ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab header, reload and live refresh > C19 change frames refresh only expanded directories and the stream reconnects with backoff 17ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab search > C8 search draws highlighted pruned results with a count and clearing restores the tree 177ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab search > C14 search preferences persist per root with only changed fields 143ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab search > C15 search shows empty hint truncated incomplete and failure states 225ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C21 file and folder rows open the dsh menus in order 48ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C22 each menu item performs its action and failures raise an alert 317ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C22 add to chat is absent when no host provides the token 16ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C26 menu and header drop the application items when open-with is disabled 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C30 a file opens in the file view beside the tree 19ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C31 navigator geometry and layout follow the dsh breakpoints 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C32 the tree resizes by keyboard and pointer and can be hidden 27ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C33 every files tab string is translated in en and pt 2ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C27 arrow keys move between the field and rows 20ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C28 a focus request opens the search and focuses the field 111ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C29 the current file is marked and revealed 76ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab launch fallback and malformed preferences > C22 launch-path falls back to the discovered file manager 22ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab launch fallback and malformed preferences > C14 malformed stored preferences read as defaults 9ms
Test Files  5 passed (5)
Tests       38 passed (38)
```
Standards + structure:
```text
Test Suites: 8 passed, 8 total
Tests:       47 passed, 47 total
```
Typecheck (root, files plugin, open-with plugin, frontend app, frontend spec) and eslint exited 0.

## Screenshots
None. U8 live walk (C42) and screenshots are left for the later run; the component is covered by component/DOM specs against a fake transport and the default-client HTTP spec. There is no dsh screenshot to compare with; appearance is checked against the cited CSS values.

## Deviations and flagged decisions
- Optional `apps()` discovery added to `IWorkspaceFilesTransport` (+ `WorkspaceFilesAppsResult`/`WorkspaceFilesOpenWithApp`) so the component can offer `Open in <app>` through its transport (AC 19/20/24 + AC 33).
- `readSseStream` gained optional `headers` and status-bearing errors, and is exported from `@harness/ui` (bearer token + 404 disabled-plugin detection).
- `files.panel` registration and `WorkspacePageModel` import created in U1 because C44 requires the file/no `stub.files`; host input forwarding, Mod+P, chat receiver, remaining docs and live walk remain U8.
- One combined client commit U1-U7 vs one commit per slice (C44 exact UI tree + single shared component file).
- Search rule edits persist on panel close; eye and `.gitignore` persist their own fields immediately without flushing pending rule edits.
- Checks `Run fe` relative path `../../plugins/...` resolves no tests in this checkout; working explicit invocation uses `../../../plugins/...`.

STATUS: DONE

**check_proofs:** `python3 /home/demerson/development/saaskit/utils/ai/skills/spec-lean/scripts/check_proofs.py workspace-files-tab-parity` ran at HEAD after the client lane commits: 20 pass, 33 fail. The failures are the U1-U7 `run fe` proofs whose command in `checks.md` uses `../../plugins/...` (resolves no tests; the explicit `../../../plugins/...` run above passes 38 tests), the U8 checks (C35-C38, C40-C41, C43, live walk C42) left for the later run by dispatch, and the shared dirty tree of neighbour lanes.
