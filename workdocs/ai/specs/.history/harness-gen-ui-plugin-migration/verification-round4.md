# harness-gen-ui-plugin-migration verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 14717466 (63 pass, 0 fail)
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
| C22 | `gantt.component.spec.ts` `GU22` (three cases) | yes - read-only, no toolbar, seven row members, 60, absent, 150; `tone` is not tried (finding) |
| C23 | `tests/unit/plugins/gen-ui/gantt-rows.test.ts` `GU23`, `gantt.component.spec.ts` `GU23` | yes |
| C24 | `gantt.component.spec.ts` `GU24` (two cases) | yes - content height and `autoHeight`; the maximum and the scroll are library CSS that jsdom cannot show (note) |
| C25 | `gantt.component.spec.ts` `GU25` (two cases) | yes |
| C26 | `gantt.component.spec.ts` `GU26` | yes |
| C27 | `gantt.component.spec.ts` `GU27` | no - tries only the words `soon`/`later`; a date that does not exist is drawn (finding) |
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
| A `gantt` with no valid date is drawn instead of showing the empty state (criterion 27) | Screen path (`wellFormed`, then the component): `start`=`end`=`2026-02-31` draws one bar on 3 Mar 2026; `2026-13-45`..`2026-13-46` draws 14-15 Feb 2027; no empty state. `helpers/gantt-rows.ts` `parse` checks the shape only and `new Date` rolls over. Same code lets `08:00`..`2026-01-02` draw from 2024 to 2026 | refuse a value whose parts do not round-trip, and a task whose `start` and `end` differ in format; add those rows to `GU27` |  |
| A group with its own `axis` in another time format puts its tasks on 1 Jan 2024 beside the 2026 dates | Server accepts (`validateGenuiSpec` ok) and `SKILL.md` offers a group `axis`: a date task plus a group `axis` 08:00-18:00 with a 09:00 task draws `month` scale from Oct 2023 to Dec 2026. The deleted Gantt drew each such group on its own axis | give such a group its own chart, or map it onto a day the root axis holds, or withdraw group `axis` from the skill, prompt and validator with the owner's word |  |
| The `now` and `nowLabel` of a `gantt` are dropped and the viewer's today is marked instead | `ganttRows` never reads them; `gantt.component.html` sets `showTodayLine`/`showTodayMarker` from the clock of the browser. `now: 2026-11-03, nowLabel: Freeze` -> no `Freeze` text, `showTodayLine` true. `SKILL.md` still says `now`/`nowLabel` reference lines; the deleted Gantt drew them | draw the authored `now`, or (library cannot) a library ticket, today line off and the skill/prompt corrected, with the owner's word |  |
| A mistyped year freezes the conversation | `start: 0226-01-01, end: 2026-01-05`: server `ok=true`, screen accepts; the library draws 21606 month ticks and the mount took 93.6 s in jsdom (year 1026: 12006 ticks, 18.9 s; 1926: 1206, 0.6 s). The deleted Gantt capped its ticks at 32 (2 for this input). Browser time not measured | bound the span the node may draw (or show the empty/failed state above it); add the case |  |
| A task colour given by `tone` is lost | Server accepts `tone: success`; `ganttRows` reads only `color`, so the bar has the default colour. Criterion 22 asks for the colour of each row, `SKILL.md` lists `tone`, the deleted Gantt painted it | map `tone` to the kit colour in `ganttRows`; assert it in `GU22` |  |
| Round 3. A `progress` past 0 or 100 got the agent no repair turn | Own examples through `fenceFailures`: ring 1e9, -0.0001, a lone component root 101, `row`>`col`>`card` 250, table `details` 200: each one `value_out_of_range` with its node path; 0 and 100: none | - | 622eb7c9 |
| Round 3. The Gantt slice (S5) was not built | Own probe mounts `ngx-decaf-harness-gen-ui-gantt` with the library Gantt (group, clock and date rows); `src/ui/gen-ui` is gone and no import of it remains (own `grep`) | - | 7c9e40d1, 0c8fea88 |
| Round 2. A fence with `computed` and flat table `details` threw | `194b8275..HEAD` does not touch the normalizer; `malformed-spec.spec.ts` keeps the case and passes at HEAD (not probed again) | - | 194b8275 |
| Round 2. A repeated label lost values | `chart-view.ts` changed only the empty label of an unlabelled datum, applied before `distinctLabels` (read); `GU28`/`GU29` pass at HEAD | - | 194b8275 |
| Round 2. `scene3d` got a colour Three cannot parse | Diff read: a transparent pixel now keeps the engine default; spec covers it and the lights | - | 194b8275 |
| Round 2. The server/client difference list was widened | `progress` entry still gone (two new `gantt` entries: see notes) | - | 194b8275 |

## Packages

`package-lock.json`, parsed: against `194b8275` it adds only `@worktile/gantt`, `date-fns`, `@date-fns/tz`, `html2canvas`, `css-line-break`, `text-segmentation`, `utrie`, `base64-arraybuffer`; nothing removed, no version changed. Against `refactoring` it also adds `@types/twitter-text` (commit a1387529, with `twitter-text` declared in `plugins/gen-ui`, an earlier slice); no version changed.

## Notes (no fix demanded)

- A single click on a bar sends nothing (library: the bar answers only a double click, which opens a details panel); a click on the side row or Enter/Space does. A second click on the same row does not send again.
- C24: the 32rem maximum and the inner scroll rest on the library stylesheet (`height:min(content,32rem)`), seen in the bundle, not on a screen.
- An authored root `axis` picks the scale only; the timeline spans the tasks.
- C40: the closed list gained two `gantt` entries (progress 150, no valid date), categories the check's text does not name (it names criteria 21 and 30, guards, unsafe input, `decaf-ui-bad`).
- `GU26` asserts the English help only; the Portuguese text names no editing action (read).
- A lone `rows: [null]`, `rows: 5` or null item makes `ganttRows` throw if handed raw; the screen path (`wellFormed`) removes them first, so the empty state shows.
- Rows other than C22-C27, C35, C37 are carried from round 3: `194b8275..HEAD` changed `chart-view.ts` (empty labels), `node.component` (Gantt tag only), and added cases to `chart-presets`, `scene3d`, `client-server-acceptance`, `malformed-spec`; slot proofs untouched.
- `code-reviewer` scripts on `194b8275..HEAD`: 75/100, one "critical" SQL concatenation in `en.json`, a translation file: false positive. Manual scan for secrets: nothing.
- No browser, server or story (withdrawn). Throwaway probes deleted; worktree clean.
