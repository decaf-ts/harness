# Reproduction — field rule paints primary buttons as fields

Surface: a scratch copy of the tree (archive of `325b868`) served with `ng serve` on free port 4632,
API booted from the same tree on free port 4631 with `HARNESS__HOME`/`PERSISTENCE__ROOT` isolated
under the scratch folder, `HARNESS__LLM__PROVIDER=mock`, CORS origin `http://127.0.0.1:4632`, and a
registered workspace (`HARNESS__WORKSPACES__ROOTS` pointed at the scratch folder). Only
`src/frontend/src/environments/environment.ts` (API host) and `src/frontend/src/main.ts` (probe
hook exposing `@harness/ui` components) were changed in the scratch copy. `probe.cjs` mounts the
real `HarnessProjectsPage` and `HarnessProjectSettings` components inside the running app, with the
app styles, real API data (two projects: `Alpha Broken` with a retired workspace id, `Beta Healthy`
with a registered workspace) and no mocked CSS. It keeps the ports and paths of this run; adapt them
before running it again. Viewports: 1440 px (`wide`) and 390 px (`narrow390`), light and dark.

## Steps

1. Open `/login` in a fresh context; wait for the app and `__kb` hook; hide the app root and mount
   `HarnessProjectsPage`; wait for `project-card-*`; read the buttons/select boxes matched by
   `[class~="cursor-pointer"][class~="min-h-9"][class~="border"]` and their computed colours; take a
   full-page screenshot.
2. Mount `HarnessProjectSettings`; wait for `settings-fact-branch`; read `settings-edit` and the
   `settings-project-select` box; screenshot.
3. Select `Beta Healthy`, open the edit panel (workspace picker normal), focus its combobox
   (focused), then select `Alpha Broken` and open the edit panel (workspace picker invalid because
   its stored workspace id is not registered). Read the select box/combo colours and screenshot the
   picker in each state.
4. Repeat light/dark and 1440/390 px.

## Broken state (before, `325b868` / no fix commit)

- Matches on the projects page: `<button>` `projects-new`, `project-edit-<alpha>`,
  `project-edit-<beta>`, `projects-inspector`; on project settings: `<button>` `settings-edit` and
  the select box `div[settings-project-select]`.
- Primary buttons (`bg-primary-500 text-white`) painted with the field tokens:
  light `background: oklch(1 0 0)` / `color: rgb(18, 18, 18)`; dark
  `background: oklch(0.3 0.002 250)` / `color: rgb(244, 245, 246)` (not the primary contrast pair).
- Select box fields: light normal `background oklch(1 0 0)`, border `oklch(0 0 0 / 0.08)`, focused
  border `oklch(0.64 0 0)`, invalid border `rgb(157, 0, 6)` with `aria-invalid="true"`; dark normal
  `background oklch(0.3 0.002 250)`, border `oklch(1 0 0 / 0.07)`, focused `oklch(0.62 0.002 250)`,
  invalid `rgb(251, 73, 52)`; inner combobox transparent in every state.

## Correct state (after, `65ff073` + `e7bc00d`)

- The new rule matches only `div[settings-project-select]` (the select box) on project settings and
  no button on either screen; `projects-new`, `settings-edit` and the other matched buttons return
  their theme fill: light `background oklch(0.24 0 0)` / `color oklch(0.97 0 0)`; dark
  `background oklch(0.9 0.002 250)` / `color oklch(0.21 0.002 250)` (the `25b0cfb` contrast pair).
- The workspace picker field is unchanged in normal, focused and invalid states: identical box
  colours and inner combobox transparency as the broken-state measurements above (11 of 12 field
  PNGs byte-identical; one wide-dark focused shot differs by 23 pixels of focus-ring anti-aliasing).

## Evidence files

- `before-projects-{wide,narrow390}-{light,dark}.png`,
  `after-projects-{wide,narrow390}-{light,dark}.png`
- `before-project-settings-{wide,narrow390}-{light,dark}.png`,
  `after-project-settings-{wide,narrow390}-{light,dark}.png`
- `before-field-{normal,focused,invalid}-{wide,narrow390}-{light,dark}.png`,
  `after-field-{normal,focused,invalid}-{wide,narrow390}-{light,dark}.png`
- `before-measurements.json`, `after-measurements.json`, `probe.cjs`
