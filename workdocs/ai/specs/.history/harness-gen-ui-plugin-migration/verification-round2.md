# harness-gen-ui-plugin-migration verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 9a54c044 (57 pass, 7 fail: C22, C24 to C27 no test ran, C37 fail, `Run genui` exit 1)
**Verifier**: independent sub-agent (author != verifier)

Without S5 the verdict would still be FAIL (four open findings).

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C6 | `genui-boundaries.test.ts` `GU6` | yes |
| C7 | `genui-action.service.spec.ts` `GU7` (two cases), `workspace.service.spec.ts` `GU7` | yes |
| C8 | `harness-file-preview.component.spec.ts` `GU8` | yes |
| C9 | `harness-file-preview.component.spec.ts` `GU9` (two cases) | yes |
| C10 | `genui-boundaries.test.ts` `GU10` | yes |
| C11 | `block.component.spec.ts` `GU11` | yes |
| C12 | `panel-dock.component.spec.ts` `GU12` | yes |
| C13 | `action-provenance.component.spec.ts` `GU13` | yes |
| C14 | `block.component.spec.ts` `GU14` | yes |
| C15 | `fence.component.spec.ts` `GU15` | yes |
| C16 | `node.component.spec.ts` `GU16` | yes |
| C17 | `node.component.spec.ts` `GU17` | yes |
| C18 | `node.component.spec.ts` `GU18` | yes |
| C19 | `block.component.spec.ts` `GU19` | yes |
| C20 | `block.component.spec.ts` `GU20` | yes |
| C21 | `block.component.spec.ts` `GU21` | yes |
| C22 | `run genuife` `GU22` (no such test) | no - not built |
| C23 | `gantt-rows.test.ts` `GU23` | no - not built |
| C24 | `run genuife` `GU24` (no such test) | no - not built |
| C25 | `run genuife` `GU25` (no such test) | no - not built |
| C26 | `run genuife` `GU26` (no such test) | no - not built |
| C27 | `run genuife` `GU27` (no such test) | no - not built |
| C28 | `chart.component.spec.ts` `GU28` | yes |
| C29 | `chart.component.spec.ts` `GU29` | yes |
| C30 | `chart.component.spec.ts` `GU30` | yes |
| C31 | `chart-presets.test.ts` `GU31` | yes |
| C32 | `chart-presets.test.ts` `GU32` | yes |
| C33 | `chart.component.spec.ts` `GU33` | yes |
| C34 | `node.component.spec.ts` `GU34` and the moved component specs | no - `scene3d.component.spec.ts` injects its own `rgb()` classes, so the colour the engine really gets is not held |
| C35 | `genui-plugin-shape.test.ts` `GU35` | yes |
| C36 | `colors.spec.ts` `GU36`, `node.component.spec.ts` `GU36` | yes |
| C37 | `genui-plugin-shape.test.ts` `GU37` | no - not built (Gantt part): `node.component.ts:67` still imports `src/ui/gen-ui` |
| C38 | `plugin-structure.test.ts` `every plugin of the folder follows the rules` | yes |
| C39 | `genui-plugin-shape.test.ts` `GU39` | yes |
| C40 | `client-server-acceptance.test.ts` `GU40` | no - the closed list got `progress` 150, a difference criterion 40 does not name |
| C41 | `genui-plugin-shape.test.ts` `GU41` | yes |
| C42 | `plugin.spec.ts` `GU42` | yes |
| C43 | `charts-entry-is-lazy.test.ts` `GU43` | yes |
| C44 | `slots-entry.test.ts` `has no root folder nor alias of its own` | yes |
| C45 | `slots-entry.test.ts` `exports from the entry every name the old one did` | yes |
| C46 | `slots-entry.test.ts` `draws the five regions of the shell`; `slot-outlet.component.spec.ts` | yes |
| C47 | `slots-entry.test.ts` `is where every layout and page model takes its base` | yes |
| C48 | the moved slot specs, `page-slots.contract.spec.ts`, settings `layout-contract.spec.ts` | yes |
| C49 | `plugin-structure.test.ts` `shared-import` and `direct-form` cases | yes |
| C50 | `slots-entry.test.ts` `brings no settings component` | yes |
| C51 | `slots-entry.test.ts` `is what %s names` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| New. A server-accepted fence with `computed`, a computed reference and a table with flat `details` throws while the screen draws it | Throwaway spec at 9a54c044: `{computed:[{id:'k',expr:'1'}], items:[{type:'table',columns:['a'],rows:[['x'],['y']],details:[{type:'text',content:'d'}]},{type:'chart',kind:'bars',data:[{label:'A',value:{$computed:'k'}}]}]}` gives `TypeError: nodes.forEach is not a function` (`shared/genui/walk-spec.ts:28`, reached from `getComputedInputIds`); server resolver: accepted. The same chart with `details:[[node]]` draws. `refactoring` `evaluateComputed` walks no node (read). `wellFormed` does not fit the entries of `details` to lists | skip a `details` entry that is no list, in `walkGenuiNodes` or `wellFormed`; test that fence | |
| New. A chart with a repeated label loses values | `chart` bars `A:1, A:2, B:3` reaches `buildApexBarOptions` as categories `["A","B"]`, data `[2,3]`; with colours, series `A:[2,null]`, `B:[null,3]`: the value 1 is gone (library `seriesValues` keeps the last row of a category). Server accepts it. `refactoring` drew one row per datum. `echart` and line use the same library grouping (read) | give repeated labels distinct categories before the library; assert three marks | |
| New, from the round 1 fixes. `scene3d` gets a colour Three cannot parse (by reading, not run in a browser) | `theme.ts` `meshColor: "text-primary"`; `src/ui/harness/styles/tokens.css:133` `--dcf-harness-color-primary: oklch(0.24 0 0)` (dark `oklch(0.9 ...)`), mapped to `--color-primary` by `styles/variables.css:35`; a computed `color` keeps `oklch()`; `THREE.Color.setStyle` documents only rgb, hsl, hex and names, so the material keeps its default white under white light. `refactoring` used `0x6c8cff`, 3ff065a0 `cornflowerblue`. `three` is not installed here | convert to sRGB before the engine (as the library `resolveColor` does with a canvas) or use a colour Three parses; test with an `oklch()` value | |
| New. The list of allowed server/client differences was widened | `client-server-acceptance.test.ts` adds `{type:'progress',value:150}` (server refuses, client draws); criterion 40 names criteria 15, 21, 27, 30 and unsafe input only | the owner accepts the entry, or the client refuses it | |
| Gantt slice (S5) not built: C22 to C27 and the Gantt part of C37 | `proofs.md` rows "no test ran"; `GU37` fails; `src/ui/gen-ui` still exists, so `Run genui` exits 1 | build S5 once the packages it needs may be installed | |
| Round 1. A server-accepted `echart` fence throws | own fuzz: `echart`, 300 mutations, 0 throws | - | 5e157c29 |
| Round 1. Datum colours of `chart` bars and lines lost | built options: all and partial colours paint each bar and slice; line and multi-series list them under the chart; none and `""` keep one series in the kit palette (repeated labels: see above) | - | 5e157c29 |
| Round 1. Untitled chart named by a raw key | `component.chart.type` holds the nine keys in `en` and `pt` | - | 0a1d6aee |
| Round 1. C7 untested | `genui-action.service.spec.ts` asserts `accepted()` for both answers (read) | - | 9a54c044 |
| Round 1. C28 loose | `toEqual` on the rows | - | 5e157c29 |
| Round 1. C42 proved nothing | `plugin.spec.ts` renders the chat message with no active plugin | - | 9a54c044 |

## Notes (no fix demanded)

- Round 1 notes closed at 9a54c044: `GenuiActionEvents` is imported from `@harness/ui`; the progress ring group carries `node.label`; C51 asserts entry and path. The `progress` 150 note became the list entry (finding above). The `scene3d` named-colour note became the `scene3d` finding.
- The ring falls back to the untranslated `'progress'` as its accessible name.
- One-series `echart` written with `series` and datum colours lists them under the chart, not painted (read). `refactoring` ignored those colours.
- A `chart` node with `series` and no `data` is accepted and draws no values; `refactoring` read only `data` too.
- Fuzz at HEAD, 15 wrong values per member: `chart`, `echart`, `choices`, `quiz`, `schedule`, `map`, `diagram`, `x-post`, `plot`, `list`, `blocks` threw nothing; `table` threw, from the `details` entry of its base fixture (finding above).
- Templates compared with `refactoring`: `svg`, `visual`, `mermaid` - no difference; themes and classes differ by names, imports and kit classes.
- Fixes `3ff065a0..HEAD`: besides `scene3d`, no change of a normal block found. The GU42 case and the chart half of GU36 moved to `plugin.spec.ts` and `colors.spec.ts`, not dropped.
- Rows whose tests the range did not touch are carried from round 1. Changed: C7, C28, C34, C36, C40, C42, C51, re-read. Other cases in the changed spec files were not edited.
- Skills: none invoked; `verify.md` followed. No browser, server or screenshot (withdrawn). Token counts: not available.
