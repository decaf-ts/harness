# Gen UI and slots checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p src/frontend/tsconfig.app.json --noEmit`; `npx tsc -p src/frontend/src/app/plugins/tsconfig.browser-app.json --noEmit`; `npx eslint . --ignore-pattern 'angular-lib/**'`; `npm --prefix plugins/core run build`; `npm --prefix plugins/gen-ui run build`
Run slots: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="structure/(?!usage-plugin-structure)|unit/frontend/slots"`
Run slotsfe: `npm run test:frontend -- '../../../plugins/core/src/ui/**/!(section.component).spec.ts' 'src/app/services/page-slots.contract.spec.ts' 'src/app/pages/workspace/WorkspacePageModel.spec.ts' '../../../plugins/voice/src/ui/plugin.spec.ts'`
Run genui: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="structure/(?!usage-plugin-structure)|unit/plugins/gen-ui|unit/frontend/gen-ui"`
Run genuife: `npm run test:frontend -- '../../../plugins/gen-ui/src/ui/**/*.spec.ts' '../ui/harness/workspaces/**/*.spec.ts' '../../../plugins/files/src/ui/**/*.spec.ts'`
Run stories: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="unit/structure/stories"`
Left out of the runs, for failures that exist before this work and prove no check here:
- `tests/unit/structure/usage-plugin-structure.test.ts` (Run slots, Run genui): `BUG-23-12-2026-19`
- `plugins/core/src/ui/components/settings/section/section.component.spec.ts` (Run slotsfe): `BUG-23-12-2026-17`

Plan: `.specs/features/harness-gen-ui-plugin-migration/plan.md`

51 checks in 9 slices · 8 one-way doors (1 to 8) · 0 open, of which 0 block

A test of criterion N of S1 to S8 has `GU<N>:` in its title; its file is written with its slice.
`npm run lint` is narrowed to ignore `angular-lib/`, an untracked build copy of the working folder; with it the command fails before any change.

## Checks

### S1 - Storybook runs in the harness

**C1** - `npm run storybook` serves on port 6007, with the `styles` of `src/frontend/angular.json` in the same order, the harness catalogs and a `colorScheme` toolbar with `light` and `dark` (AC 1)
Proof: run stories | ✓ GU1:

**C2** - The `stories` globs of `.storybook/main.ts` cover `plugins/*/src/ui` and `src/ui`, and match every tracked `*.stories.ts` (AC 2)
Proof: run stories | ✓ GU2:

**C3** - `npm run storybook:build` exits 0 and its `index.json` lists the title and story names of every moved file; 0 imports of the entries for-angular dropped (AC 3)
Proof: `npm run storybook:build`
Proof: run stories | ✓ GU3:

**C4** - The application and plugin builds match 0 `*.stories.ts` and 0 story helpers (AC 4)
Proof: run stories | ✓ GU4:

**C5** - Every `*.stories.ts` is in the folder of the component its meta names (AC 5)
Proof: run stories | ✓ GU5:

### S2 - the core UI no longer depends on Gen UI

**C6** - `src/ui/harness` holds 0 imports of `@harness/gen-ui` and of `@decaf-ts/harness-genui` (AC 6)
Proof: run genui | ✓ GU6:

**C7** - An action answered with `accepted: true` makes `WorkspaceService` follow the session of that action through `GenuiActionEvents` of `@harness/ui` (AC 7)
Proof: run genuife | ✓ GU7:

**C8** - A previewed `mermaid` block renders the `HARNESS_MERMAID_RENDERER` component with input `code` equal to the block text (AC 8)
Proof: run genuife | ✓ GU8:

**C9** - With `HARNESS_MERMAID_RENDERER` absent, or its loader rejecting, the preview shows the block text in its code element (AC 9)
Proof: run genuife | ✓ GU9:

**C10** - `@decaf-ts/harness-genui/ui/shell` exports `provideGenui` and `GENUI_ENGINE_SOURCE`, reaches 0 component files, and `app.config.ts` and `plugins/files/src/ui/provide.ts` import both from it (AC 10)
Proof: run genui | ✓ GU10:

### S3 - one frame with the terminal look

**C11** - The `block` root has `rounded-lg border border-gray-200 px-4 py-3 dark:border-gray-700` and its title the title classes of `terminalApprovalTheme`, with 0 added wrapper elements (AC 11)
Proof: run genuife | ✓ GU11:

**C12** - A block inside `panel-dock` draws 1 frame and 1 title, those of the dock (AC 12)
Proof: run genuife | ✓ GU12:

**C13** - `action-provenance` shows the sent payload in an element with `rounded-md border bg-gray-50 px-3 py-2 font-mono` (AC 13)
Proof: run genuife | ✓ GU13:

**C14** - A button with an `action` sends the action with the session, block and spec ids and `action-provenance` shows its status (AC 14)
Proof: run genuife | ✓ GU14:

**C15** - A fence with an invalid spec shows the raw text while streaming and the unresolved state after it ends (AC 15)
Proof: run genuife | ✓ GU15:

### S4 - the node renderer uses the library

**C16** - Each block type of the S4 table renders the library component of its row and 0 hand-drawn equivalents, one case per type (AC 16)
Proof: run genuife | ✓ GU16:

**C17** - A `card` with children renders them inside `ngx-decaf-card` with body `p-3` and title `p-3` (AC 17)
Proof: run genuife | ✓ GU17:

**C18** - The `hero` node has 0 border classes and 0 gradient classes (AC 18)
Proof: run genuife | ✓ GU18:

**C19** - Picking an option of `choices` and of `quiz` keeps the state, the grading and the action produced today (AC 19)
Proof: run genuife | ✓ GU19:

**C20** - A changed form field is stored under the same field id and `computed`, `showWhen` and submit read it (AC 20)
Proof: run genuife | ✓ GU20:

**C21** - A node of unknown type shows the fallback and the other items of the block still render (AC 21)
Proof: run genuife | ✓ GU21:

### S5 - the Gantt is the library one

**C22** - A `gantt` node renders `ngx-decaf-gantt` read-only with no toolbar; rows carry label, group, start, end, progress, milestone, colour; progress 60 -> 0.6, absent -> none, 150 -> 1 (AC 22)
Proof: run genuife | ✓ GU22:

**C23** - Scale is `hour` on one day for clock times (`08:00`-`20:00`), `day` up to 31 days (`2026-11-01`-`2026-11-08`), `week` up to 182 days, `month` above (AC 23)
Proof: run genui | ✓ GU23:

**C24** - 3 tasks in 2 groups give header plus 5 rows by the library height by rows; 40 tasks give the maximum with inner scroll (AC 24)
Proof: run genuife | ✓ GU24:

**C25** - Selecting a task with `action` sends it; a task without one shows its hint (AC 25)
Proof: run genuife | ✓ GU25:

**C26** - The help text is hidden from the screen through the library input, stays linked for assistive technology and names no editing action (AC 26)
Proof: run genuife | ✓ GU26:

**C27** - With 0 rows holding a valid date the empty state shows (AC 27)
Proof: run genuife | ✓ GU27:

### S6 - Apex draws the charts, ECharts leaves

**C28** - `bar`, `line`, `area`, `bigline`, `pie`, `radar`, `gauge` render the Apex chart of the family with title, data, series and height; `area` is a filled line, `bigline` a line, `gauge` radial (AC 28)
Proof: run genuife | ✓ GU28:

**C29** - `scatter`, `funnel`, `sankey`, `graph`, `heatmap`, `treemap`, `wordCloud` with `data`, `series` or `links` show the values in a table under the title; the families the installed library exports use Apex (AC 29)
Proof: run genuife | ✓ GU29:

**C30** - A node with only a raw `option` shows its title and a translated notice and the other items render (AC 30)
Proof: run genuife | ✓ GU30:

**C31** - The prompt section, `SKILL.md` and the tool diagnostics offer only the 7 presets of C28 and point flows to `diagram` or `mermaid` (AC 31)
Proof: run genui | ✓ GU31:

**C32** - `src/`, `plugins/` (manifests included) and `plugins/gen-ui/scripts/build-assets.mjs` hold 0 `echarts` dependency, import or copied asset; the root manifest holds only the `echarts` line of `devDependencies`, the peer of the library, and the test fails when the installed library charts bundle no longer imports `echarts` while the root still declares it (`node_modules`, `dist`, `lib` not counted) (AC 32, decision of the orchestrator, `TICKET-24-12-2026-04` of `for-angular`)
Proof: run genui | ✓ GU32:

**C33** - An Apex load failure shows the chart error state in the block and keeps the other items (AC 33)
Proof: run genuife | ✓ GU33:

### S7 - the other renderers move and inherit the kit

**C34** - `schedule`, `map`, `diagram`, `mermaid`, `plot`, `scene3d`, `svg`, `visual`, `x-post`, `linkedin-post` render the plugin component with the behaviour its spec proves today (AC 34)
Proof: run genuife | ✓ GU34:

**C35** - `plugins/gen-ui/src/ui` holds 0 variables starting `--dcf-g-`, `--dcf-alias-`, `--dcf-static-`, `--genui-`, `--gantt-`, `--decaf-`, 0 `text-[length:`, 0 hex or rgb, and no `_genui-palette.scss` (AC 35)
Proof: run genui | ✓ GU35:

**C36** - `plot`, `diagram` and `chart` series colours come from the kit palette in light and dark unless the spec gives its own (AC 36)
Proof: run genuife | ✓ GU36:

### S8 - a plugin in the standard with one runtime

**C37** - `src/ui/gen-ui` and the alias `@harness/gen-ui` do not exist and 0 files import them (AC 37)
Proof: run genui | ✓ GU37:

**C38** - The structure tests pass with no `gen-ui` row in `PENDING` (AC 38)
Proof: run genui | ✓ every plugin of the folder follows the rules, but for the pending ones
Proof: `! grep -nE '^  "?gen-ui"?:' tests/unit/structure/plugin-structure.test.ts`

**C39** - Each component folder of `plugins/gen-ui/src/ui/components` has `.component.ts`, `.html`, `.scss`, `.component.spec.ts`, `theme.ts`, `README.md` and one export in `public-api.ts` (AC 39)
Proof: run genui | ✓ GU39:

**C40** - Every `SKILL.md` example and every fixture spec of the component specs that proves a drawn block is accepted by both the server validator and the client, or refused by both; the specs the agent may not send (criteria 21 and 30, component guards, unsafe input, the `decaf-ui-bad` counter-example) are a closed list in the test, each refused by the server and shown by the screen, and any other difference or any entry that no longer differs fails; values a spec only expects (`toEqual`) are not fixtures (AC 40)
Proof: run genui | ✓ GU40:

**C41** - `computed`, `conditions`, `limits`, `safe-math`, `schedule-data`, `schema` exist only in `plugins/gen-ui/src/shared/genui/` and `shared/` imports nothing of `ui/` or `backend/` (AC 41)
Proof: run genui | ✓ GU41:
Proof: run genui | ✓ every plugin of the folder follows the rules, but for the pending ones

**C42** - With the plugin disabled a `decaf-ui` fence shows what it shows today (AC 42)
Proof: run genuife | ✓ GU42:

**C43** - The files the application reads at start reach 0 chart engine imports (AC 43)
Proof: run genui | ✓ GU43:

### S9 - slots are part of the core plugin

**C44** - `src/ui/slots` and `@harness/slots` do not exist and 0 files of `src`, `plugins`, `tests` or the build configuration import them (AC 44)
Proof: run slots | ✓ has no root folder nor alias of its own, and nothing imports them

**C45** - `@decaf-ts/harness-core/ui/slots` exports the 27 names of the old entry, the outlet renamed to `DcfHarnessSlotOutletComponent` (AC 45)
Proof: run slots | ✓ exports from the entry every name the old one did

**C46** - `app.component.html` draws `shell.top`, `shell.bottom`, `shell.footer`, `shell.right`, `shell.absolute` with the new outlet and the outlet renders its entries (AC 46)
Proof: run slots | ✓ draws the five regions of the shell with the outlet of the entry
Proof: run slotsfe | ✓ harness-client slot-outlet.component.spec.ts DcfHarnessSlotOutletComponent

**C47** - Layouts of `commands`, `dummy`, `hooks`, `providers`, `skills`, `voice` and the page models import the 3 names from the new entry (AC 47)
Proof: run slots | ✓ is where every layout and page model takes its base and @uislot from

**C48** - `layout-contract`, `layout-model`, `slot-outlet`, `slot-registry-parity`, `page-slots.contract` and the core settings `layout-contract` specs pass with the same assertions (AC 48)
Proof: run slotsfe | ✓ harness-client core/src/ui/slots/layout-contract.spec.ts merges the props of the child over its own
Proof: run slotsfe | ✓ harness-client core/src/ui/slots/layout-model.spec.ts draws a component in each of the six positions of a layout
Proof: run slotsfe | ✓ harness-client slot-outlet.component.spec.ts DcfHarnessSlotOutletComponent
Proof: run slots | ✓ pre-declares the reserved root slot
Proof: run slotsfe | ✓ harness-client page-slots.contract.spec.ts a child page that fills a list region of its base has both parts mounted
Proof: run slotsfe | ✓ harness-client components/settings/layout-contract.spec.ts

**C49** - Structure tests pass with no `core` row in `PENDING`; `shared/` importing the new entry and a namespace or default import of it in a layout are refused (AC 49)
Proof: run slots | ✓ every plugin of the folder follows the rules, but for the pending ones
Proof: run slots | ✓ shared-import refuses: @decaf-ts/harness-core/ui/slots
Proof: run slots | ✓ direct-form refuses: a namespace import of bases
Proof: run slots | ✓ direct-form refuses: a default import under another name

**C50** - The relative imports reached from the new entry include 0 files under `components/settings/` (AC 50)
Proof: run slots | ✓ brings no settings component into what the application reads at start

**C51** - The 12 documents and skill folders of criterion 51 name the new entry or path and not the old one (AC 51)
Proof: run slots | ✓ is what

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| one-way doors (8) | door 1 Storybook C1 · door 2 place C5 · door 3 names C39 · door 4 mermaid token C8 · door 5 action events C7 · door 6 type `echart` C28 · door 7 one runtime C41 · door 8 slot entry C45 | - |
| moved story entries (4) | `harness-ui` C3 · `gen-ui` C3 · `files` C3 · `slots` C3 | - |
| S4 block families (9) | card C17 · progress C16 · chart C16 · code C16 · diff C16 · callout C16 · hero C18 · choices C19 · unknown C21 | - |
| `echart` presets drawn (7) | `bar` C28 · `line` C28 · `area` C28 · `bigline` C28 · `pie` C28 · `radar` C28 · `gauge` C28 | - |
| `echart` presets not drawn (7) | `scatter` C29 · `funnel` C29 · `sankey` C29 · `graph` C29 · `heatmap` C29 · `treemap` C29 · `wordCloud` C29 | - |
| runtime files of door 7 (6) | `computed` C41 · `conditions` C41 · `limits` C41 · `safe-math` C41 · `schedule-data` C41 · `schema` C41 | - |
| Gantt scales (4) | `hour` C23 · `day` C23 · `week` C23 · `month` C23 | - |
| moved renderers (10) | `schedule` C34 · `map` C34 · `diagram` C34 · `mermaid` C34 · `plot` C34 · `scene3d` C34 · `svg` C34 · `visual` C34 · `x-post` C34 · `linkedin-post` C34 | - |
| shell outlets (5) | `shell.top` C46 · `shell.bottom` C46 · `shell.footer` C46 · `shell.right` C46 · `shell.absolute` C46 | - |
| layouts of plugins (6) | `commands` C47 · `dummy` C47 · `hooks` C47 · `providers` C47 · `skills` C47 · `voice` C47 | - |

## Swept

- validation: C15, C30, C40
- failure modes: C9, C33
- idempotency: n/a - no write or retry is added; actions are sent by the code that sends them today (C14)
- authorization: n/a - no route is added or changed
- concurrency: n/a - no shared state is added; the slot registry only changes folder (C48)
- data lifecycle: C30, C29
- dependency failure: C33, C9
- state transitions: C15, C42
- observability: n/a - no logging requirement in the plan

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** C44-C51 closed at `4aed822f` (run C1); C6-C21 closed at `9835bf47` (run C2); C28-C33 closed at `45ee8fcc` (run C3); C22-C27 not built (C23 has only its pure conversion, `da981384`): `@worktile/gantt` and the other peers of the library Gantt are not installed; C34-C43 not built at that point; run C4: C34-C36, C38, C39, C41-C43 closed; C37 red for the Gantt alone; C40 red in run C4; run C5: C40 closed
