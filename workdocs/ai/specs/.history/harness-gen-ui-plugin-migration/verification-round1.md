# harness-gen-ui-plugin-migration verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 3ff065a0 (57 pass, 7 fail: C22, C24 to C27 no test ran, C37 fail, `Run genui` exit 1)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C6 | `genui-boundaries.test.ts` `GU6` | yes |
| C7 | `workspace.service.spec.ts` `GU7` | no - calls `GenuiActionEvents.notify` itself; the `accepted: true` step is untested |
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
| C28 | `chart.component.spec.ts` `GU28` | no - asserts the row count, not the data or series values |
| C29 | `chart.component.spec.ts` `GU29` | yes |
| C30 | `chart.component.spec.ts` `GU30` | yes |
| C31 | `chart-presets.test.ts` `GU31` | yes |
| C32 | `chart-presets.test.ts` `GU32` | yes |
| C33 | `chart.component.spec.ts` `GU33` | yes |
| C34 | `node.component.spec.ts` `GU34` and the moved component specs | yes |
| C35 | `genui-plugin-shape.test.ts` `GU35` | yes |
| C36 | `node.component.spec.ts` `GU36` | no - asserts `chartColors()`, not what the bars draw |
| C37 | `genui-plugin-shape.test.ts` `GU37` | no - not built (Gantt part): `node.component.ts:67` still imports `src/ui/gen-ui` |
| C38 | `plugin-structure.test.ts` `every plugin of the folder follows the rules` | yes |
| C39 | `genui-plugin-shape.test.ts` `GU39` | yes |
| C40 | `client-server-acceptance.test.ts` `GU40` | yes |
| C41 | `genui-plugin-shape.test.ts` `GU41` | yes |
| C42 | `fence.component.spec.ts` `GU42` | no - mounts the fence alone; nothing disables the plugin and the chat message is not rendered |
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
| An `echart` fence the server accepts throws while the chat renders it | Throwaway spec through client `resolveFenceSpec` and `block`: `{preset:'bar',series:[{label:'x'}]}` gives `TypeError: Cannot read properties of undefined (reading 'map')` at `chart-view.ts:111`; `{preset:'bar',data:[null]}` gives `TypeError ... reading 'label'` at `chart-view.ts:112`. The server resolver returns `series: []` / `data: []` for both; the client passes them raw. At `refactoring` the same build ran inside `try/catch` and showed the failed notice | skip non-objects and a missing `series[].data` in `chartView`; test both fences | |
| A `chart` node loses the colours the agent gives per datum on bars (and lines) | `node.component.ts` `chartColors` passes colours only when every datum has one: partial colours gave `colors undefined`. With all coloured, `buildApexBarOptions` returns 1 series and `distributed undefined`, so ApexCharts paints every bar by series with the first colour. `refactoring` drew each bar with `datum.color`. Breaks criterion 36 | colour by row (distributed bars or per-point `fillColor`, or a library input); assert the built options | |
| An untitled radar, scatter, funnel, heatmap or treemap chart is named by a raw key | `component.chart.type` in `src/frontend/src/assets/i18n/{en,pt}.json` holds only `bar`, `line`, `pie`, `radial`; the library builds `aria-label` from `component.chart.type.<type>` when there is no title | add the five keys in `en` and `pt` | |
| C7: no test fails when an accepted action stops notifying the service | With `genui-action.service.ts` `if (accepted)` forced false, `Run genuife` stayed green: 58 files, 812 tests (change reverted) | spec: answer `accepted: true` and assert `GenuiActionEvents.accepted` / the stream of that session | |
| C28 does not hold the values | `chart.component.spec.ts`: `expect(chart.data()).toHaveLength(series ? 4 : 2)`; swapped `x`/`y` or a wrong series name passes | assert the rows with `toEqual` per family | |
| C42 proves nothing about a disabled plugin | `fence.component.spec.ts` `GU42` mounts the fence and verifies no HTTP call | render the chat message with the plugin off and assert the output | |
| Gantt slice (S5) not built: C22 to C27 and the Gantt part of C37 | `proofs.md` rows "no test ran"; `GU37` fails on `node.component.ts:67`; `src/ui/gen-ui/components/genui-gantt` still exists, so `Run genui` exits 1 | build S5 once the packages it needs may be installed | |

## Notes (no fix demanded)

- Door 5: `genui-action.service.ts:5` imports `GenuiActionEvents` by a relative path into `src/ui/harness/workspaces/`, not from `@harness/ui` as the door says.
- `{type:'progress',value:150}`: the server resolver refuses it, the client draws it. Not in the closed list of C40's test because no fixture holds it. Not checked at `refactoring`.
- `scene3d` own colours became named colours (`cornflowerblue`, `white`), so `GU35` (hex and `rgb()` only) does not see them; they do not come from the kit palette.
- Progress ring: its accessible name is now the library's "Radial chart"; `node.label` is no longer in the name.
- C51's test accepts the new entry **or** the new path; criterion 51 says both.
- `workdocs/ai/artifacts/BUG-24-12-2026-03-genui-screen-draws-specs-the-skill-says-it-refuses.md`, listed as untracked in the worktree when the verification session started, was not there at its end. The Verifier did not remove it.
- Probes run: three own specs and more through both resolvers and the block (partial and full bar colours, untitled radar, series without data, `null` datum, progress 150, card with a `url()` accent: server drops it, client keeps it, and it only feeds a border colour). ApexCharts 8.10.1 escapes names in tooltips (read, not run).
- Skills used: `harness-plugin` (with `decorators.md`), `harness-ui-components`, `decaf-angular-component`, `decaf-angular-styling`. No browser, server or screenshot (withdrawn by the owner). Token counts: not available.
