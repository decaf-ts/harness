# Run C16: finish the stale stories

Branch: `tmp/genui-slots-core`. HEAD: `68df8d72`. No push.

## Done

1. **Six failing stories fixed**
   - Files tab (`DirectoryNavigation`, `FileSelected`, `PreviewError`): the story now provides a mock of `WORKSPACE_FILES_TRANSPORT` (backed by the story fixtures) and `WORKSPACE_FILES_EXTRAS` instead of the `HarnessUiApi` provider. The stale play selectors and JSDoc (back-stack removed) were updated to the current component contract: `workspace-files-file-view`, `workspace-files-file-close`, `workspace-files-file-error`.
   - Workspaces page `SessionOpen`: the story provides `provideRouter([{ path: 'workspaces/:workspaceId', children: [] }])` so the navigation resolves.
   - Memory skills `Rename`, `RenameValidation`: NG0956 came from the primitive string lists tracked by identity in the component template (`preview.blockedReasons`, `blockers()`, plus `dedupedRoots` and merge scopes of the same class). Changed those `@for` track expressions to `$index` with a component regression test that fails before the fix (`484916d5` red, `e163180a` green).
2. **Stories the first run did not review (22 untouched story files)**
   - Compared every one against its component inputs, outputs, fixtures and template.
   - Corrected the false JSDoc/texts: `genui-renderers` (`x-post` is a thread with a quote post, not "single and thread"; sample post says "the harness" instead of `DSH`) and `at-file-composer` (the Settings story has no service stub, so the panel is described as standalone, not "with the built-in global rules").
   - No story added or renamed.
3. **Skipped by name**: `plugins/gen-ui/src/ui/components/gantt/genui-gantt.stories.ts#Default` and `plugins/gen-ui/src/ui/components/map/genui-map.stories.ts#Default` remain in `NEEDS_BROWSER` with their reasons unchanged.

## Additional fixes required by the gates

- `src/ui/stories/stories.spec.ts` (from C15) raised two unhandled `ResizeObserver is not defined` errors from the Gantt stories in jsdom and one more while the next spec ran. Added a no-op `ResizeObserver` polyfill in the spec (`4ce61081`); the story run is now error-free and exits 0.
- `tests/unit/structure/stories.test.ts` GU1 failed because C15 moved the i18n provider (`prefix: './assets/i18n/'`) from `.storybook/preview.ts` to `.storybook/setup.ts`. The guard now reads `preview.ts + setup.ts` with the same assertions (`ae874b9d`).
- `src/ui/stories/stories.spec.ts` violated the `src/ui` chat boundary (`no-restricted-imports`) by importing the chat plan-table story. Moved the spec to `src/frontend/src/stories.spec.ts` (`68df8d72`); plugin story imports keep the same depth, `../files` and `../harness` became `../../ui/...`. No guard or eslint config was loosened.

## Changed files

- `plugins/files/src/ui/components/tab/harness-workspace-files-tab.stories.ts` — transport/extras mock providers; current selectors and JSDoc.
- `src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.stories.ts` — SessionOpen route provider.
- `src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.html` — `track $index` on primitive string lists.
- `src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.spec.ts` — regression test for NG0956.
- `plugins/gen-ui/src/ui/components/block/genui-renderers.stories.ts` — JSDoc and sample text corrections.
- `src/ui/files/components/at-file-composer/at-file-composer.stories.ts` — JSDoc corrections.
- `src/frontend/src/stories.spec.ts` (moved from `src/ui/stories/stories.spec.ts`) — ResizeObserver polyfill and import paths for the new location.
- `tests/unit/structure/stories.test.ts` — GU1 reads the preview providers from `preview.ts` and `setup.ts`.

## Commits

- `484916d5` DECAF-895 test(storybook): cover the memory skill rename track warning
- `e163180a` DECAF-895 fix(storybook): track the memory skill reason lists by index
- `bace8c8f` DECAF-895 fix(storybook): give the files tab its transport and the workspaces page its route
- `e74a8f7c` DECAF-895 docs(storybook): correct stale story summaries
- `4ce61081` DECAF-895 test(storybook): stub ResizeObserver for the stories in jsdom
- `ae874b9d` DECAF-895 test(storybook): read the moved preview providers in the GU1 guard
- `68df8d72` DECAF-895 test(storybook): move the stories spec under the frontend app

## Decisions flagged for review

- DECISION FLAGGED FOR REVIEW: moved `src/ui/stories/stories.spec.ts` to `src/frontend/src/stories.spec.ts` vs adding `src/ui/stories/**/*.spec.ts` to the `src/ui` chat boundary ignores in `eslint.config.js` — the spec must load the chat plugin story, and moving preserves the boundary guard untouched; the spec is a frontend story test and the frontend eslint config ignores `*.spec.*`.
- DECISION FLAGGED FOR REVIEW: updated the GU1 structure test to read `.storybook/preview.ts` plus `.storybook/setup.ts` vs moving the i18n provider back into `preview.ts` — C15 intentionally moved the shared providers into `setup.ts`; the guard still asserts the same prefix and theme values.
- DECISION FLAGGED FOR REVIEW: changed all five primitive string `@for` tracks in `harness-memory-skills.component.html` to `$index` vs only the two reported lines — same NG0956 root cause for `dedupedRoots` and merge scope lists.
- DECISION FLAGGED FOR REVIEW: added a no-op `ResizeObserver` polyfill in the stories spec vs adding the Gantt stories to `NEEDS_BROWSER` — the prompt says only the two named stories stay skipped, and the polyfill is what the gantt component spec already does.
- DECISION FLAGGED FOR REVIEW: corrected `genui-renderers` `DSH` sample text to "the harness" vs keeping the old product name — `DSH` is the retired brand name.

## Gates (final commit `68df8d72`, clean tree)

### Stories spec (before)

```
 ❯ ../ui/stories/stories.spec.ts
 Tests  6 failed | 442 passed | 2 skipped (450)
 Errors 2 errors  (ResizeObserver is not defined)
```

### Stories spec (after, `src/stories.spec.ts`)

```
EXIT:0
 Test Files  1 passed (1)
      Tests  448 passed | 2 skipped (450)
```

### storybook:types

```
> @decaf-ts/harness@0.5.0 storybook:types
> tsc -p .storybook/tsconfig.json --noEmit
```

### storybook:build

```
◇  Output directory:
│  /home/demerson/development/pdm/harness/.claude/worktrees/genui-slots/dist/storybook
└  Storybook build completed successfully
```

### cd src/frontend && npx ng build --configuration development

```
Application bundle generation complete. [17.001 seconds] - 2026-12-24T15:45:28.000Z
Output location: /home/demerson/development/pdm/harness/.claude/worktrees/genui-slots/dist/client2
```

### Whole `npm run test:frontend`

```
 Test Files  3 failed | 400 passed (403)
      Tests  5 failed | 5061 passed | 2 skipped (5068)
     Errors  3 errors
EXIT:1
```

Observed failures, all registered:
- `BUG-23-12-2026-02` — `path-input.component.spec.ts` C1/C40/C27 + `chat-message-editor.component.spec.ts` (4 tests; library text input draws no clear button).
- `BUG-24-12-2026-03` — `plugin-settings.registry.spec.ts` "keeps each plugin section in its place" (flaky full-run section count).
- `BUG-23-12-2026-17` — 3 unhandled `[InternalError][500] No Component registered under span` from `section.component.spec.ts`.
- The stories spec produced no errors in this run.

### `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/`

```
Test Suites: 1 failed, 2 skipped, 522 passed, 523 of 525 total
Tests:       3 failed, 11 skipped, 4346 passed, 4360 total
EXIT:1
```

Observed failure, registered:
- `BUG-23-12-2026-20` — `tests/unit/plugins/creator-scaffold.test.ts`, the three "refuses a name whose ... another plugin already uses" tests.

### `npx eslint . --ignore-pattern 'angular-lib/**'`

```
ESLINT_EXIT:0
```

### `check_proofs.py harness-gen-ui-plugin-migration`

First run: `69 pass, 1 fail` — `Run genuife` failed on `plugins/files/src/ui/helpers/buffers.spec.ts` (`BUG-23-12-2026-21`, flaky beforeunload). Final run:

```
**HEAD**: 68df8d72
**Tree**: clean
**Shell**: /bin/sh
**Result**: 69 pass, 0 fail
EXIT:0
| C32 | `run genui / ✓ GU32:` | pass |
```

## Documentation

Changed comments/JSDoc:
- `plugins/gen-ui/src/ui/components/block/genui-renderers.stories.ts` module JSDoc.
- `src/ui/files/components/at-file-composer/at-file-composer.stories.ts` module JSDoc and Settings story comment.
- `src/frontend/src/stories.spec.ts` added polyfill comment.
No public component API doc comments changed; memory-skills template track change needs none.

## Tokens

- implementer: not available

STATUS: DONE
