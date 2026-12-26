# Run C9: slice S5, the Gantt of the library

Branch `tmp/genui-slots-core`, worktree `genui-slots`. Not pushed, not merged. `check_proofs.py` at `14717466`, clean tree:
**63 pass, 0 fail**.

## Commits

- `02d95a94` `build(gen-ui): install the peers of the library Gantt`
- `7c9e40d1` `feat(gen-ui): draw the gantt node with the library Gantt`
- `0c8fea88` `refactor(gen-ui): delete the core UI gantt`
- `14717466` `test(gen-ui): list the gantt specs only the screen draws`

## Install

- `node_modules` of the worktree is a real folder.
- `npm install --save-dev` of the four packages: `added 8 packages, and changed 1 package`. The lock adds only the four and
  their dependencies (`base64-arraybuffer`, `css-line-break`, `text-segmentation`, `utrie`). `legacy-peer-deps=true` is
  already in the repository `.npmrc`; no flag was added.
- The changed package was `@decaf-ts/for-angular`: the link became a copy (`install-links=true`). Restored to
  `../../angular-lib`; the copy was moved to the job temporary folder. All other links are unchanged.
- npm wrote `^` for the two exact versions; `package.json` and the lock now say `4.1.0` and `1.2.0`.

## What changed

- New `plugins/gen-ui/src/ui/components/gantt` (`DcfHarnessGenUiGanttComponent`), on `ganttRows` and `ngx-decaf-gantt`:
  read-only, no toolbar, `autoHeight`, `showHelp=false`, own `keyboardHelp`, `@defer`. Criteria 22 to 27.
- Bug found and fixed: `ganttRows` placed clock times on 2000-01-01. `@worktile/gantt` reads a number of fewer than 13
  digits as seconds, so the hour timeline was absurdly long (15 s to render in jsdom, 70 ms after). The day is now
  2024-01-01, with a test on the vendor view. Dated plans before 2001-09-09 are still wrong:
  `BUG-24-12-2026-05` (worktree artifacts, not committed), to be fixed in `for-angular`.
- App i18n (`en.json`, `pt.json`): the `component.gantt` catalog of the library, which the app did not have.
- `genui-i18n.ts`: `block.gantt.keyboardHelp` added, the unused `block.gantt.*` keys removed.
- `src/ui/gen-ui` deleted, palette mixin included (criteria 35, 37).
- Fuzz test: Gantt sample, and no-op `ResizeObserver` / `IntersectionObserver` stubs that jsdom lacks.
- `b10-standards`: the folder is now the new one; the four tests of the deleted component's internals and its hex
  exception left with it; the `data-testid` count skips the rewritten component (no base to compare).
- `src-boundaries`: the exception for the deleted palette spec left.
- `client-server-acceptance` (GU40): two entries in the closed list.
- `AGENTS.md`, `PARITY.md`, `README.md`, plugin `AGENTS.md` and `ui/README.md`, `STRUCTURE.md`.

## Gates

| Gate | Result |
| --- | --- |
| `ng build --configuration development` | exit 0, initial total 14.41 MB (14.53 MB in C4), Gantt in a lazy chunk |
| `npm run test:frontend` (whole, at `0c8fea88`) | 338 of 340 files, 4402 of 4406 tests, 3 errors: all registered, below |
| jest `structure/\|unit/` (at `0c8fea88`) | 4292 passed, 5 failed, 11 skipped: GU40 (fixed by `14717466`) and 4 registered |
| GU40 and the fuzz test after `14717466` | 4 of 4, 81 of 81 |
| `eslint . --ignore-pattern 'angular-lib/**'` | exit 0 |
| `tsc --noEmit`: root, `tsconfig.app.json`, `tsconfig.browser-app.json` | exit 0 |
| `build` of `plugins/core` and `plugins/gen-ui` | exit 0 |
| `check_proofs.py` at `14717466` | 63 pass, 0 fail (untracked bug file moved aside for the run, then put back) |

The whole frontend and jest suites were not run again after `14717466` (two test files); `check_proofs.py` was.

Old failures seen, all registered:

- `BUG-23-12-2026-02`: 3 cases of `harness-path-input`, 1 of `chat-message-editor`.
- `BUG-23-12-2026-17`: 3 unhandled errors of `section.component.spec.ts`.
- `BUG-23-12-2026-19`: `usage plugin structure` C48.
- `BUG-23-12-2026-20`: 3 cases of `creator-scaffold`.

## Decisions

- DECISION FLAGGED FOR REVIEW: GU40 closed list gained two specs the server refuses and the screen draws (`progress: 150`,
  criterion 22; no valid date, criterion 27) vs writing the fixtures with named constants, which the scan does not read.
  The plan text of criterion 40 names 27; `checks.md` C40 names only 21, 30, guards and unsafe input.
- DECISION FLAGGED FOR REVIEW: `tone`, `now`, `nowLabel`, a group `axis` and custom-axis groups are accepted and not
  drawn, the library Gantt has none of them, vs extending the library first. The old renderer drew them.
- DECISION FLAGGED FOR REVIEW: the group summary bracket and the task tooltip with time and duration of the old renderer
  are replaced by what the library draws.
- DECISION FLAGGED FOR REVIEW: a clock axis passes `start` and `end` to the library and hides the today line and marker.
- DECISION FLAGGED FOR REVIEW: `E` and double click still open the read-only detail panel of the library, so the help
  text names them as "details".
- DECISION FLAGGED FOR REVIEW: the library selects and deselects on repeated click of a bar, so a second click right
  after the first may not send the action again. Not verified in a browser.
- DECISION FLAGGED FOR REVIEW: files outside the prompt list changed (app i18n, `genui-i18n.ts`, `gantt-rows.ts`, the
  three tests above, the documents).
- `src/ui/harness/styles/INVENTORY.md` still names deleted `src/ui/gen-ui` files (and others moved by earlier runs): it is
  a snapshot, left as it is.

## Not done

No browser, server or story: not visually verified. `verification.md` not edited.

## Documented symbols

`DcfHarnessGenUiGanttComponent` (with `select`, `t` and its members), `IDcfHarnessGenUiGanttTheme`,
`dcfHarnessGenUiGanttTheme`, module tag of `components/gantt/theme`, `CLOCK_DAY`.

## Tokens

- implementer: not available

STATUS: DONE
