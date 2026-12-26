# Run C15: stale moved stories (partial, usage limit reached)

Commit: 6117775b on tmp/genui-slots-core. No push.

## Done
- New spec src/ui/stories/stories.spec.ts: mounts every story file in jsdom, one case per story, runs each play.
- preview.ts providers and decorators moved to .storybook/setup.ts, shared with the spec.
- Last spec run: 442 pass, 6 fail, 2 skipped (started at 129 failing).
- Gen UI selectors, ECharts removal, Gantt, studio, usage, workspaces and other stale queries fixed.
- Skipped by name, need a browser: genui-gantt Default (no bar without width), genui-map Default (CDN, WebGL).

## Left
- files tab (DirectoryNavigation, FileSelected, PreviewError): component reads WORKSPACE_FILES_TRANSPORT over HTTP, the story still mocks HarnessUiApi.
- workspaces page SessionOpen: NG04002, the story needs a route for workspaces/ws-ops.
- memory skills Rename, RenameValidation: NG0956 raised by the component template, not by the story.
- Full read of every story against its component is NOT done: stories that pass were not reviewed for stale texts, args or JSDoc.
- Gates NOT run: storybook:build, storybook:types, ng build, full test:frontend, jest tests/unit, lint, check_proofs.py, GU32.
- The changed play functions were not checked in a real browser.

## Decisions flagged for review
- Echart "Error" story now shows the empty notice (failing loader removed); alternative: delete the story. Its contract spec line changed with it.
- Gantt and grouped-axis checks for the summary bracket and group axis rows removed: the component no longer draws them.
- vitest.config.ts dedupes @ionic/angular; asyncUtilTimeout 8000 ms in the new spec only.
- Hierarchy stories that write now get their own mock data.

Tokens: not available

STATUS: BLOCKED - usage limit reached before the remaining fixes and the gates
