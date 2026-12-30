# P3: mock session "Gen UI components"

Commit: `6f19525d DECAF-895 test(stories): add the Gen UI components mock session with live answers by tag`
(branch `refactoring`, not pushed). No browser validation, no screenshots, no server touched.

## Files

- `src/ui/stories/pages/sessions/gen-ui-components.ts` (new): 65 turns, one per `COMPONENT_SCHEMAS` type,
  alphabetical, `words: []`.
- `src/ui/stories/pages/sessions/index.ts`: session added before `emptySession`.
- `src/ui/stories/pages/mock-server.ts`: `answerFor` order is exact `ask`, then `words`, then whole-token
  one-word `ask` (longest first), then default. Nothing specific to Gen UI.
- `src/ui/stories/pages/gen-ui-components.spec.ts` (new): asks, guard and client resolution, block
  render, live answers. No existing spec changed (none counts sessions or turns).

Documented: module headers of the two new files, `genUiComponents`, `answerFor`.

## Commands (final runs)

| Command | Exit | Result |
|---|---|---|
| `npm run test:frontend -- '../ui/stories/pages/*.spec.ts'` | 0 | 3 files, 156 tests |
| `npx eslint src/ui/stories/pages` | 0 | no issues |
| `npm run storybook:types` | 0 | clean |
| `npx vitest run tests/unit/plugins/gen-ui/story-sessions.test.ts --maxWorkers=2` | 0 | 4 tests |

Earlier red runs, all fixed: Angular compiler refused the guard source (TS4111); gantt milestone
without `end`; `choices` with `submit` without `action`; `ResizeObserver` missing in jsdom; `chart`
series-only nodes showing "No chart data".

## What the render test does not prove

jsdom has no layout, canvas, WebGL or script loading, and the test does not wait for every deferred
block. For `mermaid`, `scene3d`, `map`, `chart`, `echart`, `audio` and `video` it only proves that the
node mounts without the fallback or a synchronous error text.

## Types that will not look right offline

- `audio`, `video`: the Storybook serves no audio or video file and the guard refuses `data:` sources.
  The paths `/assets/media/sample.mp3` and `.mp4` do not exist, so the players are empty (video keeps
  its poster).
- `mermaid`: engine not installed, shows its error text (known).
- `scene3d`: `three` is not installed; expect the loading or error text (not verified in a browser).
- `map`: `maplibre-gl` is not installed; expect the offline coordinate map.
- Images use `/assets/...` files from the Storybook `staticDirs` (not checked in a browser).

## Components that looked wrong (not fixed, no ticket written)

- `chart`: the node reads only `data`; `series` and `stacked` are ignored, so a series-only chart shows
  "No chart data" although the schema allows it (`node.component.ts`, `chartData`).
- `file-tree`: a nested child without `type` is not drawn; with `type: 'file'` or `'dir'` it is drawn as
  a node of an unknown component type (`node.component.html`, `@case ("file-tree")`).
- `popover`: `trigger` and `placement` are ignored; it is a plain `<details>`.
- `icon`: only `check`, `x`/`close`, `heart`, `star` have a glyph; every other name draws `◆`.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: the `chart` turn shows no `series`/`stacked` variant vs showing them and
  letting the block print "No chart data". The block must render without its error state.
- DECISION FLAGGED FOR REVIEW: the `file-tree` turn keeps nested children without `type` (hidden today,
  correct once the component is fixed) vs giving them `type` and drawing the unknown-component fallback.
- DECISION FLAGGED FOR REVIEW: the spec imports the guard from the built `@decaf-ts/harness-genui/shared`
  vs the source, which the Angular compiler refuses. The plugin build must be current (it was). The
  source guard is still covered by `tests/unit/plugins/gen-ui/story-sessions.test.ts`.
- `bin/vite-runner.mjs` sets 8 workers from free memory and overrides `VITEST_MAX_WORKERS`; only 3 spec
  files ran.
- `graphify update .` ran before the commit; `graphify-out/` is git-ignored, so nothing was staged.

## Tokens

- implementer: not available

STATUS: DONE
