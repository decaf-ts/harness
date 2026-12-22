# Reproduction — mark initials and selected workflow block label below 4.5:1

Surface: scratch copy of the tree at `HEAD`, API on `127.0.0.1:4641`, Angular dev server on
`127.0.0.1:4642`. Neither `/projects` nor `/studio/workflows` is routed in this client, so the
scratch copy's `src/frontend/src/main.ts` exposes a probe hook (`globalThis.__kb`) and
`probe.cjs` mounts the real `HarnessProjectsPage` and `HarnessWorkflowCanvas` components inside
the running app with the app styles and no mocked CSS. The API was seeded with five projects
whose names hash to the five `markTones` (Beta → primary, Yellow Card → success, Green Card →
warning, Red Card → error, Success Card → gray); the workflow canvas `doc` is set to a two-node
document (`n1` command selected, `n2` llm) and `selectedNodeId` to `n1`. Viewports: 1440×900
(`wide`) and 390×844 (`narrow390`), light and dark.

## Steps

1. Open `/login`, hide the app root, mount `HarnessProjectsPage`, wait for
   `project-card-*`; read the computed `background-color`/`color` of every white-text mark and
   avatar (compositing alpha backgrounds over the page), compute WCAG contrast; screenshot.
2. Mount `HarnessWorkflowCanvas`, set `doc` / `selectedNodeId` signals, tick; read the computed
   colours of `[data-testid="workflow-node-n1"] [data-slot="node-kind"]` (selected) and
   `workflow-node-n2` (unselected), compute contrast; screenshot.
3. Repeat light/dark and 1440/390 px.

## Broken state (before, `800472e` / no fix)

`before-measurements.json`:

```
projects-wide-dark:
  BE  (primary)   bg [221,222,223] fg [24,24,25]   ratio 13.17
  GC  (warning)   bg [240,100,69]  fg [255,255,255] ratio 3.18
  RC  (error)     bg [251,73,52]   fg [255,255,255] ratio 3.44
  SC  (gray)      bg [106,114,130] fg [255,255,255] ratio 4.84
  YC  (success)   bg [74,222,128]  fg [255,255,255] ratio 1.74
workflow-wide-dark:
  command (selected) bg [65,66,66] fg [164,165,166] ratio 4.09
  llm (unselected)   bg [33,34,35] fg [164,165,166] ratio 6.46
```

Matches the bug report (3.44 error, 3.18 warning, 4.09 selected label); success dark also failed
(1.74) with the same white initials. Light mode passed every tone (4.91–16.44) and the light
selected block label was 5.28. Screenshots `before-bug19-projects-*`, `before-bug19-workflow-*`.

## Correct state (after, `1f0fac9`)

`after-measurements.json`:

```
projects-wide-dark:
  BE 13.17 | GC (warning-600) 4.73 | RC (error-600) 5.09 | SC 4.84 | YC (success-700) 5.19
projects-wide-light: unchanged (16.44, 7.26, 11.12, 7.56, 4.91)
workflow-wide-dark:
  command (selected) bg [65,66,66] fg [244,245,246] ratio 9.24
  llm (unselected)   bg [33,34,35] fg [164,165,166] ratio 6.46
workflow-wide-light: unchanged (5.28 selected, 6.58 unselected)
```

Same values at `narrow390` in both palettes. Screenshots `after-bug19-projects-*`,
`after-bug19-workflow-*`.

## Cross-check

`tests/unit/frontend/harness-ui/mark-and-selected-block-contrast.test.ts` computes WCAG contrast
from the measured palette RGB table + `tokens.css` text tokens and parses the theme slots; it
fails at `800472e` and passes at `1f0fac9`.

## Evidence files

- `before-bug19-{projects,workflow}-{wide,narrow390}-{light,dark}.png`
- `after-bug19-{projects,workflow}-{wide,narrow390}-{light,dark}.png`
- `before-measurements.json`, `after-measurements.json`, `probe.cjs`
