# harness-gen-ui-plugin-migration verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 7222dcab (63 pass, 0 fail)
**Verifier**: independent sub-agent (author != verifier)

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
| C22 | `gantt.component.spec.ts` `GU22` (four cases) | yes - read-only, no toolbar, the seven row members, progress 60 / absent / 150, tone colours and `color` over `tone` |
| C23 | `tests/unit/plugins/gen-ui/gantt-rows.test.ts` `GU23`, `gantt.component.spec.ts` `GU23` | yes |
| C24 | `gantt.component.spec.ts` `GU24` (two cases) | yes - content height and `autoHeight`; the maximum and the scroll are library CSS that jsdom cannot show (note) |
| C25 | `gantt.component.spec.ts` `GU25` (two cases) | yes |
| C26 | `gantt.component.spec.ts` `GU26` | yes |
| C27 | `gantt.component.spec.ts` `GU27`; `gantt-rows.test.ts` `GU27` (impossible and mixed dates) | yes - the screen case shows the empty state, the unit cases hold which dates are not valid |
| C28 | `chart.component.spec.ts` `GU28` | yes |
| C29 | `chart.component.spec.ts` `GU29` | yes |
| C30 | `chart.component.spec.ts` `GU30` | yes |
| C31 | `chart-presets.test.ts` `GU31` | yes |
| C32 | `chart-presets.test.ts` `GU32` | yes |
| C33 | `chart.component.spec.ts` `GU33` | yes |
| C34 | `node.component.spec.ts` `GU34`, the moved component specs, `scene3d.component.spec.ts` `hands the engine an sRGB number when the computed colour is one it cannot parse` | yes |
| C35 | `genui-plugin-shape.test.ts` `GU35` | yes |
| C36 | `colors.spec.ts` `GU36`, `node.component.spec.ts` `GU36` | yes |
| C37 | `genui-plugin-shape.test.ts` `GU37` | yes |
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
| A `gantt` the server accepts still freezes the conversation: the 100 year bound does not limit the `hour` and `day` scales (round 4 finding, closed only for the `month` scale) | The main chart takes its scale from the authored root `axis`, but holds the tasks of a group with its own axis in the same format, which may be far from it (`helpers/gantt-rows.ts`, `authored`). Root axis `2026-11-01`..`2026-11-08` plus a group axis in Jan 1930: `validate` errors `[]`, `day` scale over 96 years, the jsdom mount dies with `JavaScript heap out of memory`. Group in 2006: 7630 ticks, 5.7 s. Root axis `2026-01-01 08:00`..`18:00` plus a group one year later: errors `[]`, `hour` scale, 8904 ticks, 8.3 s (one month later: 840, 0.2 s). The same 1930 group with no root axis takes `month`, 1167 ticks, 1.8 s. No test fails. Browser time not measured | take the scale from what the chart really spans (the tasks together with the authored axis), or bound the ticks per scale; add the authored-axis plus far group case |  |
| Round 4. A `gantt` with impossible or mixed dates was drawn | Own: `2025-02-29`, `2026-04-31 10:00`..`11:00`, `2026-01-02`..`2026-01-02 10:00` give 0 rows and are refused by the server; `2024-02-29` gives 1 row | - | 27db2895 |
| Round 4. A group axis in another time format landed on 1 Jan 2024 beside the 2026 dates | Own: date-and-time tasks of 2027 plus a `Shift` group 06:00-22:00: two charts, `datetime`/`day` and `clock`/`hour`; server errors `[]` | - | 483cd7b5 |
| Round 4. `now`/`nowLabel` dropped and the viewer's today marked | Own: root `2027-03-10 12:00` "Cut" and group `13:45` both reach `nows`; the template writes them as text and turns both today marks off | - | 2800b29e |
| Round 4. A task colour given by `tone` was lost | Own: `tone: warning` gives `var(--color-warning-700)`; `tone: danger` with `color: #123456` gives `#123456`; `constructor` gives no colour | - | e00cf0f4, 7222dcab |
| Round 3. A `progress` past 0 or 100 got the agent no repair turn | Carried from round 4; `14717466..HEAD` does not touch it | - | 622eb7c9 |
| Round 3. The Gantt slice (S5) was not built | Built and mounted here | - | 7c9e40d1, 0c8fea88 |
| Round 2. Flat table `details` threw; repeated labels lost values; `scene3d` colour; widened difference list | Carried from round 4; `14717466..HEAD` does not touch their code (the difference list gained only the 100 year entry) | - | 194b8275 |

## Notes

- For a normal Gantt (one time format, plausible years) the fixes change: `tone` paints the bar; an authored `now` is a text line and the today marks go off; nothing valid found refused by the server, and exactly 100 years is accepted.
- The round 4 finding on the mistyped year itself (`0226-01-01`) is closed by 325897ed: server refuses and the screen mounts no chart.
- The server span check also reads authored axes, the screen only the tasks; a wide root `axis` alone is refused by the server and drawn by the screen over the tasks.
- A `24:00` milestone is refused by the server and drawn by the screen.
- `GU37` matches an alias key `"@harness/gen-ui":` but not `"@harness/gen-ui/*":` (old test, no such key exists).
- Rows other than C22-C27, C35, C37, C40 are carried from round 4: `14717466..HEAD` changed only the Gantt, its helpers, two i18n keys, the Gantt lines of prompt and skill, `limits`/`schedule-data`, and added cases to `gantt.component.spec`, `gantt-rows`, `guard` and `client-server-acceptance`.
- C24 (CSS maximum not visible in jsdom), C26 (English help only) and the single-click behaviour of round 4 notes still apply.
- `code-reviewer` scripts on `14717466..HEAD`: 95/100, one medium (`!` in a spec). Scan of added lines for secrets: nothing.
- No browser, server or story (withdrawn). Throwaway probes deleted; worktree clean. Token counts: not available.
