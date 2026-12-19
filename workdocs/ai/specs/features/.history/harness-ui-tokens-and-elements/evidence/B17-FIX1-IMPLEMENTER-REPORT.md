# Implementer report — batch B17 fix round 1

Task page: `working/harness-ui-b17-fix1.md` (page id
`01a28c98-23f4-7431-bfbb-62ae2e74a16b`, `truncated: false`, 1,382 chars), pointing at
`working/harness-ui-b15-fix1.md` -> `b10-fix1` -> `b8-fix1` -> `b7-fix1` -> `b3-fix1` and
`working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, untruncated).
Reviewer report read: `evidence/B17-REVIEWER-REPORT.md` (CHANGES REQUESTED, one blocking
finding B17-F1). Implementer report read: `evidence/B17-IMPLEMENTER-REPORT.md`.
Pre-batch reference: `1758a27^` (before `DECAF-895 refactor(ui-harness): batch B17 decaf standards`).
B18 approved and untouched.

## B17-F1 — `genui-diagram` edge-label lost `text-anchor: middle`

Fix: restored `text-anchor="middle"` on the edge-label `<text>` in
`src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html:30` (same attribute form as
the node label and sub lines in the same template), matching the pre-batch rule
`.genui-diagram__edge-label { text-anchor: middle; }`.

Added assertions that fail when the centring is removed:

- `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.spec.ts` — every
  `text[data-slot="edge-label"]` must carry `text-anchor="middle"`.
- `tests/unit/frontend/harness-ui/b17-standards.test.ts` — the edge-label `<text>` tag in the
  template must contain `text-anchor="middle"` (runnable under Jest; `src/ui` Angular specs are
  outside the repo Jest config, accepted environment note).

### Reviewer proof command and output now

```
$ git show 1758a27^:src/ui/gen-ui/components/genui-diagram/genui-diagram.component.scss | nl -ba | sed -n '69,76p'
    69	}
    70	.genui-diagram__edge-label {
    71	  font-size: 8px;
    72	  fill: var(--dcf-color-gray-6);
    73	  text-anchor: middle;
    74	}
    75	/* On the dark canvas the gray-6 ink drops under 4.5:1 for 8px text; the dark muted step keeps it
    76	   readable. The label sits on the canvas, not on a node fill. */

$ nl -ba src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html | sed -n '29,33p'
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

### Mutation proof (spec fails without the fix)

Temporarily removed `text-anchor="middle"` from the edge-label tag, ran the B17 standards spec,
restored the line, re-ran:

```
--- mutated line ---
30:          <text [class]="theme.edgeLabel" data-slot="edge-label" [attr.x]="edge.labelX" [attr.y]="edge.labelY">
...
  ● batch B17 standards › keeps the reviewed AA colour, focus and contrast decisions on the B17 themes

    expect(received).toContain(expected) // indexOf

    Expected substring: "text-anchor=\"middle\""
    Received string:    "<text [class]=\"theme.edgeLabel\" data-slot=\"edge-label\" [attr.x]=\"edge.labelX\" [attr.y]=\"edge.labelY\">"

      228 |     const diagramHtml = read("src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html");
      229 |     const edgeLabelTag = diagramHtml.match(/<text[^>]*data-slot="edge-label"[^>]*>/)?.[0] ?? "";
    > 230 |     expect(edgeLabelTag).toContain('text-anchor="middle"');
          |                          ^
Test Suites: 1 failed, 1 total
Tests:       1 failed, 8 passed, 9 total
--- restored line ---
30:          <text [class]="theme.edgeLabel" data-slot="edge-label" [attr.x]="edge.labelX" [attr.y]="edge.labelY" text-anchor="middle">
Test Suites: 2 passed, 2 total
Tests:       17 passed, 17 total
```

## Sibling audit — every converted svg/text rule in the six B17 folders

Compared `git show 1758a27^:<folder>/<folder>.component.scss` and the pre-batch template
attributes against the current theme/template/scss for every `text-anchor`, `dominant-baseline`,
`fill`, `stroke` and `font-*` rule:

- **genui-action-provenance**: pre-batch scss has no svg/text rules; only the library icon
  `fill="light"` template attribute, preserved. No sibling dropped.
- **genui-block**: pre-batch scss has no svg/text rules; library icon `fill="light"` preserved.
  Title/hint font size and weight mapped to `text-[0.95rem] font-semibold` / `text-[0.85rem]`.
  No sibling dropped.
- **genui-diagram**: every pre-batch svg/text rule mapped — zone rect `fill: none`,
  `stroke-dasharray: 4 3` and stroke (`theme.zone`); zone label `font-size: 9px` and fill
  (`zoneLabel`); edge `stroke-width: 1.2`, dashed `stroke-dasharray: 4 3`, accent/link strokes
  (`edgeKinds`); edge-label `font-size: 8px`, fill and dark fill (`edgeLabel`) plus
  `text-anchor: middle` (restored, this finding); node label `font-size: 11px font-weight: 600`
  (`theme.label` + template `text-anchor="middle"`); sub/tag `font-size: 8px` and fills, focal
  white / dark contrast flips, dark input stroke (`types.input`). `dominant-baseline` was never
  present. No sibling dropped.
- **genui-panel-dock**: pre-batch scss has no svg/text rules; library icon `fill="light"` /
  `[fill]="'clear'"` preserved. No sibling dropped.
- **genui-plot**: pre-batch scss has no svg text rules; template `fill="none"`,
  `stroke-width="1.2"`, `vector-effect="non-scaling-stroke"` and `[ngStyle]` series stroke/fill
  preserved. Title/legend/empty font sizes and weights mapped in `theme.ts`. No sibling dropped.
- **genui-visual**: pre-batch scss has no svg/text rules; title font weight mapped to
  `font-semibold` in `theme.ts`. No sibling dropped.

No other `text-anchor` or `dominant-baseline` rule exists in the pre-batch six folders beyond the
three diagram ones (edge label now restored, node label and sub already present).

## Gates

- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b1[78]-standards" --runInBand --verbose`
  -> `Test Suites: 2 passed, 2 total; Tests: 17 passed, 17 total` (B17 9/9, B18 8/8).
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `./node_modules/.bin/eslint src/ui/gen-ui/components/genui-diagram/genui-diagram.component.spec.ts tests/unit/frontend/harness-ui/b17-standards.test.ts`
  -> `ESLINT=0`.
- `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development`
  -> `BUILD_EXIT=1`, 39 `ERROR` blocks at this head (accepted environment drift/flight work);
  grep for the six B17 folder paths -> `B17_MATCHES=0`.
- Visual verification: `not visually verified` (accepted environment; the development build
  emits no bundle).

## Files changed

- `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html`
- `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.spec.ts`
- `tests/unit/frontend/harness-ui/b17-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B17-FIX1-IMPLEMENTER-REPORT.md` (new)

Documented symbols: no public signature changed; the edge-label rendering fix preserves the
documented `edgeLabel` slot contract in `theme.ts` and the README.

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B17 review round 1" --only --pathspec-from-file`),
only the four paths above.

### Tokens

- implementer B17 fix round 1: input: not available, output: not available (harness exposes no
  token usage).
