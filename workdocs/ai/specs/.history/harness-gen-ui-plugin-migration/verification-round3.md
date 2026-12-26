# harness-gen-ui-plugin-migration verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 194b8275 (57 pass, 7 fail: C22, C24 to C27 no test ran, C37 fail, `Run genui` exit 1)
**Verifier**: independent sub-agent (author != verifier)

Without S5 the verdict would still be FAIL (one open finding).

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
| C34 | `node.component.spec.ts` `GU34`, the moved component specs, `scene3d.component.spec.ts` `hands the engine an sRGB number when the computed colour is one it cannot parse` | yes |
| C35 | `genui-plugin-shape.test.ts` `GU35` | yes |
| C36 | `colors.spec.ts` `GU36`, `node.component.spec.ts` `GU36` | yes |
| C37 | `genui-plugin-shape.test.ts` `GU37` | no - not built (Gantt part): `node.component.ts:67` still imports `src/ui/gen-ui` |
| C38 | `plugin-structure.test.ts` `every plugin of the folder follows the rules` | yes |
| C39 | `genui-plugin-shape.test.ts` `GU39` | yes |
| C40 | `client-server-acceptance.test.ts` `GU40` | yes |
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
| New, from the round 2 fixes. A `progress` past 0 or 100 in a fence no longer gets the agent a repair turn, while the code and the new test say the agent is told | Throwaway run of `fenceFailures` on a fence `{"items":[{"type":"progress","value":150}]}`: at HEAD `[]` (`backend/fences/feedback.ts` `fenceFailureDetail` returns null once `spec` is non-null); at 9a54c044 one failure, `error=invalid_spec`, `items[0]: type 'progress' requires value (number 0..100)`. Same at HEAD for -1, 1e300, two bars, and one nested in `card`, `tabs`, `list`, table `details`. `guard.ts` `partialRepairGenuiSpec` doc says "the agent is still told"; the case `accepts progress ... and still tells the agent` asserts only `processed.errors`, which this channel no longer reads | report the clamped value in the feedback (or the owner accepts the silent clamp and the comment and test name say so); assert `fenceFailures` | |
| Gantt slice (S5) not built: C22 to C27 and the Gantt part of C37 | `proofs.md` rows "no test ran"; `GU37` fails; `src/ui/gen-ui` still exists, so `Run genui` exits 1 | build S5 once the packages it needs may be installed | |
| Round 2. A server-accepted fence with `computed` and flat table `details` threw | own block probe: flat `['x',7,{}]`, `details: {}`, mixed and doubly nested details, broken `tabs`, `accordion`, `carousel`, `list`, `card`, `compare`, each with 5 shapes of `computed` and a `when`: 0 throws | - | 194b8275 |
| Round 2. A repeated label lost values | own probe of the built options: `gauge`, `funnel`, `treemap`, `heatmap`, `area`, `bigline`, `scatter`, chart `line`, horizontal coloured `bars`, ragged series named `s` and `s `: every datum is a mark | - | 194b8275 |
| Round 2. `scene3d` got a colour Three cannot parse | `engineColor` paints it on a canvas and hands the number over; meshes, lights and background go through it (read; the spec mocks the canvas and asserts the number; not run in a browser) | - | 194b8275 |
| Round 2. The list of server/client differences was widened | the `progress` entry is gone; own cases: server and client both accept, the server holds the value at 0 or 100, the screen holds it through `progressValue` | - | 194b8275 |

## Notes (no fix demanded)

- `scene3d` `background` outside what a canvas parses, or `transparent`, is now painted black (by reading: a canvas ignores an invalid `fillStyle` and keeps black, and a transparent pixel reads 0,0,0); before, Three kept its default. The client draws the fence as written, so the server colour guard does not stop it. Such values are outside the accepted colour forms.
- The new `scene3d` case asserts the mesh colour only, not the light colour, and is indented unlike its neighbours.
- A colour test of `colors.spec.ts` lost its `GU36:` prefix; C36 keeps other `GU36` cases.
- Repeated labels get trailing spaces in the categories and in the library data table cells; visually and in accessible names they trim away (by reading, no browser).
- An `echart` datum without a label shows `undefined` on the axis; the server refuses it and the line builder did the same before (read).
- Progress ring and bar without a label are now named `Progress` / `Progresso`.
- Still true from round 2: one-series `echart` with `series` and datum colours lists them under the chart, not painted; a `chart` node with `series` and no `data` draws no values.
- C23: `gantt-rows.test.ts` passes on the pure function; nothing draws with it until S5.
- Rows whose tests `9a54c044..HEAD` did not change are carried from round 2; changed spec files (`malformed-spec`, `colors`, `node.component`, `scene3d`, `client-server-acceptance`) were re-read.
- Skills: none invoked; `verify.md` followed. No browser, server or screenshot (withdrawn). Token counts: not available.
