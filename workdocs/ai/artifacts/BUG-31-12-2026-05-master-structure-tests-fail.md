# BUG: three structure tests fail on code coming from master

- **Date:** 31-12-2026
- **Found:** after merging `master` (f07f3a86c and later) into `DECAF-895-prompt-studio`; `npx vitest run tests/unit/structure`.
- **Not caused by Prompt Studio:** none of the failing lines is in a file written by that work.

## Failures

1. `child-environment.test.ts`, "every start of a process takes its environment from the builder": `src/backend/core/project/suggest.ts` `defaultRunner` runs `git` with an env filled from `process.env`.
2. `child-environment.test.ts`, "only the listed files use what an accepted file starts": `ProjectService.ts` uses `suggest.ts#readRemoteOrigin`, which is not listed.
3. `ui-skill.test.ts`: native `<button>` elements in `plugins/browser/src/ui/components/panel/panel.component.html`, and unknown input `kind` on `ngx-decaf-harness-folder-field` in `plugins/hooks/src/ui/components/harness-hooks-advanced/harness-hooks-advanced.component.html:322`.

## Not verified

The tests were not run in a clean `master` checkout; the attribution comes from the file contents on `master`.
