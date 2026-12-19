# B17 reviewer report — round 2

Task page: `working/harness-ui-b17-reviewer-round2.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28cb7-a80d-75d0-8f1b-59097323a7e5`, `truncated: false`,
1,262 chars). Followed the referenced round-2 pages (`b15`, `b10`, `b8`, `b9`, `b6`, `b3`) and
`working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, untruncated).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `6820ea5f017ba5179c149d774d59acbb9bb8ed2d`
  (`DECAF-895 fix(ui-harness): batch B17 review round 1`), 4 files:
  `genui-diagram.component.html`, `genui-diagram.component.spec.ts`,
  `tests/unit/frontend/harness-ui/b17-standards.test.ts`,
  `evidence/B17-FIX1-IMPLEMENTER-REPORT.md`. No other path changed.
- Scope: the six B17 folders (`genui-action-provenance`, `genui-block`, `genui-diagram`,
  `genui-panel-dock`, `genui-plot`, `genui-visual`) plus the B17 standards spec. Other lanes'
  files left untouched; `git status --short` over the six folders and the standards spec is empty.
- Pre-batch reference: `1758a27^` (before `1758a27`, batch B17 decaf standards).

## B17-F1 — re-check at current head (`6820ea5`): FIXED

Round-1 proof command re-run at the current head:

```
$ git show 1758a27^:src/ui/gen-ui/components/genui-diagram/genui-diagram.component.scss | nl -ba | sed -n '60,90p'
    60	}
    ...
    69	}
    70	.genui-diagram__edge-label {
    71	  font-size: 8px;
    72	  fill: var(--dcf-color-gray-6);
    73	  text-anchor: middle;
    74	}
    ...
```

```
$ nl -ba src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html | sed -n '25,35p'
    29	        @if (edge.label) {
    30	          <text [class]="theme.edgeLabel" data-slot="edge-label" [attr.x]="edge.labelX" [attr.y]="edge.labelY" text-anchor="middle">
    31	            {{ edge.label }}
    32	          </text>
    33	        }

$ grep -n "edgeLabel" src/ui/gen-ui/components/genui-diagram/theme.ts
41: * @property {string} edgeLabel - Connector label text.
61:  readonly edgeLabel: string;
97:  edgeLabel: "fill-gray-600 text-[8px] dark:fill-gray-300",

$ grep -n "text-anchor" src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html
30:          <text [class]="theme.edgeLabel" data-slot="edge-label" [attr.x]="edge.labelX" [attr.y]="edge.labelY" text-anchor="middle">
50:            text-anchor="middle"
62:              text-anchor="middle"
```

Behaviour equals the pre-batch version: pre-batch applied CSS `text-anchor: middle` to
`.genui-diagram__edge-label` on the edge-label `<text>`; at head the same `<text>` carries the
SVG presentation attribute `text-anchor="middle"` and no stylesheet or utility overrides it
(`grep -n "text-anchor"` over the template finds only the three intended `<text>` elements;
the theme slot has no `text-anchor` rule). Effective computed `text-anchor` is `middle` in both.
The node label and sub lines keep their pre-existing `text-anchor="middle"`.

### Spec fails without the fix (mutation proof)

Temporarily removed `text-anchor="middle"` from line 30, ran the B17 standards spec, restored
the file from backup, and confirmed `git diff` is empty:

```
30:          <text [class]="theme.edgeLabel" data-slot="edge-label" [attr.x]="edge.labelX" [attr.y]="edge.labelY">

● batch B17 standards › keeps the reviewed AA colour, focus and contrast decisions on the B17 themes
  Expected substring: "text-anchor=\"middle\""
  Received string:    "<text [class]=\"theme.edgeLabel\" data-slot=\"edge-label\" [attr.x]=\"edge.labelX\" [attr.y]=\"edge.labelY\">"
Test Suites: 1 failed, 1 total
Tests:       1 failed, 8 passed, 9 total
```

Restored head:

```
Test Suites: 1 passed, 1 total
Tests:       9 passed, 9 total
```

The Angular component spec adds `expect(label.getAttribute('text-anchor')).toBe('middle')`
for every `text[data-slot="edge-label"]` (reviewed statically; `src/ui` Angular specs remain
outside the repo Jest config, accepted environment note).

## Sibling audit — every converted svg/text rule in the six folders

Compared `git show 1758a27^:<folder>/<folder>.component.{scss,html,ts}` against the current
theme/template/scss for every `text-anchor`, `dominant-baseline`, `fill`, `stroke` and
`font-*` rule:

- **genui-action-provenance**: pre-batch scss has only text rules (`font-size: 0.8rem`,
  `font-weight: 600`, `font-size: 0.75rem`) mapped to `text-[0.8rem]`, `font-semibold`,
  `text-xs` (`theme.root`/`name`/`json`); library badge `fill="light"` preserved in template.
  No svg rules. No sibling dropped.
- **genui-block**: pre-batch scss has `font: inherit` (kept in scss `:host`), title
  `font-size: 0.95rem; font-weight: 600` -> `text-[0.95rem] font-semibold`, panel hint
  `0.85rem` -> `text-[0.85rem]`; library badge `fill="light"` preserved. No svg rules. No
  sibling dropped.
- **genui-diagram**: every pre-batch svg/text rule mapped — zone rect `fill: none`,
  `stroke-dasharray: 4 3` and stroke (`theme.zone`); zone label `font-size: 9px` and fill
  (`zoneLabel`); edge `stroke-width: 1.2`, dashed `stroke-dasharray: 4 3`, accent/link strokes
  (`edgeKinds`); edge label `font-size: 8px`, fill, dark fill and `text-anchor: middle`
  (`edgeLabel` + restored template attribute); node label `font-size: 11px; font-weight: 600`
  (`label` + template `text-anchor="middle"`); sub/tag `font-size: 8px` and fills, focal
  white/dark contrast flips, dark input stroke (`types.input`); template `fill="none"` on
  edge paths preserved. `dominant-baseline` never existed in the pre-batch six folders.
  No sibling dropped.
- **genui-panel-dock**: pre-batch scss has only title `font-size: 0.9rem` -> `text-[0.9rem]`
  and empty `0.8rem` -> `text-[0.8rem]`; library badge `fill="light"` and button
  `[fill]="'clear'"` preserved. No svg rules. No sibling dropped.
- **genui-plot**: pre-batch scss has only text rules — title `0.85rem / 600` ->
  `text-[0.85rem] font-semibold`, legend `0.75rem` -> `text-xs`, empty `0.8rem` ->
  `text-[0.8rem]`; template `fill="none"`, `stroke-width="1.2"`,
  `vector-effect="non-scaling-stroke"` and series `[ngStyle]` fill/stroke preserved. No svg
  text rules. No sibling dropped.
- **genui-visual**: pre-batch scss has only title `font-weight: 600` -> `font-semibold`. No
  svg/text rules in scss or template. No sibling dropped.

No other `text-anchor` or `dominant-baseline` rule exists in the pre-batch six folders beyond
the three diagram ones (edge label restored; node label and sub already present).

## Fix review — no new defect of the known classes

- AA contrast: no colour or theme line changed by `6820ea5`; round-1 contrast pairs unchanged.
- ARIA/ids: no markup change except the `text-anchor` attribute; no ARIA, role or id touched.
- Selectors/docs: no class hook or removed-hook reference added; `b17-standards.test.ts` passes
  all 9 tests. No stale documentation found in the touched files; no doc-only fixes were needed
  by the reviewer this round (no reviewer commit made).
- Gates: `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`;
  `./node_modules/.bin/eslint src/ui/gen-ui/components/genui-diagram/genui-diagram.component.spec.ts tests/unit/frontend/harness-ui/b17-standards.test.ts`
  -> `ESLINT=0`; Jest B17 standards -> `Test Suites: 1 passed, 1 total; Tests: 9 passed, 9 total`.
- Visual verification: `not visually verified` (accepted environment).
- Token report: reviewer tokens `not available`.

VERDICT: APPROVED
STATUS: DONE
