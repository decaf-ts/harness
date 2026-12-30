# harness-gen-ui-plugin-migration verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 330356ab (63 pass, 0 fail)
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
| C23 | `tests/unit/plugins/gen-ui/gantt-rows.test.ts` `GU23` (boundaries 31/32 and 182/183, authored axis with tasks, far group), `gantt.component.spec.ts` `GU23` | yes |
| C24 | `gantt.component.spec.ts` `GU24` (two cases) | yes - content height and `autoHeight`; the maximum and the scroll are the library `min(height, 32rem)` rule, which jsdom cannot show (note) |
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
| C40 | `client-server-acceptance.test.ts` `GU40` | yes - exact closed list, the misread-date entry included; only literal fixtures are collected (note) |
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
| A `gantt` with a year below 100 that the server accepts freezes the page | Own, mounted in jsdom: one task `0099-12-31`..`0099-12-31`: server errors `[]`, `day` scale, the library view lands on year 31963, mount takes 44 s (2297 tick nodes). `0099-12-20`..`0100-01-10` kills the worker with `JavaScript heap out of memory` (2 GB); the server refuses that one with the wrong reason (`end must be after start`), the screen has no guard for it. `0050-01-01`..`0050-01-05`: server `[]`, 2.9 s, drawn as dates of 1949-1950. `0100-01-01` is normal (38 ms). No test has a year below 100. The old component capped its ticks (`MAX_AXIS_TICKS` 32). Such a date is unlikely from a model. Browser time not measured | refuse a task date before year 100 (or a higher floor) on server and screen, as the misread days are, with a case for each side |  |
| Round 5. An authored axis plus a far group froze the `day` and `hour` scales | Own: root `2027-03-01 07:00`..`19:00` plus a group in June 2029: `month`, 141 ms; root `2027-03-01`..`03-09` plus a group in February 1938: `month`, 36 ms | - | aa18a8c4 (tests 2d46ba66) |
| Dates the library reads as seconds froze the page (found after round 5) | Own mounts: `2001-09-17` (date and timed) 34-66 ms, `1966-10-23` (date and timed) 29-87 ms, `1965-01-01` + `2002-01-01` month view 1964-10..2002-03, 291 ms; `2001-09-12` refused by server and `misread` on screen. Axes are not passed to the library and are rightly not checked | - | 3a84486d (tests 2dfc1433) |
| Round 4. Impossible or mixed dates drawn; group axis in another format on 2024; `now` dropped; `tone` lost | Carried from round 5; the code added since leaves those paths as they were, and the cases in the specs are unchanged | - | 27db2895, 483cd7b5, 2800b29e, e00cf0f4, 7222dcab |
| Round 3. `progress` repair turn; Gantt slice not built | Carried from round 5 | - | 622eb7c9, 7c9e40d1, 0c8fea88 |
| Round 2. Flat table `details`, repeated labels, `scene3d` colour, difference list | Carried from round 5; its code is not in `7222dcab..HEAD` (the difference list gained only the misread entry) | - | 194b8275 |

## Notes

- A normal Gantt: the only change from `7222dcab` is that the scale now counts the tasks together with the authored axis. A wide root `axis` over a 4-day task gives a `month` view of those 4 days, as the README says. The view itself always comes from the tasks (clock charts: first to last task).
- `SKILL.md` says "when `axis` is omitted the range comes from the tasks", which suggests an authored `axis` sets the range. It never does; the README is the accurate text.
- The server refuses a few days it could draw: the library view adds 1 day, not the week that `limits.ts` states as "the margin of the view", so about six days at each edge of the window are refused without need (by arithmetic, not measured; the exact edge depends on the time zone). The bounds in skill, prompt and i18n match the code.
- Other limits probed with no freeze (jsdom): 100 years, 60 tasks spanning 100 years (0.6 s), 500 short tasks, year 9999. `validateSchedule` caps no row count.
- A `decaf-ui` spec of 100 years draws 1609 tick nodes; browser cost not measured.
- C40: fixtures built from variables are not collected (old behaviour of the test).
- C22, C25, C26, C27 tests read at HEAD: they assert the claimed values. C26 covers the English help only.
- Rows other than C22-C27 and C40 are carried from round 5. `7222dcab..HEAD` touches only Gantt code, `limits`, `schedule-data`, two i18n keys, the Gantt lines of prompt and skill, two READMEs and tests; C31, C35, C39, C41 and C43 read those files and pass in `proofs.md` at HEAD.
- `code-reviewer` scripts on `7222dcab..HEAD`: 95/100, approve, one medium (`!` in a spec). Scan of the added lines of `refactoring..HEAD` for secrets (pattern grep): nothing.
- No browser, server or story (withdrawn). Throwaway probes deleted; worktree clean at 330356ab. Token counts: not available.
