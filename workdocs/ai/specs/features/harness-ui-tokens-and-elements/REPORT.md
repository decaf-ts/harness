# Harness UI token layer, for-angular element fixes, decaf standards and agent shell rename — flow report

**Base commit:** 11ac144219e7c140ced9c846edcefdedb3aaea95 (`update`; owner commit that supersedes
`f8b6c20` + the owner's working tree and lands the `--dcfh-` -> `--dcf-` rename of `tokens.css`,
tracks `variables.css`, commits the four `dsw-*` folders' README/scss edits and updates the specs).
The only uncommitted file at the cutoff is the owner's ` M AGENTS.md` edit, which this planner run
never staged, reverted or touched.

## Playbook

feature

## Route

spec — a feature touching more than 10 files: the token layer, 69 `src/ui/**` element-replacement
files, the S3 standards conversion of 103 of 110 component folders (2,055 BEM element hooks, 90
modifiers, 21 state classes, 12 inline-style pages with 4,743 CSS lines, 15 BEM-only scss files
with 2,187 lines, 932 spec class queries), the four-shell B11 rename, the S4 accessibility audit
passes, docs and tests: spec-lean schema, `plan.md` + `checks.md`, both validators exit 0. No
`src/ui/primitives` work (owner decision; `evidence/PRIMITIVES.md`).

## Decision

Chosen shape: **the owner's single-entry layering + the owner's harness token naming + the decaf
component standards + the WCAG 2.2 AA accessibility gate** —

1. `src/ui/harness/styles/variables.css` is the ONE harness stylesheet entry: it imports the
   for-angular token/style CSS first (`main.no-core.scss`, `theme/overrides/ionic.scss`), then
   `tokens.css`, then overrides every mapped for-angular variable **by its for-angular name**
   with `var(--dcf-harness-<slug>)`; `src/frontend/angular.json` removes the two direct
   for-angular entries and registers only `"../ui/harness/styles/variables.css"` in their place
   (`src/tailwind.css` stays first; `src/global.scss` and `src/theme/variables.scss` stay after).
2. `tokens.css` holds the user-suggestion VALUES under harness-scoped names
   `--dcf-harness-<role-name>`, where `<role-name>` follows the for-angular variable vocabulary
   (owner, verbatim: "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for
   angular)"): `--dcf-content-background` -> `--dcf-harness-content-background`,
   `--dcf-card-background` -> `--dcf-harness-card-background`; user-suggestion tokens with no
   for-angular role become new `--dcf-harness-*` tokens named by the same rule. The rename of
   `tokens.css` content from the current `--dcf-<role-name>` (491 declarations; owner rename
   `--dcfh-` -> `--dcf-` already committed at `11ac144`) to `--dcf-harness-<slug>` is in slice
   S1 through the deterministic `evidence/TOKEN-MAP.md` Tables A (125 rows -> 118 distinct
   harness names, 11 formula tokens) and B (431 new harness tokens; `--dcf-harness-font-mono`
   shared) = **548 distinct `--dcf-harness-*` declarations**; 204 for-angular names (Table C)
   stay unchanged. The owner edits the look by editing `--dcf-harness-*` values.
3. **Component standards (S3, new requirement — owner verbatim "outro ponto que esquecemos de
   validar faltou avisar que os componentes todos, tem que estar nos padroes do decaf e usar as
   regras de styling para evitar classes BEM")**: all 110 component folders in
   `src/ui/{harness,agent,gen-ui,slots}` follow the decaf component/styling contract
   (`theme.ts`, `@Dynamic()`, `ngx-decaf-*`, `templateUrl` + `styleUrl`, Tailwind utilities with
   `dark:` pairs in `theme.ts`/template, zero BEM/semantic class hooks, state via
   `data-*`/`aria-*`, minimal scss only under a documented non-BEM `dcf-*` hook, specs via
   role/`data-testid`/data attribute). `evidence/STANDARDS.md` carries the inventory, conversion
   rules R1–R10, folder-disjoint batch map B1–B18 and greppable checks.
4. **Accessibility (S4, new requirement — owner verbatim "4 - tem que atender aos requisitos de
   acessibilidade, use as skills globais e em boosters para isso")**: every changed screen meets
   WCAG 2.2 Level A and AA; the implementer and reviewer run the global skill
   `/home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/SKILL.md`
   (`scripts/a11y_scanner.py`, `scripts/contrast_checker.py`) and the boosters at
   `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/`:
   `fixing-accessibility/SKILL.md`, `baseline-ui/SKILL.md`, plus
   `fixing-motion-performance/SKILL.md` where motion changes and read-only
   `improve-ui/SKILL.md` as audit reference; zero unresolved real Critical/Serious violations
   recorded per batch in `REPORT.md` `## Accessibility audit`; scanner false positives on
   Angular property bindings (`[alt]`, `[attr.aria-label]`) triaged with file:line.
5. **Owner answers closing earlier questions**: primitives — "2 - vou portar para text em for
   angular, o resto dos primities sao desnecessarios, ja temos em for angular, nao vamos usar
   nada de la." — nothing copied or imported, S-PRIM removed; token rename timing — "3 entra
   logo" — rename stays in S1; SCSS — "5 sim, scss é o padrao" — `@import url()` for the two
   SCSS sheets accepted; precondition — "1 ja fiz, verifique" — owner commit `11ac144` verified by
   exact greps at implementation start (AC 14).
6. **Batch B11**: owner addition "ngx-decaf-dsw- vira ngx-decaf-agent-" — the four `dsw-*` agent
   shells are renamed to `ngx-decaf-agent-*` and in the same batch receive the S3 standards
   conversion and element swaps; runs after S1 (`variables.css` shared selector block). The four
   dsw folders were dropped from B7 so no folder is edited twice.

This supersedes the first planner design (separate harness entry beside the for-angular entries,
`tokens.css` overriding for-angular names directly) and the conditional primitives slice. The
owner corrected the entry verbatim — "posso apenas importar em harness e importar de harness em
frontend" — decided the naming, answered the remaining items and added the standards and
accessibility requirements. `evidence/PROPOSALS.md` is kept as the historical proposal set.

Judged against the rubric (right boundary, blast radius, testability, smallest diff):

- **Right boundary**: the frontend has one import point for tokens (`variables.css`); inside it
  the for-angular layer loads first, then the catalogue, then the overrides. The for-angular
  name is always the consumer-facing name; `--dcf-harness-*` is the single owner-editable value
  namespace in `tokens.css`. Component styling lives in each folder's `theme.ts`; shared
  stylesheets are audited first (`_genui-palette.scss` unchanged, `_tokens.scss` in the ticket).
- **Naming rule (written in `evidence/TOKEN-MAP.md` Rule N1/N2)**: for a mapped for-angular
  variable `--X`, harness name = `--dcf-harness-` + `X` with leading `--` and a leading `dcf-`
  removed; user-suggestion-only tokens keep their role name under `--dcf-harness-`. Values are
  resolved literally in `tokens.css` (light on `:root`, dark on `.dcf-palette-dark`; formulas
  stay `color-mix`/`var()` over harness names). 548 distinct harness declarations (see above).
- **No same-name collision anymore**: `tokens.css` declares only `--dcf-harness-*`, so
  `variables.css` explicitly overrides each mapped for-angular variable.
- **Blast radius**: `variables.css` (imports header + 125 mapped override names), `tokens.css`
  (491 current `--dcf-*` declarations -> 548 distinct `--dcf-harness-*` names from Tables A/B in
  S1), one `angular.json` `styles` edit, one README update; S2 69 element files in B1–B10 plus
  B11 four shells; S3 103 of 110 component folders converted across 18 folder-disjoint batches
  (B1–B10 merged with element swaps, B11 rename + standards + swaps, B12–B18 standards-only),
  12 pages split out of 4,743 inline CSS lines, 15 BEM-only scss files (2,187 lines) drained,
  932 spec class queries migrated; S4 accessibility skill runs per batch and at final head; no
  `src/ui/primitives`, no app CSS (`global.scss`, `tailwind.css`, `theme/variables.scss`) touched,
  no Tailwind `@theme` edit, no for-angular edit.
- **Primitives**: owner decision closes the ownership question — none copied, no
  `@harness/primitives` alias, `src/frontend/tsconfig.json` and
  `tests/unit/frontend/primitives/field-projection.test.ts` untouched; owner ports
  `primitive-text` into for-angular's text component himself.
- **Testability**: plain CSS/JSON/file reads in Jest (imports, cascade order in the compiled CSS,
  resolved light/dark values, harness-name join, WCAG ratios, class-hook grep, batch map,
  structure conformance, accessibility audit evidence) plus the Angular build output; the
  accessibility skills provide the scanner/contrast runs recorded in `REPORT.md`.
- **Import mechanics verified** (`evidence/TOKENS-TODAY.md` §2.1): plain `@import "…scss"` fails
  in `@tailwindcss/postcss` (`CssSyntaxError ... main.no-core.scss`); `@import url(...)` for the
  two SCSS sheets plus `@import "./tokens.css";` compile and preserve the order main.no-core ->
  ionic -> tokens.css -> overrides. Owner confirmed SCSS is the standard ("sim, scss é o padrao").
- **Order consequence**: the harness entry sits where `main.no-core.scss` was (index 1 after
  `src/tailwind.css`), so `ionic.scss` now loads before `src/global.scss` (no conflicting
  property), and `src/theme/variables.scss` still loads after the harness entry, so its Montserrat
  `--dcf-default-dynamic-font` shadows the harness mapping in the app (flagged).
- **Owner precondition verified at `11ac144`**: `git status --porcelain src/ui/harness/styles
  src/ui/agent/components/dsw-*` is empty; `src/ui/harness/styles/variables.css` is tracked;
  `tokens.css` has 0 `--dcfh-`, 0 `--dcf-harness-` and 491 `--dcf-*` declarations (81 dark
  overrides); the four dsw folders' edits were committed in `11ac144`. The implementer re-runs
  the exact greps at the start (AC 14) and stops if one fails.
- **Tailwind 4 constraint**: verified in `dist/client2/browser/styles.css` that `@theme inline`
  scales compile to `var(--dcf-color-primary, #5b2ecc)` expressions (runtime-overridable) and
  `@theme` literals compile to `:root` vars referenced by utilities; only inline literals
  without `var()` (`.animate-slide-top`) are baked and stay as compiled. No `@theme` rebuild.

`DECISION FLAGGED FOR REVIEW: --dcf-alias-text-tertiary -> var(--dcf-harness-alias-text-tertiary) (US muted-foreground, 6.26:1 light / 7.14:1 dark) vs US --dcf-color-text-passive (3.49:1 / 2.71:1, below AA) — AA-safe text roles win; --dcf-alias-text-disabled keeps the text-passive value for inactive controls only.`

`DECISION FLAGGED FOR REVIEW: --dcf-default-dynamic-font -> var(--dcf-harness-default-dynamic-font) (user-suggestion stack) vs keeping Montserrat as the app font — the harness mapping is written, but src/frontend/src/theme/variables.scss loads after the harness entry and still declares Montserrat in the app; the owner's app file is untouched, so approve keeping Montserrat or allow a follow-up edit to that app file.`

`DECISION FLAGGED FOR REVIEW: batch B11 renames selector + class + folder/file + theme types + slot markers + i18n keys + scss hooks together and converts the four shells to S3 standards in the same batch vs renaming only the selector — renaming everything avoids two vocabularies and the batch becomes the single edit pass for those four folders; the cost is a larger mechanical diff (315 occurrences in the four folders, git mv for 4 folders/files) and an i18n key move (agent.dsw.* -> agent.sidebar/session/composer/settings.*, no collision with agent.chat/agent.terminal); after B11 no dcf-dsw-* BEM hook remains (only non-BEM dcf-agent-* hooks where an irreducible scss rule stays).`

`DECISION FLAGGED FOR REVIEW: raw US status colours --dcf-color-success (3.16:1) and --dcf-color-status-in-review (3.05:1) stay reference-faithful and are not used as normal text on light surfaces; status text uses the --dcf-alias-state-*-strong mixes (>= 7.18:1 light / 8.23:1 dark) — changing the reference values would break the "values copied verbatim from the reference" rule of tokens.css.`

`DECISION FLAGGED FOR REVIEW: S3 conversion rules and batch merge — remove all BEM hooks including dcf-*__* hooks, bind state through data-*/aria-* attributes or theme-map class strings, keep minimal scss only under a documented non-BEM dcf-* hook (:host) for keyframes/pseudo-elements/third-party inner DOM/SVG/canvas/dark custom properties, and merge standards into element batches B1-B10 (B7 loses the four dsw units to B11) with new batches B12-B18 for the 46 standards-only folders vs keeping BEM class names or renaming them to dcf-*__* — owner requirement "os componentes todos, tem que estar nos padroes do decaf e usar as regras de styling para evitar classes BEM" and the decaf-angular-component rule forbid semantic/BEM hooks; the folder-disjoint merge avoids editing any file twice; scale is large (103/110 folders, 2,055 __ hooks, 90 -- hooks, 913 non-dcf CSS selectors).`

`DECISION FLAGGED FOR REVIEW: convert the 12 inline-style pages (4,743 CSS lines in styles: metadata + inline templates, missing theme.ts/@Dynamic) inside their existing batches B1/B3/B4/B5 by splitting to sibling .html + folder theme.ts + minimal .scss and adding @Dynamic() vs leaving pages on inline styles — the decaf component/pages contract requires templateUrl + styleUrl and theme.ts, the accessibility-audit scanner only scans .html/.css so extraction is required for S4 coverage, and the pages hold most of the pe-/ct-/integrations/harness-ai/harness-hierarchy BEM debt; the cost is high-risk visual parity work on 7 folders.`

`DECISION FLAGGED FOR REVIEW: accessibility audit triage — the global accessibility-audit scanner reports Angular property bindings ([alt], [attr.aria-label]) as missing attributes (verified: 495 issues at base, including [alt] lines); the delivery fixes every real Critical/Serious WCAG 2.2 AA violation in touched files and records each binding false positive with file:line and reason instead of adding duplicate static attributes; reviewer reruns the same skills/scans at head.`

## Throughput

- Blocking first steps: verify the precondition greps (owner commit `11ac144` in history, clean
  `src/ui/harness/styles` and `src/ui/agent/components/dsw-*`, `variables.css` tracked, 491
  `--dcf-*` names, 0 `--dcfh-`, 0 `--dcf-harness-`); then slice S1 (token layer: `variables.css`
  importing the for-angular sheets then `tokens.css` then the `var(--dcf-harness-*)` overrides,
  `tokens.css` renamed per TOKEN-MAP Tables A/B to 548 distinct names, `angular.json` single
  entry, README, the Jest checks) must land before any element/standards batch and before B11
  (shared `variables.css`), so screenshots capture the new look.
- Shared styles first: the shared-styles audit in `evidence/STANDARDS.md` shows
  `_genui-palette.scss` has no class hooks and `_tokens.scss` stays in `TICKET-18-12-2026-03`;
  B1 (harness shell/rail/breadcrumb) runs first among harness batches; the gen-ui shared mixin is
  consumed unchanged by B9/B10/B17/B18.
- Independent workstreams: batches B1–B18 touch disjoint component folders
  (`evidence/STANDARDS.md` §6) and run in parallel in the same worktree with per-batch commits;
  B1–B10 merge element replacement with standards conversion per folder; B11 (rename + standards
  + swaps) is sequential after S1; B12–B18 are standards-only. S4 accessibility audit runs per
  batch and a final repo-wide pass.
- Shared mutable state: `src/ui/harness/styles/variables.css`, `src/frontend/angular.json`,
  `src/ui/harness/styles/README.md` and `tests/unit/frontend/harness-ui/**` are owned by S1;
  B11 edits one block of `variables.css` (`ngx-decaf-dsw-sidebar` -> `ngx-decaf-agent-sidebar`)
  and the i18n catalogues, so it runs after S1 and touches no other batch folder. `tokens.css` is
  edited only in S1. No folder is assigned to two batches.
- Smallest safe decomposition: one implementer does S1 then B1–B18 then the S4 final audit
  sequentially (acceptable, large); several implementers can take batches in parallel because
  the folder sets are disjoint; highest-risk units are B9 (`genui-node`, 1,111 scss lines + 24
  controls + table), B10 (`genui-gantt` 1,133 + `genui-schedule` 461 scss lines), B17/B18 (other
  gen-ui scss heavy components), B5/B3/B4 (12 inline-style pages, 4,743 CSS lines), B15
  (chat-message/history), B11 (four-folder rename + standards + element swaps) and B1 shell.

## Baseline gates

Measured at `f8b6c20` + owner's working tree (`evidence/baseline-ng-build.log`); owner commit
`11ac144` only renamed CSS custom properties `--dcfh-` -> `--dcf-`, committed the owner's styles
and dsw docs/scss edits and updated the spec docs (no template/TS logic change):

| Gate | Command | Result at base |
| --- | --- | --- |
| typecheck (library/server) | `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 0, 0 errors, warnings only (NG8107 in `harness-prompt-eval.page.ts:143-144`), 8.449 s |
| typecheck (Angular app) | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | **red at base**: 249 errors, all TS6059 `rootDir` (files under `../ui/**` and `../shared/**` outside `src/frontend`); pre-existing, not a feature gate |
| lint scoped | `npx eslint src/ui/harness` | **red at base**: 16 errors / 15 files (`@angular-eslint/component-class-suffix` 10, unused vars 5, no-output-native 1) |
| lint scoped | `npx eslint src/ui/agent` / `src/ui/gen-ui` / `src/ui/slots` | 17 errors / 2 errors + 1 warning / 0 |
| lint app | `npx eslint src/frontend/src` | **red at base**: config fails to load (angular-eslint not installed) |
| lint new tests | `npx eslint tests/unit/frontend/harness-ui --no-error-on-unmatched-pattern` | exit 0 at base (no files yet) |
| scoped tests | `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/primitives" --runInBand` | 8 tests pass (`field-projection.test.ts`; unchanged by this delivery) |
| accessibility scan baseline | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py src/ui --format text` | 106 files scanned, 495 issues (9 critical, 381 serious, 105 moderate) including Angular `[alt]` binding false positives; triaged per batch in S4 |
| full suite | `npm run test:unit` | not run (long suite; not required for the scoped baseline) |

Base problem: repurposed as `TICKET-18-12-2026-03-harness-ui-pre-existing-token-and-class.md`
(pre-existing undeclared `--dcf-*` refs outside `variables.css`, `_tokens.scss` legacy scope
selectors, class-prefix/doc drift, test-only stubs).

## Files

Spec, prompts and evidence written by the planner (all under
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/`):

- `plan.md`, `checks.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`, `REPORT.md`
- `evidence/TOKENS-TODAY.md`, `evidence/TOKEN-MAP.md`, `evidence/ELEMENTS.md`,
  `evidence/ELEMENTS-scan.json`, `evidence/STANDARDS.md`, `evidence/DSW-RENAME.md`,
  `evidence/PRIMITIVES.md`, `evidence/PROPOSALS.md`, `evidence/baseline-ng-build.log`

Out-of-scope artifact: `workdocs/ai/artifacts/TICKET-18-12-2026-03-harness-ui-pre-existing-token-and-class.md`.

Expected implementation files (guides, never restricts — see `IMPLEMENTER-PROMPT.md`
`## Files to change`): `src/ui/harness/styles/variables.css`,
`src/ui/harness/styles/tokens.css`, `src/ui/harness/styles/README.md`,
`src/frontend/angular.json`, `tests/unit/frontend/harness-ui/{tokens-css,native-elements,dsw-rename,standards,accessibility}.test.ts`,
the 69 `src/ui/**` element files in `evidence/ELEMENTS.md` §4 and the 103 batched component
folders in `evidence/STANDARDS.md` §6 (templates, `theme.ts`, `.scss`, component/page `.ts`,
specs, the 12 converted page `.html`/`.scss`/`theme.ts`, the four B11 `agent-*` folders and i18n
catalogues), `evidence/screens/<batch-id>/*`, and `REPORT.md` `## Accessibility audit`.

## Complexity

10 — raised from 8 after the owner standards requirement: in addition to the token layer
(491 -> 548 harness declarations, cascade/WCAG risk), 69-template element swaps, the four-shell
rename with i18n keys and shared selector, the delivery converts 103 of 110 component folders
(2,055 BEM element hooks, 90 modifiers, 21 state classes, 713 prefix hooks, 913 non-dcf CSS
selectors, 932 spec class queries), splits 12 pages out of 4,743 inline CSS lines and drains 15
BEM-only scss files (2,187 lines), in 18 folder-disjoint batches, with WCAG 2.2 AA audits run
through the global accessibility-audit skill and boosters per batch and at head. Verification
(build, screenshots, greps, scanner triage, spec updates) is broad across every area.

## Tokens

- planner: not available
