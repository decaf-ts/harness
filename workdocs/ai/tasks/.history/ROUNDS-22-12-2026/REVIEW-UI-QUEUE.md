# Review — UI queue (BUG-22-12-2026-14, -15, -19, -21)

Reviewed the listed commits at head `4a28eea9` in an isolated scratch copy (deleted). The scratch
tree set aside other tasks' half-done files to compile: removed the stale
`HarnessWorkspaceFilesTab` export in `src/ui/harness/public-api.ts` and removed the broken moved
`plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts`
(both from the files-plugin move in flight; unrelated to these tasks).

BUG-22-12-2026-21: APPROVED
- Named proof passes at head (fails with the pre-fix scss at `6ed0d3a`). Live at head, 1440x900
  light/dark: list `clientHeight 480 / scrollHeight 814`, `scrollTop 0 -> 334`, overflow button
  hit-testable after scroll; 390 px unchanged (sidebar hidden). 2 source files plus task docs.
  Flagged `:host` choice is sound: the sidebar is the only consumer and its caps stay untouched.

BUG-22-12-2026-15: APPROVED
- Named spec passes at head (8 tests); the new test fails on the pre-fix component
  (`expected "vi.fn()" to be called 1 times, but got 0 times`). Live at head, 1440/390,
  light/dark: reload with the sidebar collapsed shows the reply, no empty prompt, URL keeps
  the sessionId. `init()` is memoized (`initPromise`), so two callers send no duplicate request.
  2 source files plus task docs.

BUG-22-12-2026-14: CHANGES REQUESTED
- Named specs pass at head (51 tests) and the 3 new tests fail on `edc500d`; live evidence
  reproduces the reported Escape/select focus return.
- Refusing finding 1 (Major, `src/ui/harness/command-palette/harness-command-palette.component.ts:188-192`):
  the close effect unconditionally restores focus to `lastTrigger`, including after `select()`.
  A command that already moved focus to its new target loses it back to the opener. Repro at
  head (`npm run test:frontend -- '../../ui/harness/command-palette/repro-focus-dialog.spec.ts'`
  in the scratch copy): `AssertionError: active after select: <button></button>: expected false
  to be true`. Live probe: `focus after select (expected panel-field): {"id":"opener","tag":"BUTTON","open":false}`.
  Required: choosing a command that navigates or opens a dialog leaves focus on the new place.
- Refusing finding 2 (Major, `src/ui/agent/components/chat-message-actions/chat-message-actions.component.html:30`):
  `(keydown.escape)="closeMenu()"` does not call `preventDefault`/`stopPropagation`, so the
  Escape also reaches document-level handlers (HarnessModal closes only non-default-prevented
  Escape). Repro at head mounting the component inside the real `DcfHarnessModalComponent`:
  `AssertionError: modal must stay open: expected false to be true`. Live probe: the document
  keydown listener sees `{"defaultPrevented":false}` for Escape from the trigger. Required:
  Escape in the message menu closes only the menu, not a modal (or a running turn).
- Flagged decision (single Escape binding on the overflow wrapper) is sound; the missing
  event consumption is the gap.

BUG-22-12-2026-19: APPROVED
- Named proof passes at head; both cases fail on the pre-fix theme files from `800472e` with the
  reported errors. Live at head, both palettes, 1440/390: projects marks 4.73–16.44, workflow
  selected 9.24 dark / 5.28 light, unselected 6.46 / 6.58. Test uses the measured RGB table plus
  `tokens.css` and asserts the muted token is below 4.5; `nodeKindActive` is in the interface,
  JSDoc property list, spec assertion and README; unselected `nodeKind` unchanged; the
  success-tone fix is justified by the measured 1.74:1. 6 files plus task docs.

Sensitive data: none found (only CSS design-token names; evidence holds localhost ports and
ephemeral test UUIDs).
DOC FIXED: none.
Documented symbols in the deliveries: `HarnessCommandPaletteComponent.close()` JSDoc, palette
and message-actions README contracts, `IHarnessWorkflowCanvasTheme`/`harnessWorkflowCanvasTheme`
`nodeKindActive` slot and workflow README.
Quality gate scripts: structural checker on changed files shows no critical issue (grade F on
the theme files is length heuristics only; note).
Tokens: not available.

STATUS: DONE
