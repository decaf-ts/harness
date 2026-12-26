# The scripts, tried in a copy

2026-12-26, commit `e176f22b`, Node 24. The copy was made by `git archive` in a new empty folder outside the repository; `readlink -f` put its `node_modules`, a real folder, inside the copy before any package was linked into it. No suite and no script was run in the repository. The parts ran one after the other, each with its scripts only, and one commit each.

| Script | Files moved | Others changed | The four type checks |
| --- | --- | --- | --- |
| part 0 (test support) | 7 | 79 | pass |
| part 1 | 21 | 16 | pass |
| `prepare-2` | - | 21 | pass |
| part 2 | 67 | 55 | pass |
| part 3a with `finish-3a` | 187 | 352 | pass |
| part 3b | 244 | 76 | pass |

The type checks do not read templates; the production build does, and it passes at the end. Two things passed the type checks and only failed when run, and the scripts now have them right: a story read as a name of an entry, and a spec that starts the workspaces plugin with the contract but without the service.

After that run `move-ui` learned to refuse a changed file with edits not committed, `prepare-2` lost a constant nothing used (lint said so), and `compare-ui` reads `--meant`. All the parts ran again with the scripts as they are here, one commit for each `move-ui`: the four type checks pass and `compare-ui` finds no difference. The build and the suites below are of the run before.

## The pin

| What | Before | After all the parts |
| --- | --- | --- |
| `compare-ui.mjs`: test ids, roles and names, elements, selectors, classes, texts, storage keys, routes | 1,760, 1,827, 1,708, 236, 3,441, 2,456, 16, 129 | the same, each value the same number of times |
| titles of front-end tests | 4,850 written, in 463 files | the same |
| front-end run | 6,203 pass, 5 fail, 13 skipped | 6,195 pass, 2 fail, 13 skipped, and one file of 11 tests that does not load |
| `tests/unit/structure` and `tests/unit/frontend` | 953 pass, 6 fail | 773 pass, 22 fail, and one file of 164 tests that does not load |
| first load, JavaScript | 5,143,454 bytes | 5,144,451 bytes |
| lint of `src`, `plugins`, `tests` | 4 errors | 6: the unused constant, now corrected, and one of part 3, in its prompt |

The front-end failures of the move are two: `harness-scoped-panel-contrast.spec.ts` reads a file by its place, and one test of the composer of the chat wants the old path. The other specs pass with no edit but the ones the scripts make: 5 tests in part 0, 95 in part 1, 254 in part 2, 434 in part 3, 648 in part 4 moved with their component.

## The first load, by method

`ng build --configuration production --stats-json`, then `first-load.mjs`: every chunk that `main` and `polyfills` reach by a static import. The sum of the build log (5.56 MB raw, 1.17 MB sent before, 1.18 MB after) also has the styles.

| Try | Bytes |
| --- | --- |
| before | 5,143,454 |
| undrawn screens in `components/` | 5,347,356 (+203,902) |
| undrawn screens in `undrawn/` with `sideEffects: false` | 5,242,480 (+99,026): the core stayed whole, because of a `@defer` |
| and that `@defer` from the small entry | 5,144,451 (+997: the seven new plugin classes) |

## What the structure tests ask by hand

The 18 failures that are of the move, and the part whose prompt answers each: `at-file-migration` C5, C6, C7 (4); `b1` themes and test ids (4); `b2` (4); `menu-overrides` (1); `tokens-css` C1 and C30 (3); `chat-move` C15 (4); `chat-plugin-structure` C2 (4); `chat-split` C25 (2, 3); `chat-unused` C36 (4); `own-texts` (1 to 4); `plugin-list`, two (1 to 4); `plugin-structure` (1 to 4); `settings-empty-state` (1, 2).

`b1` to `b18` count test ids in the commit `11ac144` by folder. With the new folder that commit answers nothing, so the count is zero and the test passes with nothing proven. `moved-folders.json` and `baselineOf` are for that.

## What fails without the move

In the copy, at `e176f22b`. Some may be of the copy, whose history starts there: run them at your base.

- `file-preview-markdown.test.ts` "nothing else reads markdown, and neither the reader nor the menu imports a screen"
- `tokens-css.test.ts` C14
- `agents-module-map.test.ts` C7 (37 plugins written, 38 there)
- `chat-move.test.ts` C13
- `persistent-connections.test.ts`, two: "no other server file writes an event stream, and a listed one still does", "only the socket folders of the server take an upgrade"
- front end: `plugin-settings.registry.spec.ts` "keeps each plugin section in its place"; three or four of `changes.component.spec.ts` of git, which passed in the run after the move
- lint: `tests/integration/server/remote.test.ts` (3), `tests/unit/structure/remote-policy.test.ts` (1)

Not tried: Storybook, the integration tests, `build:plugins`, a server, a browser. The split of part 1 is by hand, so its numbers will differ.
