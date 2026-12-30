# Run C4 report: slices S7 and S8, then every proof

Branch `tmp/genui-slots-core`, worktree `genui-slots`. Not pushed, not merged. S7 and S8 are built, the Gantt aside. One proof that does not depend on the Gantt (C40) is red.

## Commits

- `8e98237c` `refactor(gen-ui): move the renderers and one spec runtime into the plugin` (S7 and S8 in one commit: the renderers and the runtime import each other)
- `f7092ca9` `docs(gen-ui): name the plugin where the old folder and alias were`
- `0547a73f` `docs(gen-ui): say what a computed field reads`

## What changed

- `schedule`, `map`, `diagram`, `mermaid`, `plot`, `scene3d`, `svg`, `visual`, `social-post` moved with `git mv` to `plugins/gen-ui/src/ui/components/<name>/`, renamed `DcfHarnessGenUi<Name>Component`, `ngx-decaf-harness-gen-ui-<name>`.
- Helpers in `ui/helpers/`, injectables in `ui/services/`. Alias `@harness/gen-ui` removed; `src/ui/gen-ui` holds only the Gantt. `node` imports the Gantt by relative path, so no barrel is left.
- Re-export shims of the plugin root (`src/genui`, `tools`, `services`, `http`, `skill`, `fences`, `config.ts`, `contracts.ts`, `errors.ts`, `prompts.ts`) deleted; tests import `shared/` and `backend/`.
- Own tokens left: kit classes and type scale; `_genui-palette.scss` removed, its mixin inlined in the Gantt stylesheet.
- `twitter-text` left the root manifest and the two root lines of `package-lock.json` (edited by hand, nothing installed).
- Documents: `AGENTS.md`, `README.md`, `PARITY.md`, `workdocs/architecture.md`, `workdocs/5-HowToUse.md`, `workdocs/ai/project/{STRUCTURE,CONVENTIONS}.md`, skill `harness-ui-components`, plugin and component READMEs, `AGENTS.md` of the plugin and of the frontend.

## Differences between the runtime copies

| File | Difference | Kept |
|:--|:--|:--|
| `limits` | none | shared |
| `safe-math` | formatting and comments only | shared |
| `schema` | same node types; only the client had `MERMAID_DIAGRAM_KINDS`, `isGenuiNativeType` and a `Set` of presets | shared, the first two added |
| `schedule-data`, colours | the client refused `#abcde`-like and envelope-shaped colours, the server accepts them | guard keeps `color()` (acceptance unchanged); renderers keep the stricter `safeScheduleColor` |
| `schedule-data`, ticks | only the client capped an axis at 32 ticks | cap kept |
| `conditions`, `evaluateWhen` | client: answers before fields, no trim, unknown operator visible; server: fields first, trimmed, any selected label matches | the client's, which is what the screen did. It was exported by the server and called by nothing but its own file |
| `conditions`, `collectHiddenKeys` | client walked `items` and `tabs`; server also tables, carousel, depth and cycles | the server's (the screen did not call its own) |
| `computed` | client: declaration order, any field, no defaults; server: dependency order, input defaults, inputs only | the server's engine, plus any field the block holds; a password is never read (the client read it); a format `Intl` refuses shows the number |

## Commands and results

- `tsc --noEmit` with `tsconfig.json`, `tsconfig.app.json`, `tsconfig.browser-app.json`: exit 0.
- `eslint . --ignore-pattern 'angular-lib/**'`: exit 0.
- `npm run build:plugins`: exit 0. `ng build --configuration development`: `Initial total | 14.53 MB` (14.49 MB in run C3).
- Whole Jest (`npx jest`): `10 failed, 25 skipped, 5445 passed, 5480 total`.
- Whole `npm run test:frontend`: `3 failed | 335 passed (338)`, `5 failed | 4297 passed`, 3 errors.
- `check_proofs.py` at `f7092ca9`, clean tree: `56 pass, 10 fail`. Run again at `0547a73f`: same counts, tree "dirty" only by the new untracked ticket.

## Failures

Red rows of `check_proofs.py`:

| Row | Cause |
|:--|:--|
| C22, C24, C25, C26, C27 (`no test ran`) | Gantt only: not built |
| C37 | Gantt only: `src/ui/gen-ui` exists and `node.component.ts` imports it |
| C40 | NOT the Gantt: see Missing |
| Run genui | GU37, GU40 and `usage` C48 (`BUG-23-12-2026-19`) |
| Run slots | `usage` C48 only |
| Run slotsfe | 169 of 169 pass; 3 unhandled errors of `section.component.spec.ts` (`BUG-23-12-2026-17`) |

C35 is green: nothing of the Gantt is in the plugin.

Other red tests:

- Jest: `GU37`, `GU40`, `usage` C48, and 7 of `creator-scaffold` (unit and integration), `p9m-catalogue-live` and `cli-provider.base`. The 7 fail with the same names at `45ee8fcc` (detached checkout in the worktree; plugin `dist` of the current head).
- Vitest: 3 of `harness-path-input` and 1 of `chat-message-editor` as in run C1; 1 of `files/buffers` in the whole run only, 2 of 2 pass alone.

## Checks closed

C34, C35, C36, C38, C39, C41, C42, C43. C37 red for the Gantt alone. C40 open. `checks.md` `## Handoff` updated.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: C40 left red, test written whole (`TICKET-24-12-2026-06`, in the worktree artifacts) vs a list of exceptions in the test or a change of the guard or of the screen. 12 deliberately invalid fixtures are drawn by the screen and refused by the server; agreeing would break C21/C30 or weaken the guard. The `SKILL.md` examples all agree.
- DECISION FLAGGED FOR REVIEW: the runtime choices of the table above vs keeping the other copy.
- DECISION FLAGGED FOR REVIEW: the client keeps its own `types.ts` (`ui/helpers`) with one cast into the shared evaluator vs merging the two type files (not among the six).
- DECISION FLAGGED FOR REVIEW: plugin root shims deleted vs kept for deep importers.
- DECISION FLAGGED FOR REVIEW: type scale 12.8/13px -> `text-xs`, 13.6/15px -> `text-sm`, 19px -> `text-lg`; the SVG labels of the diagram use `text-[0.5rem]`, `text-[0.5625rem]`, `text-[0.6875rem]` vs a kit size that would not fit the boxes.
- DECISION FLAGGED FOR REVIEW: plot series take six kit text classes; avatars take eight kit fills (contrast computed by the spec); the 3D scene takes `white` and `cornflowerblue` by name; the visual document reads `background-color`, `accent-color`, `text-decoration-color` and `border-top-color` of the frame vs `--dcf-g-*`. The visual frame is now opaque (`bg-white dark:bg-gray-900`) instead of transparent.
- DECISION FLAGGED FOR REVIEW: `GU35` skips `*.spec.ts` (they carry the colours an agent sends).
- DECISION FLAGGED FOR REVIEW: the palette contract spec moved into the Gantt folder and covers only the Gantt.
- DECISION FLAGGED FOR REVIEW: assertions changed beyond names and paths, where the plan removes the thing: plot palette strings, stylesheet `@use` of the palette, avatar token expression, 3D numeric colours, B10/B17/B18 standards on the same points.
- DECISION FLAGGED FOR REVIEW: added 5 tests to `sanitize.spec.ts` and 1 to the plot spec vs changing `chat-move` C13, which counts tests of every renamed spec since the chat move (the echart tests removed in run C3 now count).
- DECISION FLAGGED FOR REVIEW: `GU42` proves the fence draws with no plugin state read, which is what the chat did before; the chat has no switch for it.

## Missing

- Gantt (S5) and, with it, the rest of C37.
- C40.
- Independent Verifier of `spec-lean` not dispatched. Nothing looked at in a browser.

## Documented symbols

`GenuiConditionState`, `evaluateWhen`, `isNodeVisible`, `isNodeEnabled`, `evaluateComputed`, `safeScheduleColor`, `MERMAID_DIAGRAM_KINDS`, `isGenuiNativeType`, `MAX_AXIS_TICKS`, `IGenuiPlotTheme.tones`, `AVATAR_COLORS`, `readVisualTheme`, module tags of `ui/public-api`, `ui/shell` and the moved themes, class comments of the moved components.

## Tokens

- implementer: not available

STATUS: BLOCKED - C40 is red and is not caused by the Gantt (`TICKET-24-12-2026-06`); every other S7/S8 check is closed, C37 red for the Gantt alone
