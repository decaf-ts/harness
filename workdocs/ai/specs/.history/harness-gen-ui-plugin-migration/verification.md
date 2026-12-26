# harness-gen-ui-plugin-migration verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 68df8d72 (69 pass, 0 fail)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/unit/structure/stories.test.ts` `GU1: serves on 6007 with the styles, the texts and the palettes of the application` | yes - asserts port 6007, the storybook/build-storybook styles equal to `build.options.styles` in order, the tailwind import, the i18n prefix and the light/dark colorScheme toolbar; config-level check (no server started) and it does not assert the plugin catalogs glob, which I read in `preview.ts` |
| C2 | `tests/unit/structure/stories.test.ts` `GU2: reads the stories of the plugins and of the core UI by pattern` | yes - asserts the literal globs in `main.ts` and more than 60 story files found |
| C3 | `tests/unit/structure/stories.test.ts` `GU3: holds every moved story, with its title and its variations` and `npm run storybook:build` | yes - GU3 checks each moved file's title and exported story names in source and bans the dropped for-angular imports; I also compared `dist/storybook/index.json` from the build with `stories.moved.json` (61 titles and every story name, no orphans; `atFileServiceStub` is excluded by `excludeStories` and is not a story). The guard itself does not read `index.json` (note) |
| C4 | `tests/unit/structure/stories.test.ts` `GU4: stays out of the application and of the plugins that are published` | yes - TS programs of `tsconfig.app.json`, browser-app and every plugin tsconfig hold no `*.stories.ts`, `*.stories.spec.ts` nor `src/ui/stories/` helper |
| C5 | `tests/unit/structure/stories.test.ts` `GU5: puts a story in the folder of the component it shows` | yes - reads `component:` from each story and requires the component class in the same folder |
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
| C22 | `gantt.component.spec.ts` `GU22` (four cases) | yes - read-only, no toolbar, the seven row members, progress 60 / absent / 150, tone colours and `color` over `tone`; range only added the year-100 refusal cases |
| C23 | `tests/unit/plugins/gen-ui/gantt-rows.test.ts` `GU23` (boundaries 31/32 and 182/183, authored axis with tasks, far group), `gantt.component.spec.ts` `GU23` | yes - own probes at HEAD: `0099-12-01`..`0099-12-31` day, `0099-12-01`..`0100-01-10` week, `0099-01-01`..`0100-01-01` month; the fixed `days`/`utcDayNumber` no longer read low years as 19xx |
| C24 | `gantt.component.spec.ts` `GU24` (two cases) | yes - content height and `autoHeight`; the maximum and the scroll are the library `min(height, 32rem)` rule, which jsdom cannot show (note) |
| C25 | `gantt.component.spec.ts` `GU25` (two cases) | yes |
| C26 | `gantt.component.spec.ts` `GU26` | yes |
| C27 | `gantt.component.spec.ts` `GU27`; `gantt-rows.test.ts` `GU27` (impossible and mixed dates) | yes - the screen case shows the empty state, the unit cases hold which dates are not valid; own probe of the new below-100 refusal: `0099-12-31`, `0001-01-01`, `0050-01-05` and milestone `0099-12-31` show `misread` and mount no library; `0100-01-01` mounts |
| C28 | `chart.component.spec.ts` `GU28` | yes |
| C29 | `chart.component.spec.ts` `GU29` | yes |
| C30 | `chart.component.spec.ts` `GU30` | yes |
| C31 | `chart-presets.test.ts` `GU31` | yes - range touched only the gantt lines of `SKILL.md` and `prompts.ts`; the echart line and diagnostics assertions are unchanged |
| C32 | `chart-presets.test.ts` `GU32` | yes |
| C33 | `chart.component.spec.ts` `GU33` | yes |
| C34 | `node.component.spec.ts` `GU34`, the moved component specs, `scene3d.component.spec.ts` `hands the engine an sRGB number when the computed colour is one it cannot parse` | yes - range changed only the unused `NgStyle` import of `social-post.component.ts` |
| C35 | `genui-plugin-shape.test.ts` `GU35` | yes - production files hold no token/hex/rgb and no palette; range excludes `*.stories.ts` from the scan and the 7 story files excluded carry only hex colours inside agent-spec fixtures (data, as the criterion note allows) |
| C36 | `colors.spec.ts` `GU36`, `node.component.spec.ts` `GU36` | yes |
| C37 | `genui-plugin-shape.test.ts` `GU37` | yes |
| C38 | `plugin-structure.test.ts` `every plugin of the folder follows the rules` | yes - `plugin-rules.ts` skips only `*.stories.ts` / `*.stories.spec.ts`; no non-story file is hidden |
| C39 | `genui-plugin-shape.test.ts` `GU39` | yes |
| C40 | `client-server-acceptance.test.ts` `GU40` | yes - exact closed list; the new `0100-01-01` literal fixture is accepted by both sides, the below-100 cases are built from variables and are refused by the server and shown as `misread` by the screen |
| C41 | `genui-plugin-shape.test.ts` `GU41` | yes |
| C42 | `plugin.spec.ts` `GU42` | yes |
| C43 | `charts-entry-is-lazy.test.ts` `GU43` | yes - new stories do not sit in the shell graph; `@decaf-ts/for-angular/charts` still only behind `@defer` |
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
| A `gantt` with a year below 100 that the server accepts freezes the page | Own probes at HEAD: server refuses `0050-01-01`, `0099-12-31`, `0099-12-20..0100-01-10`, `0099-12-31 08:00`, milestone `0099-12-31` and `0001-01-01` with only the before-0100 reason, accepts `0100-01-01` (date and datetime) and `9999-12-31`; screen `ganttRows` marks all below-0100 dates and a below-100 milestone `misread`; mounts in jsdom: `0100-01-01` 148 ms, `0100-06-15..20` 39 ms, `0500` 32 ms, `0999-12-31..1000-01-01` 24 ms, `1500` 30 ms, `1899..1900` 26 ms, `1966-10-23` 26 ms, `9999` 23 ms, `0100` datetime 50 ms, axis `0050`/`0099` with a year-100 task 23/20 ms, 200 tasks at year 100 31 ms, 100 years from `0100` 308 ms; below-100 cases mount no library | refuse a task date before year 100 on server and screen, as the misread days are, with a case for each side | b6894f85 (tests 51f0b09c) |
| Round 5. An authored axis plus a far group froze the `day` and `hour` scales | Own: root `2027-03-01 07:00`..`19:00` plus a group in June 2029: `month`, 141 ms; root `2027-03-01`..`03-09` plus a group in February 1938: `month`, 36 ms | - | aa18a8c4 (tests 2d46ba66) |
| Dates the library reads as seconds froze the page (found after round 5) | Own mounts at round 6; tests rerun at HEAD (`gantt-rows.test.ts`, `guard.test.ts`, 78 passed) still prove the window, and the fixed `utcDayNumber`/`days` preserve it | - | 3a84486d (tests 2dfc1433) |
| Round 4. Impossible or mixed dates drawn; group axis in another format on 2024; `now` dropped; `tone` lost | Carried from round 5; the range changes only the below-100 guard and the low-year date arithmetic; `GU22` and the proof suites pass at HEAD | - | 27db2895, 483cd7b5, 2800b29e, e00cf0f4, 7222dcab |
| Round 3. `progress` repair turn; Gantt slice not built | Carried from round 5; proofs at HEAD pass | - | 622eb7c9, 7c9e40d1, 0c8fea88 |
| Round 2. Flat table `details`, repeated labels, `scene3d` colour, difference list | Carried from round 5; its code is not in the range and the proof suites pass at HEAD | - | 194b8275 |

## Notes

- Token counts: not available.
- DOC FIXED: `.storybook/setup.ts:5` - the summary still named the spec at `src/ui/stories/stories.spec.ts`; corrected to `src/frontend/src/stories.spec.ts` (commit 488b48cb, doc-only; `proofs.md` stays at 68df8d72). `tsc -p .storybook/tsconfig.json --noEmit` and `eslint .storybook/setup.ts` pass.
- S1 sources: for-angular `334ad371` has 41 `harness-ui`, 17 `gen-ui`, 4 `files`, 1 `slots` story files (`stories.moved.json` matches their titles and exports exactly). 61 are beside their components; the 2 omitted (`harness-provider-manager`, `harness-providers-page`) belong to the removed providers screen and are listed in `stories.test.ts` `GONE`; `primitives.stories.ts` is outside the criterion counts (library primitives, not harness components). `dist/storybook/index.json` lists all 61 titles and every story name, no orphans.
- 60 `*.stories.spec.ts` files were brought with the stories although `plan.md` assumptions listed them as not brought; they stay out of the application build (`GU4`), pass in the proof runs, and do not belong to any criterion.
- Play changes in the range: all changed plays were compared with the for-angular source. They follow the component replacement (BEM classes to roles/`data-slot`/`data-testid`, library button wrappers). Two coverage changes: `genui-echart` `Error` now asserts the empty state (`data-slot="empty"`) because the ECharts loader is gone; the Apex failure path is proved by `GU33` in `chart.component.spec.ts`; and `genui-gantt` `Default` dropped the old group-collapse toggle assertions, which the library Gantt does not draw. `harness-workspace-files-tab` `DirectoryNavigation` dropped the path header/up assertions for the same reason (the component has no such affordance). No assertion was weakened to hide a failing feature.
- `src/frontend/src/stories.spec.ts` mounts 448 story cases, 2 skipped. It fails on a missing or extra story file (`FILES` vs the recursive scan), on a throwing `play` (`run()` rejects; probe confirmed), and on a logged error/warning (`console.error` captured during render; probe confirmed). The two skipped stories cannot run in jsdom: the library Gantt draws no bar without a timeline width (`ResizeObserver`/layout, absent from jsdom), and MapLibre needs WebGL and the external CDN. A story file with a broken import fails at module load.
- Skipped rules for stories: `plugin-rules.ts` (`*.stories.ts` / `*.stories.spec.ts`), `usage-plugin-structure.test.ts` (same), `b9`/`b10`/`b17`/`b18` standards (`*.spec.ts` and `*.stories.ts`) and `b2` (`*.stories.ts`) skip only story files; `GU35` additionally skips them only for the data colours inside their spec fixtures. Nothing else is hidden.
- C3 guard note above; GU1 is a static config check and does not assert the plugin catalogs glob in `preview.ts` (which I read and found present).
- Other Gantt limits probed with no freeze: year 9999, 200 tasks at year 100, 100 years from 0100 (308 ms). A below-100 axis with a valid task only affects the scale (`ganttScale("0050-01-01","0100-12-31")` month, 23 ms mount). A date before 0100 is refused in `SKILL.md`, the prompt, the i18n texts and the README.
- `code-reviewer` scripts on `330356ab..HEAD`: `pr_analyzer` 171 files, 1 high (false positive `csharp_blocking_async` on a TypeScript `.storybook/setup.ts`), medium loose types in story specs; `code_quality_checker` returns 0/F from its length heuristic on the long existing files; the generated report's BLOCK is structural only, critical issues none. Secrets scan of the added lines: no credential; only fake story-fixture key names (`OPENAI_API_KEY`, etc.) in specs. No `secret-allowlist.md` exists. No browser, server or visual check; throwaway probes deleted; worktree clean at 488b48cb.
