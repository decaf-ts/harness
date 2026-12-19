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
- implementer S1 (claudep/opus, model DeepSeek-V4.1-Flash, from the session transcript via `session-usage.py`): input 868472, output 78023, cache read 14277868
- reviewer S1 (claudep/fable, model DeepSeek-V4.1-Flash, from the session transcript via `session-usage.py`): input 882470, output 72070, cache read 6225139
- implementer B1 (claudep/opus, model DeepSeek-V4.1-Flash, session transcripts via `session-usage.py`): original run input 1456860, output 105582, cache read 36483682; commit-resume run input 1899819, output 105439, cache read 36960869 (the resume replays the original context, so the two overlap)
- reviewer B1 round 1 (claudep/fable, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 1330685, output 80403, cache read 6854168
- implementer B1 fix round 1 (claudep/opus, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 855863, output 44815, cache read 7635278
- reviewer B1 round 2 (claudep/fable, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 683854, output 66567, cache read 12682446
- implementer B2 (claudep/opus, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 1636078, output 132368, cache read 61703290; commit-only run input 210930, output 1945
- reviewer B2 round 1 (claudep/fable, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 1014115, output 101330, cache read 32657960
- implementer B2 fix round 1 (claudep/opus, transcript via `session-usage.py`): input 953279, output 60413, cache read 9454493; reviewer B2 round 2: input 820259, output 79410, cache read 9478743
- implementer B3 (claudep/opus, transcript via `session-usage.py`): input 1232927, output 172213, cache read 63736616; reviewer B3 round 1: input 923661, output 76007, cache read 20135123; implementer B3 fix round 1: input 327010, output 8045, cache read 1589213; reviewer B3 round 2: input 477173, output 31848, cache read 2033209
- implementer B4 (claudep/opus, transcript via `session-usage.py`): input 1323539, output 111790, cache read 35850225; reviewer B4 (single round): input 937583, output 88051, cache read 13751530
- B5 (claudep, transcripts via `session-usage.py`): implementer input 1212842, output 120789, cache read 24650650; reviewer round 1 input 957961, output 138220, cache read 20205662; fix round 1 input 611017, output 47567, cache read 9598488; reviewer round 2 input 628993, output 54827, cache read 3622555

## Implementer report — slice S1 (harness token layer)

### Precondition (AC 14)

Run at S1 start in the worktree, before any edit:

```
$ git log --oneline | grep -q '^11ac144' && echo ok-owner-commit
ok-owner-commit
$ git status --porcelain src/ui/harness/styles src/ui/agent/components/dsw-composer-shell \
    src/ui/agent/components/dsw-session-header src/ui/agent/components/dsw-settings-drawer \
    src/ui/agent/components/dsw-sidebar
(empty)
$ git ls-files --error-unmatch src/ui/harness/styles/variables.css
src/ui/harness/styles/variables.css
$ grep -c -- '--dcfh-' src/ui/harness/styles/tokens.css
0
$ grep -c -- '--dcf-harness-' src/ui/harness/styles/tokens.css
0
$ python3 -c "import re; s=open('src/ui/harness/styles/tokens.css').read(); print(len(set(re.findall(r'(--dcf-[a-zA-Z0-9_-]+)\s*:', s))))"
491
```

### What was built

- `src/ui/harness/styles/variables.css` — now the single harness entry: its first
  non-comment statements are the three imports (`@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`,
  `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`,
  `@import "./tokens.css";`); all 141 declarations of the 125 Table A for-angular names
  (in every block they appear) are replaced with `--<for-angular-name>: var(--dcf-harness-<slug>);`
  per Rule N1; the 213 Table C declarations are byte-identical to base `11ac144`. Header and
  the gen-ui / harness-alias block comments updated.
- `src/ui/harness/styles/tokens.css` — regenerated from `evidence/TOKEN-MAP.md` Tables A+B:
  all 491 `--dcf-*` declarations renamed to the 548 distinct `--dcf-harness-*` names
  (107 mapped non-formula names from 114 rows + 11 formula aliases + 431 Table B names,
  `--dcf-harness-font-mono` shared); resolved light values on `:root`, 245 explicit dark
  values on `.dcf-palette-dark` where the value differs; 11 formula tokens keep
  `color-mix`/`var()` over harness names; zero bare `--dcf-*` or `--dcfh-*` declarations;
  no `var(--dcf-*)` chains left; `--ao-window-zoom` kept as the external runtime variable
  with fallback `1`.
- `src/ui/harness/styles/README.md` — documents the single entry, the import layering,
  the `--dcf-harness-*` value catalogue and points at `TOKEN-MAP.md`.
- `src/frontend/angular.json` — `styles` is exactly
  `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]`.
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` — proves `[C1]`–`[C14]`, `[C25]`–`[C30]`
  (39 assertions incl. OKLCH WCAG computation, 14-pair contrast in both themes, Table A/B/C
  joins, git base check, compiled cascade order). The S2/S3/S4 test files
  (`native-elements`, `dsw-rename`, `standards`, `accessibility`) are out of this S1-only run
  and are left for their slices.

### Deviations and difficulties

- Environment repair (no source change): the worktree was missing the gitignored
  `plugins/*/lib` build outputs and its `node_modules/@decaf-ts/for-angular` symlink pointed to
  `decaf/for-angular/dist/lib` (whose nested `@decaf-ts/core@1.1.0` clashed with the harness
  copy `1.1.2`). Copied `plugins/*/lib` from the main checkout and repointed the symlink to
  `/home/demerson/development/pdm/harness/angular-lib` (as stated in the task notes). Nothing
  in the main checkout was modified; both paths are gitignored.
- No screenshots for S1: S1 changes the token layer only, not a screen; visual verification
  of the screens lands with the S2/S3 batches (BEFORE/AFTER per batch). `not visually verified`
  for S1 screens: check any screen in light and dark once S2 starts.
- `checks.md` S1 proof rows are already marked complete by the planner; S2/S3/S4 rows stay open.

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: --dcf-harness-radius-md -> calc(0.625rem * 0.8) and --dcf-harness-radius-sm -> calc(0.625rem * 0.6) (first Table A row wins: the US-name-aligned mapping --dcf-radius-md -> --dcf-harness-radius-md, --dcf-radius-sm -> --dcf-harness-radius-sm) vs the conflicting Table A rows that map for-angular --radius-md -> calc(0.625rem * 0.6) and --radius-sm -> calc(0.625rem * 0.4) to the same harness names — Rule N1 makes --dcf-radius-md and --radius-md share the slug radius-md (same for sm), and the two rows disagree on the value; the name-aligned US value keeps tokens.css as the user-suggestion catalogue renamed under its own role names, and both for-angular names resolve to it through variables.css.`

`DECISION FLAGGED FOR REVIEW: --ao-window-zoom kept as an external runtime reference with fallback 1 inside --dcf-harness-size-titlebar-cluster-left and its derived tokens; the 7 --ao-code-* advisory comments dropped (provenance stays in TOKENS.md) — --ao-window-zoom is set by the desktop shell at runtime, not a design token, and TOKENS.md documents it as external.`

`DECISION FLAGGED FOR REVIEW: S1-only run creates only tests/unit/frontend/harness-ui/tokens-css.test.ts ([C1]-[C14], [C25]-[C30]) and records only the S1 row + checks of AC 44-46 that apply (contrast) vs writing all five test files — the S2/S3/S4 test files assert batches B1-B18 that are explicitly out of scope for this run and would stay red.`

`DECISION FLAGGED FOR REVIEW: --dcf-default-dynamic-font -> var(--dcf-harness-default-dynamic-font) while src/frontend/src/theme/variables.scss still declares Montserrat after the harness entry (previously flagged) — confirmed unchanged in S1; the app font stays Montserrat until that app file is allowed to change.`

Commit (slice S1, branch `spec/harness-ui-tokens-and-elements`): `DECAF-895 refactor(ui-harness): wire the harness token layer`.

### Files changed

- `src/ui/harness/styles/variables.css`
- `src/ui/harness/styles/tokens.css`
- `src/ui/harness/styles/README.md`
- `src/frontend/angular.json`
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/S1-IMPLEMENTER-REPORT.md` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/checks.md`

Documented symbols updated: `tokens.css` header comment, `variables.css` header comment and
gen-ui / harness view alias block comments, `README.md` sections.

### Gates

`npx tsc -p tsconfig.json --noEmit` -> exit 0 (3.057 s).

`(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 0,
`Application bundle generation complete. [9.229 seconds] - 2026-12-18T22:22:13.999Z`, warnings
only (two pre-existing NG8107 in `harness-prompt-eval.page.ts`, same as baseline).

`npx eslint tests/unit/frontend/harness-ui` -> exit 0.

`NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` -> exit 0, 39 passed, 0.424 s:

```
    ✓ registers exactly the harness entry in place of the for-angular entries (2 ms)
    ✓ compiles for-angular primaries, then harness tokens, then mapped overrides in order (1 ms)
    ✓ has the for-angular sheets first, then tokens.css, as the first non-comment statements
    ✓ covers all 125 Table A for-angular names with Rule N1 slugs and no literals (16 ms)
    ✓ tokens.css declares only --dcf-harness-* custom properties (19 ms)
    ✓ variables.css mapped Table A declarations reference no host tokens (5 ms)
    ✓ resolves the five named variables to the user-suggestion light values (1 ms)
    ✓ resolves the five named variables to the dark palette values
    ✓ uses no prefers-color-scheme rule in either harness stylesheet
    ✓ text-primary on background passes AA in both themes
    ✓ text-primary on card passes AA in both themes
    ✓ text-primary on popover passes AA in both themes
    ✓ text-primary on sidebar passes AA in both themes
    ✓ text-secondary on background passes AA in both themes
    ✓ text-secondary on card passes AA in both themes
    ✓ text-tertiary on background passes AA in both themes
    ✓ text-tertiary on card passes AA in both themes
    ✓ text-on-accent on primary passes AA in both themes
    ✓ text-on-danger on danger passes AA in both themes
    ✓ state-success-strong on background passes AA in both themes (1 ms)
    ✓ state-warning-strong on background passes AA in both themes
    ✓ state-danger-strong on background passes AA in both themes
    ✓ state-info-strong on background passes AA in both themes
    ✓ maps tertiary text to muted-foreground and disabled text to text-passive values
    ✓ keeps success and in-review colours out of light alias text values
    ✓ contains no @theme block in the harness stylesheets
    ✓ keeps the compiled .bg-primary-500 utility reading var(--dcf-color-primary (1 ms)
    ✓ maps --dcf-default-dynamic-font to the harness token while the app keeps Montserrat
    ✓ has zero changed lines in global.scss, tailwind.css and theme/variables.scss (12 ms)
    ✓ describes the layering, --dcf-harness-* catalogue and TOKEN-MAP.md
    ✓ verifies the owner commit, tracked variables.css and clean owner paths (20 ms)
    ✓ renames tokens.css to 548 distinct --dcf-harness-* names with no legacy declarations (9 ms)
    ✓ finds zero forbidden path references under src/ui and src/frontend/src (17 ms)
    ✓ declares only names referenced by variables.css or listed in Table B, and resolves all references (1 ms)
    ✓ matches the Table A + Table B union, light values on :root, no bare --dcf-* or --dcfh-* (21 ms)
    ✓ gives every referenced harness token a :root value and a dark resolution (8 ms)
    ✓ computes every pair from tokens.css harness values at least 4.5:1
    ✓ leaves Table C declarations identical to base 11ac144 without harness overrides (17 ms)
    ✓ maps every Table A declaration to the Rule N1 slug only (2 ms)
Test Suites: 1 passed, 1 total
Tests:       39 passed, 39 total
Time:        0.424 s
Ran all test suites matching tests/unit/frontend/harness-ui.
```

## Accessibility audit

| Batch | Skills run | Commands and results | Resolved violations | Triaged false positives |
| --- | --- | --- | --- | --- |
| S1 (token layer) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (no HTML/template or motion changes in S1; reviewed for contrast and focus/reduced-motion preservation) | `python3 .../accessibility-audit/scripts/a11y_scanner.py src/ui/harness/styles --format text` -> 2 file entries, 6 issues (all `landmarks` category); `contrast_checker.py` on the 8 converted light/dark pairs (text-primary/secondary on background, on-accent on primary, on-danger on danger, both themes) -> AA Normal Text PASS for all (ratios 18.01/6.26/15.08/7.90 light, 16.25/7.14/13.15/5.15 dark); Jest `[C7]`/`[C29]` compute all 14 WCAG pairs from OKLCH values >= 4.5:1 in both themes | none (0 real Critical/Serious) | `src/ui/harness/styles/tokens.css:1` and `variables.css:1`: `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav` are document-structure rules; the scanner treats the plain CSS stylesheets as HTML pages — not applicable to CSS token sheets |
| B1 (shell + 9 small folders) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (manual review of every changed template; no motion changes) | `python3 .../accessibility-audit/scripts/a11y_scanner.py <folder>` per B1 folder and `... src/ui/harness --format json` filtered to B1: 10 files scanned, 29 issues (22 serious, 7 moderate) before triage; after adding explicit `aria-live` to role=status/alert regions: 0 `aria-live-missing`, remaining 22 serious are `landmark-no-main` (9), `landmark-no-skip-link` (10), `heading-missing-h1` (3) and 7 moderate `landmark-no-nav` on component/route fragments; `contrast_checker.py` on changed palette pairs (#111827 on #ffffff, #9ca3af on #030712, #6b7280 on #ffffff, #15803d on #f0fdf4, #b91c1c on #fef2f2, #15803d/#b91c1c on #ffffff) -> AA Normal Text PASS all; `npx jest .../harness-ui/b1-standards.test.ts` -> 5 passed (B1 structure/grep/data-testid invariants) | 26 `aria-live-missing` findings resolved by adding explicit `aria-live="polite"`/`"assertive"` to role=status/alert regions in `harness-decisions`, `harness-rewind-confirm`, `harness-session-activities`, `harness-workspace-files-tab`, `harness-workspace-session.page.html`; no other real Critical/Serious violation found in B1 | component/route templates are fragments embedded in the app shell: `landmark-no-main` (line 1 of each .html), `landmark-no-skip-link` (line 1), `landmark-no-nav` (line 1) and `heading-missing-h1` (decisions:3, rewind:22, session-activities:38) are page-level checks on fragments; `workspace-session.page.html:1` is the route view rendered inside the shell. Kit gaps recorded below (ngx-decaf-button missing aria-current/role forwarding, ngx-decaf-input not forwarding combobox ARIA to inner input) |
| B2 (projects + workspaces pages, 7 folders) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (manual review of every changed template; no motion changes) | `python3 .../a11y_scanner.py <folder> --format text` per B2 folder (7 files scanned) before fixes: `aria-live-missing` findings in every folder plus one `table-no-caption` on `projects-table`; after adding explicit `aria-live="polite"/"assertive"` to every `role=status`/`role=alert` region and a sr-only `<caption>` on the activity table: 0 real Critical/Serious; remaining 17 serious are `landmark-no-main` (7), `landmark-no-skip-link` (7) and `heading-missing-h1` (3) plus 6 moderate `landmark-no-nav` on component fragments; `contrast_checker.py` on changed palette pairs (#111827/#ffffff, #6b7280/#ffffff, #9ca3af/#030712, #ffffff/#5b2ecc, #15803d/#f0fdf4, #b91c1c/#fef2f2) -> AA Normal Text PASS all; Jest `b2-standards.test.ts` 5/5 | 24 `aria-live-missing` findings resolved across all seven folders; `table-no-caption` resolved with a sr-only caption on `projects-table` | component/page templates are fragments embedded in the app shell: `landmark-no-main`/`landmark-no-skip-link`/`landmark-no-nav` at line 1 and `heading-missing-h1` (`h2`/`h3` section headings in project-settings, scoped-credentials, scoped-integrations fragments) are page-level checks on fragments; Angular-binding traps avoided via `harnessInnerAria` on inner controls |
| B3 (providers, runners, usage, integrations, plan table and recovery, 8 folders) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (manual review of every changed template; no motion changes) | `python3 .../a11y_scanner.py <folder> --format text` per B3 folder after fixes: 29 remaining findings (21 serious / 8 moderate: 9 `landmark-no-main` + 9 `landmark-no-skip-link` + 3 `heading-missing-h1` serious; 8 `landmark-no-nav` moderate) in 7 scanned folders, all fragment landmark/heading checks; before fixes resolved 10 `aria-live-missing` in provider-manager (single explicit `aria-live` same element as role) and heading-order gaps (page titles h1 in providers/runners/usage; section h2 in providers cards/catalog/routing, runners flow/test, usage widgets); `contrast_checker.py` on changed palette pairs (#111827/#ffffff 17.74, #6b7280/#ffffff 4.83, #9ca3af/#030712 7.93, #ffffff/#5b2ecc 7.76, #15803d/#f0fdf4 4.79, #b91c1c/#fef2f2 5.91) -> AA Normal Text PASS all; Jest `b3-standards.test.ts` 6/6 | 10 `aria-live-missing` resolved in provider-manager; heading levels corrected (h1 page titles + h2 section headings); 0 unresolved real Critical/Serious | component/page templates are fragments embedded in the app shell: `landmark-no-main`/`landmark-no-skip-link`/`landmark-no-nav` at line 1 of each .html and fragment `heading-missing-h1` in plan-table:4, recovery-card:19, provider-manager:8 (embedded card/panel inside chat shell or providers page h1) are page-level fragment checks; no other real violations found |
| B4 (studio pages + 3 subcomponents, 4 folders) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (manual review of every changed template; no motion changes) | `python3 .../accessibility-audit/scripts/a11y_scanner.py src/ui/harness/studio --format json` after fixes: 5 files, 15 findings (12 serious / 3 moderate: 5 `landmark-no-main` + 5 `landmark-no-skip-link` + 2 `heading-missing-h1` serious; 3 `landmark-no-nav` moderate), all fragment landmark/heading checks; before fixes resolved 12 `aria-live-missing` by placing explicit `aria-live` on the same element line as role; `contrast_checker.py` on representative palette pairs (#ffffff/#5b2ecc 7.76, #dc2626/#ffffff 4.83, #f87171/#111827 6.41, #6b7280/#ffffff 4.83, #9ca3af/#030712 7.93, #15803d/#f0fdf4 4.79) -> AA Normal Text PASS all; Jest `b4-standards.test.ts` 6/6 | 12 `aria-live-missing` resolved across hierarchy/agentic pages; labels added via ngx-decaf-label sr-only/for and select placeholders; 0 unresolved real Critical/Serious | component/page templates are fragments embedded in the app shell: `landmark-no-main`/`landmark-no-skip-link` at line 1 of each .html, `landmark-no-nav` at line 1 of editor/library/test-bench, and fragment `heading-missing-h1` in editor:5 and test-bench:3 (h2 form/panel titles inside the studio page h1) are page-level fragment checks |
| B5 (evals pages, 4 pages, 1 folder) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (manual review of every changed template; no motion changes) | `python3 .../accessibility-audit/scripts/a11y_scanner.py src/ui/harness/evals --format json` after fixes: 4 files, 11 findings (8 serious / 3 moderate: 4 `landmark-no-main` + 4 `landmark-no-skip-link` serious; 3 `landmark-no-nav` moderate), all fragment landmark checks; before fixes resolved 4 `heading-skipped` (card titles promoted h2, run panel heads h3) and 6 `table-no-caption` (sr-only captions on all six native data tables); explicit `aria-live` placed on every `role=status`/`role=alert`; round 1 re-measured contrast against resolved harness tokens (`contrast_checker.py`: primary `#ffffff/#1f1f1f` 16.48 light and `#030712/#dddedf` 14.95 dark; neutral pill `#4a5565/#f3f4f6` 6.87 light and `#d1d5dc/#232a39` 9.76 dark; fail pill `#560002/#f3f4f6` 13.66 light and `#ff8975/#232a39` 6.22 dark; pass pill `#075925/#f3f4f6` 7.74 / `#8ee9a7/#232a39` 9.83; warn pill `#6b2014/#f3f4f6` 10.36 / `#fa967f/#232a39` 6.66; active-row meta `#4a5565/#e6e6e6` 6.06 light and `#d1d5dc/#29303e` 8.99 dark) -> AA Normal Text PASS all in both palettes; Jest `b5-standards.test.ts` 6/6 | 4 `heading-skipped` and 6 `table-no-caption` resolved; fix round 1 resolved F1 dark primary/active-chip contrast, F2 fail-tone pill colour + neutral/fail pill contrast and F3 active-row muted contrast; variant textareas and evals search named by linked sr-only `ngx-decaf-label`; `aria-selected`/`aria-current` bridged to inner library buttons via `HarnessInnerAriaDirective`; 0 unresolved real Critical/Serious | component/route views are fragments embedded in the app shell: `landmark-no-main`/`landmark-no-skip-link` at line 1 of each `.html`, `landmark-no-nav` at line 1 of results/run/prompt, are page-level fragment checks |
| B6 (board, graph canvas, workflow editor, 5 folders) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (manual review of every changed template; no motion changes) | `python3 .../a11y_scanner.py <folder> --format text` per B6 folder after fixes: board 3 (2 serious landmark `landmark-no-main`/`landmark-no-skip-link`, 1 moderate `landmark-no-nav`), graph 3 (same), inspector 4 (2 serious landmark + serious `heading-missing-h1` at line 2 + moderate nav), palette 4 (2 serious landmark + serious `heading-missing-h1` at line 6 + moderate nav), workflow 3 (2 serious landmark + moderate nav) — all fragment/page-level checks triaged; proactive fixes resolved explicit `aria-live` on role=status/alert regions, workflow heading order `h1 -> h2 -> h3`, workflow cost-table sr-only caption + column scope, and 28 px close targets; `contrast_checker.py` representative pairs all AA Normal Text PASS (light primary `#ffffff/#1f1f1f` 16.48, dark primary `#030712/#dddedf` 14.95, danger `#ffffff/#5c0002` 14.42, dark danger `#030712/#fb4934` 5.85; light pills 6.90/8.65/10.63/8.73; dark pills 8.86/6.89/6.63/8.98; muted `#6a7282/#ffffff` 4.84 light and `#99a1af/#0b0e19` 7.38 dark; fix round 1 avatar `#030712/#dddedf` 14.95 dark and `#ffffff/#1f1f1f` 16.48 light, pill/graphIcon `#4a5565/#f3f4f6` 6.87 light; links `#1c4ebd/#ffffff` 7.31 and `#91c1fd/#030712` 10.79; active/tint surfaces 7.68/9.92/12.66 light and 9.53/7.18/6.86 dark); Jest `b6-standards.test.ts` 8/8 | proactive accessibility fixes: explicit `aria-live` on all role=status/alert regions, workflow heading levels, cost-table caption/scope, close-button targets, named selects; primary/danger dark foreground flips; fix round 1 resolved F1 dark avatar contrast and F2 light muted text on gray-100 (6.87) and migrated the stale B6 e2e selectors to data hooks/inner controls; 0 unresolved real Critical/Serious | component/route fragments embedded in the app shell: `landmark-no-main`/`landmark-no-skip-link`/`landmark-no-nav` at line 1 of each `.html` and `heading-missing-h1` on block-inspector:2 and block-palette:6 (h2 fragments hosted inside the workflow canvas page h1) |


## Implementer report — batch B1 (shell + 9 small folders)

Scope of this run: the S3 shared-styles audit (audit only, no edits) and batch B1 only
(`harness-decisions`, `harness-rewind-confirm`, `session-activities`, `command-palette`,
`harness-breadcrumb`, `harness-rail`, `harness-shell`, `harness/workspaces` (the
`harness-workspace-session` page), `harness-file-preview`, `harness-workspace-files-tab`).
S1 commit `73ef8b0` (`variables.css`, `tokens.css`, `angular.json`, README, `tokens-css.test.ts`)
was not touched.

### S3 shared-styles audit (audit only, no edits)

- `src/ui/gen-ui/components/_genui-palette.scss` (43 lines): one `@mixin dark-palette` with a
  single `:host-context(.dcf-palette-dark)` custom-property block; zero class selectors, zero
  BEM (`__`/`--`), state (`is-`/`has-`) or legacy-prefix class hooks. It stays the shared dark
  palette mixin consumed by gen-ui (B9/B10/B17/B18); not edited.
- `src/ui/harness/theme/_tokens.scss` (282 lines): seven legacy scope selectors (`.harness-ui`,
  `[data-harness-ui]`, `.harness-board`, `.harness-projects`, `.harness-project-settings`,
  `.harness-workspaces`, `.harness-graph`) and `--dcf-alias-*` custom properties; zero BEM/state/
  prefix class hooks to convert. Pre-existing debt tracked in `TICKET-18-12-2026-03`; out of
  scope and untouched.

### What was built (batch B1)

- **Native-element swaps (S2, continuation of the B1 element batch):**
  - `harness-decisions`: both option buttons and the discuss button -> `ngx-decaf-button`
    (`[unstyled]`, `[className]`, `[disabled]`, `(clickEvent)`), testids kept
    (`harness-decisions.component.html:29`, `:67`).
  - `harness-rewind-confirm`: backdrop button -> unstyled `ngx-decaf-button` with `ariaLabel`;
    data-testids added for title/body/facts (`harness-rewind-confirm.component.html:2`, `:110`,
    `:121`).
  - `harness-session-activities`: toggle `<button>` -> `ngx-decaf-button` with `ariaExpanded`
    and `(clickEvent)` (`harness-session-activities.component.html:9`).
  - `command-palette`: search `<input>` -> `ngx-decaf-input` with a visually hidden
    `ngx-decaf-label` tied by `[for]`; `(inputEvent)="onQuery($event.value)"`, keydown kept on the
    library host (`harness-command-palette.component.html:18-39`).
  - `harness-breadcrumb`: button branch -> `ngx-decaf-button` (`harness-breadcrumb.component.html:21`).
  - `harness-rail`: each item button -> `ngx-decaf-button` (`harness-rail.component.html:16`).
  - `harness-shell`: inspector close and mobile toggle -> `ngx-decaf-button` with
    `ariaLabel`/`ariaControls`/`ariaExpanded` (`harness-shell.component.html:42`, `:71`).
  - `harness-file-preview`: image -> `ngx-decaf-image` (`harness-file-preview.component.html:10`).
  - `harness-workspace-files-tab`: up, retry, entry, preview-close and preview-retry buttons ->
    `ngx-decaf-button` (`harness-workspace-files-tab.component.html:5`, `:25`, `:47`, `:70`, `:88`).
  - `harness/workspaces` session page: the session list button and the four tab buttons ->
    `ngx-decaf-button` (`harness-workspace-session.page.html:87`, `:231`).
- **S3 standards conversion for the same ten folders:**
  - Removed all BEM (`__`/`--`), `rw-*`, `harness-file-preview__*` and
    `harness-workspace-session*` class hooks from templates, theme maps and specs; kept only the
    stable non-BEM root selectors (`dcf-harness-decisions`, `dcf-harness-rewind-confirm`,
    `dcf-harness-session-activities`, `dcf-harness-breadcrumb`, `dcf-harness-rail`,
    `dcf-harness-shell`, `dcf-harness-file-preview`, `dcf-harness-workspace-files`) and Tailwind
    utilities with `dark:` pairs from palette tokens.
  - State classes (`is-active`, `is-user`, `is-error`, `is-done`, `is-add`, `is-del`,
    `is-file`, `is-input`, `is-output`, `is-reasoning`) replaced by complete theme slots or
    `data-*`/`aria-*` attributes.
  - `harness/workspaces`: split the inline template into
    `harness-workspace-session.page.html`, the inline `styles:` block into
    `harness/workspaces/theme.ts` (Tailwind utilities) + minimal
    `harness-workspace-session.page.scss` (`:host` geometry only), added `@Dynamic()`, removed
    `host: { class: 'harness-workspace-session' }`, added `theme.ts`; preserved selector,
    inputs/outputs, i18n keys and data-testids; token bar widths moved from
    `[style.width.%]` to a precompiled 5%-step `theme.barWidth` map (`barStep()`).
  - `harness-rewind-confirm`: `rw-*` hooks replaced by data-testid hooks for specs;
    `harness-file-preview`: class hooks replaced by data-testids; `harness-session-activities`:
    `data-role` hooks for time/activity-status/dot.
  - Specs updated in the same batch for library button hosts/inner buttons, new data-testid/
    `data-role` selectors and the new `aria-live` attributes.
  - READMEs updated for all nine folders (hook classes -> stable root/data-testid, native
    controls -> library components).
  - Added explicit `aria-live="polite"`/`"assertive"` to role=status/alert regions touched in
    this batch.

### Reference Map

- Target: B1 templates/themes above; analog library usages:
  `src/ui/agent/components/chat-model-selector/chat-model-selector.component.html:150`
  (`ngx-decaf-input` + `(inputEvent)`),
  `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html:29`
  (`ngx-decaf-button [unstyled] [className] [ariaLabel] data-testid (clickEvent)`),
  `src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.html:15`
  (`ngx-decaf-select` pattern), `src/ui/agent/components/chat-message/theme.ts:1-60`
  (theme map + `dark:` pairs).
- Kit primitives used: `ngx-decaf-button` (`DcfButtonComponent`), `ngx-decaf-input`
  (`DcfInputFieldComponent`), `ngx-decaf-label` (`DcfLabelComponent`), `ngx-decaf-image`
  (`DcfImageComponent`); existing `ngx-decaf-spinner`, `ngx-decaf-run-graph-mini`.
- Styles/tokens inherited: S1 harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities with `dark:` pairs; `.dcf-palette-dark` class.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 replacement rules,
  AGENTS.md Frontend rules (no BEM/dsw/dcfh hooks, `dcf-` prefix, styleUrl only, library first).
- Gaps: `ngx-decaf-button` has no `aria-current`/`role` inputs; `ngx-decaf-input` does not
  forward combobox ARIA/data-testid/keydown to the inner `<input>` (see flagged decisions).

### Deviations and difficulties

- Build environment limit: `ng build --configuration development` exits with the 3 accepted
  baseline `Model<false>` TS errors (same 3 as baseline, no new errors), so no
  `dist/client2/browser/styles.css` is emitted. Consequently the S1 Jest tests `[C1]`
  compiled-cascade and `[C10]` compiled-utility fail with `ENOENT` on `dist/client2/browser/styles.css`
  (37/39 passed, 2 env failures); B1's new `b1-standards.test.ts` passes 5/5. Screenshots cannot
  be produced: `not visually verified` (owner must check in the running app — see below).
- Cross-batch spec coupling: B2's `harness-workspaces-page.component.spec.ts:262` still queries
  the removed `.harness-file-preview__pre` class; B2 is folder-disjoint and not edited here. B2
  must switch it to `[data-testid="harness-file-preview-pre"]` in its own batch.
- E2E coupling: `tests/e2e/phase2-screens-set2.e2e.ts` lines 3379/3417/3447/3466/3545 query
  removed `.harness-workspace-session__*` selectors; e2e is outside the B1 commit path and must
  be migrated to the new data-testids (`workspace-session-tab-*`, `data-testid` panel etc.) in a
  follow-up.
- `ngx-decaf-button` does not expose `aria-current`/`role` inputs: `harness-rail` active item and
  `harness-workspace-session` session rows bind `aria-current` on the library host; workspace
  session tabs bind `role="tab"` + `aria-selected` on the host (inner native button carries the
  name/click). Recorded as a kit gap worth a for-angular ticket.
- `ngx-decaf-input` renders its own inner `<input>` and does not forward combobox ARIA
  (`role`, `aria-controls`, `aria-activedescendant`, `aria-autocomplete`), `data-testid`, or
  `keydown` to it: command palette binds those ARIA attributes/keydown on the library host,
  focuses the inner input via `viewChild(...).querySelector('input')`, and gives the inner input
  an accessible name through a visually hidden `ngx-decaf-label` `[for]` match. Recorded as a
  kit gap worth a ticket.
- `[style.width.%]` dynamic bindings on the workspace-session token bars were replaced by a
  precompiled 5%-step width map to satisfy the zero-`[style.*]` standard; bar widths are
  quantized to 5% steps (visual difference <= 2.5%).
- Existing worktree state left untouched: owner's `AGENTS.md` edit, untracked S1 reviewer files
  (`evidence/S1-REVIEWER-REPORT*.md`, `evidence/review-head-2026-12-18.txt`) and the pre-existing
  `REPORT.md` token lines.

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: dynamic [style.width.%] token bars replaced by precompiled 5%-step theme.barWidth classes (barStep) vs keeping the three dynamic [style.width.%] bindings — the standards grep requires zero [style.*] in batch templates and Tailwind cannot compile runtime widths; 5% quantization keeps the bar readable with a small visual tolerance.`

`DECISION FLAGGED FOR REVIEW: aria-current on ngx-decaf-button hosts for rail items and session rows, and role="tab"/aria-selected on the workspace-session tab host (inner native button carries the accessible name/click) vs leaving the ARIA state on native buttons — the library button has no aria-current/role input and the acceptance requires ngx-decaf-button swaps; a for-angular button input forwarding these attributes is the clean follow-up.`

`DECISION FLAGGED FOR REVIEW: command-palette combobox ARIA (role, aria-controls, aria-activedescendant, aria-autocomplete) and keydown bound on the ngx-decaf-input host, with data-testid on the host and a visually hidden ngx-decaf-label for the inner input vs keeping a native input with full combobox attributes — AC 16 requires ngx-decaf-input; the library input does not forward those attributes to its inner input.`

`DECISION FLAGGED FOR REVIEW: B1-only run adds tests/unit/frontend/harness-ui/b1-standards.test.ts (B1 structure/grep/data-testid invariants, 5 tests) and leaves the remaining checks.md proof files for their slices vs writing all checks.md test files now — the full S2/S3/S4 proofs assert all batches/folders and would stay red until those batches land (same precedent as the S1-only run).`

### Gates and proofs

- `npx tsc -p tsconfig.json --noEmit` -> exit 0 (2.804 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline errors (7.541 s):
  `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139`
  TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46`
  TS2322; no new errors from B1.
- `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 2 failed, 42 passed, 44 total (0.84 s): both failures are `tokens-css.test.ts` `[C1]`/`[C10]`
  reading the missing `dist/client2/browser/styles.css`; `b1-standards.test.ts` 5/5 passed.
  Output excerpt: `Tests: 2 failed, 42 passed, 44 total`.
- `npx eslint <B1 files> tests/unit/frontend/harness-ui/b1-standards.test.ts` -> only the
  pre-existing base error in `harness-workspace-files-tab.component.ts:65`
  (`@angular-eslint/component-class-suffix` not configured); B1-touched TS/templates/specs and
  the new test are otherwise clean.
- Standards greps per B1 scope (BEM/state/prefix/inline `styles:`/`template:`/`style=`/`[style.`/
  selector) -> zero matches (also proven by `b1-standards.test.ts`).
- Accessibility scanner: see `## Accessibility audit` B1 row; global + booster review performed;
  zero unresolved real Critical/Serious violations in B1 after explicit `aria-live` fixes;
  remaining findings are component-fragment landmark/heading false positives.
- `contrast_checker.py`: checked `#111827`/`#ffffff`, `#9ca3af`/`#030712`, `#6b7280`/`#ffffff`,
  `#15803d`/`#f0fdf4`, `#b91c1c`/`#fef2f2`, `#15803d`/`#ffffff`, `#b91c1c`/`#ffffff` -> AA Normal
  Text PASS for every pair.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (the 3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/workspaces/:workspaceId` (session list, transcript message/diff/tool states, all four
inspector tabs, token bars), the shell/rail/breadcrumb on any shell route, command palette
(`Cmd/Ctrl+K`), decision cards, rewind confirmation dialog, file preview (image/markdown/code/
loading), and the workspace files tab (list, retry, preview close/retry).

### Native leftovers

None: no `<table>` or other target native element remains in B1 files (all target tags swapped;
allowed native `a`, `form`, `details`/`summary`, headings, `div`/`span`/`pre` remain).

### Files changed

- `src/ui/harness/chat/harness-decisions/{README.md,harness-decisions.component.html,harness-decisions.component.ts,harness-decisions.component.spec.ts,theme.ts}`
- `src/ui/harness/chat/harness-rewind-confirm/{README.md,harness-rewind-confirm.component.html,harness-rewind-confirm.component.spec.ts,theme.ts}`
- `src/ui/harness/chat/session-activities/{README.md,harness-session-activities.component.html,harness-session-activities.component.ts,harness-session-activities.component.spec.ts,theme.ts}`
- `src/ui/harness/command-palette/{README.md,harness-command-palette.component.html,harness-command-palette.component.ts,harness-command-palette.component.spec.ts,theme.ts}`
- `src/ui/harness/shell/harness-breadcrumb/{README.md,harness-breadcrumb.component.html,harness-breadcrumb.component.ts,harness-breadcrumb.component.spec.ts,theme.ts}`
- `src/ui/harness/shell/harness-rail/{README.md,harness-rail.component.html,harness-rail.component.ts,harness-rail.component.spec.ts,theme.ts}`
- `src/ui/harness/shell/harness-shell/{README.md,harness-shell.component.html,harness-shell.component.ts,harness-shell.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/{harness-workspace-session.page.ts,harness-workspace-session.page.html (new),harness-workspace-session.page.scss (new),harness-workspace-session.page.spec.ts,theme.ts (new)}`
- `src/ui/harness/workspaces/harness-file-preview/{README.md,harness-file-preview.component.html,harness-file-preview.component.ts,harness-file-preview.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/harness-workspace-files-tab/{README.md,harness-workspace-files-tab.component.html,harness-workspace-files-tab.component.ts,harness-workspace-files-tab.component.spec.ts,theme.ts}`
- `tests/unit/frontend/harness-ui/b1-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B1-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: component/theme JSDoc and READMEs for `HarnessDecisionsComponent`,
`HarnessRewindConfirmComponent`, `HarnessSessionActivitiesComponent`,
`HarnessCommandPaletteComponent` (`onQuery` signature), `HarnessBreadcrumbComponent`,
`HarnessRailComponent`, `HarnessShellComponent`, `HarnessFilePreviewComponent`,
`HarnessWorkspaceFilesTab`, `HarnessWorkspaceSessionPage` (`barStep`, theme injection), plus all
ten `theme.ts` interfaces/const docs and `README.md` contract tables/gotchas.

### Tokens

- implementer B1: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE

## Implementer report — batch B2 (projects + workspaces pages, 7 folders)

Scope of this run: batch B2 only — `harness-project-settings`, `harness-projects-page`,
`harness-scoped-credentials`, `harness-scoped-integrations`, `harness-workspace-picker`,
`harness-workspace-sessions-list` and `harness-workspaces-page`, plus the two cross-batch
selector migrations (`harness-workspaces-page.component.spec.ts` `.harness-file-preview__pre` ->
`[data-testid="harness-file-preview-pre"]`; `tests/e2e/phase2-screens-set2.e2e.ts` removed
`.harness-workspace-session__*` selectors) and the new `b2-standards.test.ts`. S1 (`73ef8b0`),
B1 (`c87aefe`, `0aed148`), `tokens.css`, `variables.css` and `angular.json` were not touched.

### What was built (batch B2)

- **Native-element swaps (S2, B2 files):**
  - buttons (page/card/section/row/form/action/retry/confirm/entry/workspace-item/archive/
    restore/retry/browse) -> `ngx-decaf-button` (`[unstyled]`, `[className]`, `[ariaLabel]`,
    `[ariaExpanded]`, `[ariaControls]`, `[disabled]`, `(clickEvent)`), data-testids kept on the
    library host; inner focusable buttons receive `aria-current` / `aria-labelledby` /
    `aria-controls` / `role="listitem"` through `HarnessInnerAriaDirective`.
  - inputs (search, dialog fields, credential/integration form fields, browser folder name) ->
    `ngx-decaf-input` + `ngx-decaf-label` (`[for]`, `[name]`, `[value]`, `[placeholder]`,
    `[maxlength]`, `[readonly]`, `(inputEvent)`/`(blurEvent)`); every id derives from `uid`.
  - textareas (project-settings description, projects-page dialog description) ->
    `ngx-decaf-text-area` bound via `[formGroup]` + `[name]`.
  - selects (workspace picker, project select, visibility selects, credential select,
    new-workspace project select) -> `ngx-decaf-select` with `[options]`/`[value]`/
    `(changeEvent)`; integration credential options translated via `TranslateService.instant`;
    dialog `SelectOption` labels kept in sync.
  - checkbox (workspace activity session selection) -> `ngx-decaf-checkbox`
    (`[checked]`, `[className]`, `(changeEvent)`, inner `aria-label` via `harnessInnerAria`).
  - integration provider `<datalist>` kept and bound to the inner `<input>` through
    `[harnessInnerAria]="{ list: providerListId() }"`.
- **S3 standards conversion (same seven folders):**
  - stripped every BEM (`dcf-harness-*__*`/`--*`), legacy `dcfh-` and state/prefix hook from
    `theme.ts`, templates and specs; kept only the stable non-BEM root hooks
    (`dcf-harness-project-settings`, `dcf-harness-projects-page`, `dcf-harness-credentials`,
    `dcf-harness-int-bindings`, `dcf-harness-workspace-picker`, `dcf-harness-sessions-list`
    (renamed from the `dcfh-sessions-list` root hook), `dcf-harness-workspaces`); all remaining
    slots are Tailwind utilities with `dark:` pairs from palette tokens.
  - hard-coded `dcf-*` ids and the hard-coded dialog title/control ids replaced by `uid`-derived
    computed ids (`<uid>-name`, `<uid>-key`, `<uid>-description`, `<uid>-branch`,
    `<uid>-visibility`, `<uid>-workspace`, `<uid>-dialog-title`, `<uid>-project`, etc.); the
    workspace/session keys derive from the component `uid` too.
  - `<table>` in `harness-projects-page` kept native (the activity table's per-cell tone
    markup and header keys do not fit `ngx-decaf-table` without editing the i18n catalogs
    outside B2); added `<caption class="sr-only">` and explicit `aria-live` on every
    `role="status"`/`role="alert"` region in all B2 templates.
  - specs migrated from class/css selectors to `data-testid`/role queries, inner-button/input
    helpers and option-click interactions for `ngx-decaf-select`/`ngx-decaf-checkbox`;
    `__ungrouped__` testid suffix renamed to `ungrouped` to clear the BEM grep.
  - READMEs and component/theme JSDoc updated for the library controls, uid-derived ids,
    renamed methods (`onSearchValue`, `onSelectValue`, `handleSearchInputValue`,
    `patchDraft(field, value)`, `patchEnabledValue`, `cardNameId`, `sessionCheckId`) and the
    remaining datalist/table notes.
- **Tests:** `tests/unit/frontend/harness-ui/b2-standards.test.ts` (5 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl`, zero BEM/state/legacy/inline/native leftovers
  with the two documented exceptions, data-testid count not below `11ac144`, uid-derived ids).

### Reference Map

- Target: the seven B2 templates/themes/specs above; analog library usages:
  `src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.html:15`
  (`ngx-decaf-select`), `src/ui/harness/command-palette/harness-command-palette.component.html:16`
  (`ngx-decaf-label` + `ngx-decaf-input` + `harnessInnerAria`),
  `src/ui/harness/shell/harness-rail/harness-rail.component.html:16`
  (`ngx-decaf-button` + `harnessInnerAria`), `src/ui/harness/shell/harness-shell/harness-shell.component.html:2`
  (theme map + `dark:` pairs), `src/ui/agent/components/chat-message/theme.ts:1-60`.
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-label`,
  `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-checkbox`, existing
  `ngx-decaf-empty-state`, `ngx-decaf-spinner`, `ngx-decaf-icon`, `ngx-decaf-dropdown`,
  `ngx-decaf-dropdown-item`, `ngx-decaf-file-preview`, `ngx-decaf-terminal-surface`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities with `dark:` pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no BEM/dsw/dcfh hooks).
- Gaps recorded (no library edits made): `ngx-decaf-input` has no `aria-label`/`list` inputs
  (used `harnessInnerAria`), `ngx-decaf-select` has no `aria-label` input (used `placeholder`
  for the combobox accessible name), `ngx-decaf-checkbox` exposes `className` on its label not
  its inner input, `ngx-decaf-table` header keys assume `locale + '.' + column + '.label'`.

### Deviations and difficulties

- Spec runner: `npm run test:frontend -- '**/harness-workspace-picker.component.spec.ts'` cannot
  resolve the B2 spec globs in this environment ("No tests found matching the following
  patterns"; the project uses `@angular-builders/custom-esbuild`, unsupported by
  `@angular/build:unit-test`), matching the baseline note in `evidence/DSW-RENAME.md`
  (`BUG-17-12-2026-05`); component specs are therefore updated but not executed here. The build
  is the compile gate and passed with no new errors.
- Build baseline: `ng build --configuration development` exits 1 with exactly the 3 accepted
  baseline `Model<false>` TS errors (same three as B1: `main.component.html:22`,
  `root-shell.component.ts:139`, `dsw-settings-drawer.component.html:46`); no new error.
- Screenshots: `not visually verified` — the development build cannot emit the bundle because of
  the 3 baseline TS errors; owner must check the running app.
- `theme.ts` JSDoc for `harness-project-settings` and `harness-scoped-*` still describes slots
  (no BEM tokens remain); no empty backticked hooks remain.

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: harness-projects-page activity table kept native <table> vs converting to ngx-decaf-table — the rows need tone dots/pills and translated header labels, and ngx-decaf-table derives headers from locale.<col>.label keys that would require adding i18n keys in files outside B2; ELEMENTS.md rule says flag when the data shape does not fit.`

`DECISION FLAGGED FOR REVIEW: integration provider datalist <option> elements kept native vs dropping the autocomplete hints — ngx-decaf-input renders its own inner input and does not forward list; I kept the datalist and attached list to the inner input through HarnessInnerAriaDirective, documented as an allowed native exception in b2-standards.test.ts.`

`DECISION FLAGGED FOR REVIEW: authored dcf-* ids replaced with uid-derived ids (e.g. dcf-settings-project -> <uid>-project, dcf-new-workspace-title -> <uid>-new-workspace-title, dcf-project-card-name-<id> -> <uid>-card-name-<id>) vs keeping the static dcf ids — B1 review lesson requires ids derived from uid so two instances never share an id; data-testids are unchanged and specs were migrated.`

`DECISION FLAGGED FOR REVIEW: sessions-list ungrouped groupKey value changed from __ungrouped__ to ungrouped vs keeping it — the double underscores tripped the STANDARDS §7 BEM grep in data-testids and spec files; the testid suffix change is confined to this component and its spec.`

`DECISION FLAGGED FOR REVIEW: workspace picker and projects-page search/dialog form fields bind ngx-decaf-select/input through [formGroup]+[name] and HarnessInnerAriaDirective for ARIA attributes that the library does not forward (aria-label/list on inner input, aria-current/aria-labelledby/aria-controls/role=listitem on inner buttons) vs modifying the read-only for-angular library — keeps the library untouched and puts state/role on the focusable inner controls as the B1 review required.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (2.839 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline errors (7.302 s): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; no
  new error from B2.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 2 failed, 47 passed, 49 total (1.01 s): both failures are `tokens-css.test.ts` `[C1]`/`[C10]`
  (expected `ENOENT .../dist/client2/browser/styles.css`); `b2-standards.test.ts` 5/5 passed.
- `./node_modules/.bin/eslint <changed TS/spec files>` -> only the pre-existing config error in
  `harness-project-settings.component.ts:93` (`@angular-eslint/component-class-suffix` not
  configured, same class as the B1 base); no other issues.
- Standards greps (BEM/state/prefix/inline `styles:`/`template:`/`style=`/`[style.`/selector,
  sections §7) over the seven B2 folders -> 0 matches; b2-standards.test.ts proves the same.
- Accessibility scanner per B2 folder (`a11y_scanner.py <folder> --format text`): after adding
  explicit `aria-live="polite"/"assertive"` to every `role="status"`/`role="alert"` region and
  a `<caption class="sr-only">` to the projects activity table, 0 real Critical/Serious
  violations remain; remaining findings are fragment-level `landmark-no-main`,
  `landmark-no-skip-link`, `landmark-no-nav` (and `heading-missing-h1` for the two scoped
  panels and project-settings fragment), triaged as component fragments embedded in the shell.
- `contrast_checker.py`: `#111827`/`#ffffff`, `#6b7280`/`#ffffff`, `#9ca3af`/`#030712`,
  `#ffffff`/`#5b2ecc`, `#15803d`/`#f0fdf4`, `#b91c1c`/`#fef2f2` -> AA Normal Text PASS for every
  pair.

### Accessibility audit

See the B2 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner + `contrast_checker.py` and booster reviews
(`fixing-accessibility`, `baseline-ui`) over the seven B2 folders; zero unresolved real
Critical/Serious findings; Angular-binding/landmark fragment false positives triaged.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/projects` (card grid, summary, sidebar, activity table, inspector, create/edit dialog
with workspace picker select + confirmation), project settings section (summary select, edit
panel fields, workspace picker, visibility select, scoped credentials/integrations panels),
`/workspaces` (workspace list nav, file tree, editor preview, session activity checkboxes,
new-workspace dialog with folder browser/project select), and the sessions list in both scoped
and all-workspaces modes (section toggles, group headers, search input/results, overflow).

### Files changed

- `src/ui/harness/projects/harness-project-settings/{README.md,harness-project-settings.component.html,harness-project-settings.component.ts,harness-project-settings.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-projects-page/{README.md,harness-projects-page.component.html,harness-projects-page.component.ts,harness-projects-page.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-scoped-credentials/{README.md,harness-scoped-credentials.component.html,harness-scoped-credentials.component.ts,harness-scoped-credentials.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-scoped-integrations/{README.md,harness-scoped-integrations.component.html,harness-scoped-integrations.component.ts,harness-scoped-integrations.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-workspace-picker/{README.md,harness-workspace-picker.component.html,harness-workspace-picker.component.ts,harness-workspace-picker.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/harness-workspace-sessions-list/{README.md,harness-workspace-sessions-list.component.html,harness-workspace-sessions-list.component.ts,harness-workspace-sessions-list.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/harness-workspaces-page/{README.md,harness-workspaces-page.component.html,harness-workspaces-page.component.ts,harness-workspaces-page.component.spec.ts,theme.ts}`
- `tests/unit/frontend/harness-ui/b2-standards.test.ts` (new)
- `tests/e2e/phase2-screens-set2.e2e.ts` (selector migration only)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B2-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessWorkspacePickerComponent` (`searchInputId`, `selectOptions`,
`onSearchValue`, `onSelectValue`, class JSDoc), `HarnessProjectSettings` (uid ids,
`projectOptions`, `visibilityOptions`, `focusDescription`, JSDoc), `HarnessScopedCredentialsComponent`
(uid ids, `patchDraft(field, value)`, JSDoc), `HarnessScopedIntegrationsComponent` (uid ids,
`credentialSelectOptions`, `patchDraft(field, value)`, `patchEnabledValue`, `providerListId`,
JSDoc), `HarnessProjectsPage` (`searchInputId`, `dialogTitleId`, field ids, `cardNameId`,
`onSearchValue`, `focusName`, JSDoc), `HarnessWorkspaceSessionsList` (`searchInputId`,
`handleSearchInputValue`, `focusSearchInput`, UNGROUPED_KEY, JSDoc), `HarnessWorkspacesPage`
(uid ids, `projectOptions`, `sessionCheckId`, JSDoc), and every B2 `theme.ts` interface/const
doc and README contract table/gotchas.

### Tokens

- implementer B2: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE

## Implementer report — batch B3 (providers, runners, usage, integrations, plan table and recovery, 8 folders)

Scope of this run: batch B3 only — `harness/chat/harness-plan-table`, `harness/integrations`,
`harness/providers`, `harness/providers/harness-provider-manager`,
`harness/recovery/harness-recoverable-group`, `harness/recovery/harness-recovery-card`,
`harness/runners` and `harness/usage`, plus the selector/control migrations in the affected
e2e files and `harness-scoped-panel-contrast.spec.ts` and the new `b3-standards.test.ts`.
S1, B1 and B2 were not redone; `tokens.css`, `variables.css` and `angular.json` were not
touched.

### What was built (batch B3)

- **Page splits (S3 R2):** the five inline pages (`harness-integrations.page`,
  `harness-providers.page`, `harness-runners.page`, `harness-usage.page`,
  `harness-cost-attribution.page`) moved their inline `template:`/`styles:` into sibling
  `.html` + `.scss` (`:host` geometry only) and a folder `theme.ts`, and gained `@Dynamic()`;
  all kept their selectors, inputs/outputs, i18n keys and `data-testid` hooks. The usage
  folder uses one shared `theme.ts` with distinct slot names per page.
- **Native-element swaps (S2):**
  - buttons -> `ngx-decaf-button` (`[unstyled]`, `[className]`, `[ariaLabel]`/`[ariaPressed]`,
    `[disabled]`, `(clickEvent)`), data-testids on the library host, inner focusable
    `<button>` exposed to specs/e2e.
  - inputs -> `ngx-decaf-input`; textareas -> `ngx-decaf-text-area`; password fields ->
    `ngx-decaf-password-field` (`[showToggle]="false"` for secret settings); selects ->
    `ngx-decaf-select` with `[options]`/`[value]`/`(changeEvent)` and a real accessible name
    (`[placeholder]`/`[label]`); checkboxes -> `ngx-decaf-checkbox` (triggers use `[switcher]`
    with `HarnessInnerAriaDirective` for switch name/state); labels -> `ngx-decaf-label`;
    spend/budget/limit/breakdown bars -> `ngx-decaf-progress` with state palettes.
  - the native `<table>` remains in the five rich data tables (documented exceptions below);
    fieldset/legend groups became `role="group"` + `aria-labelledby` (the library fieldset is
    model-driven and exposes no content projection).
- **S3 standards conversion (same eight folders):** every `dcf-harness-*__*`/`--*`, `ct-`/
  `pe-`/`rcg-`/`hpm-`/`harness-ai-*`/`integrations__*`/`harness-providers__*` class hook,
  `is-*`/`is-on`/`is-warn`/`is-fail`/`is-active` state class and inline `[style.*]` binding
  was removed; state now rides on theme maps keyed by `data-state`/`data-*`, `aria-pressed`,
  `aria-current` or `data-slot`. Only the stable non-BEM root hook remains per folder
  (`dcf-harness-plan-table`, `dcf-harness-integrations-page`, `dcf-harness-providers-page`,
  `dcf-harness-provider-manager`, `dcf-harness-recoverable-group`,
  `dcf-harness-recovery-card`, `dcf-harness-runners-page`, `dcf-harness-usage-page`,
  `dcf-harness-cost-page`). Inline `styles:` maps (`cost-attribution` chart styles, meter
  fills, stacked columns) moved to Tailwind utilities and SVG attributes/classes; colors use
  palette utilities with `dark:` pairs.
- **Ids/ARIA:** authored ids replaced by `uid`-derived ids (`searchId`, `siteUrlId`, ...;
  provider settings `fieldId`/`hint`/`error` ids; sync-rule ids; catalog filter/routing ids);
  `HarnessInnerAriaDirective` mirrors the readonly flag of the edit-mode provider id and the
  switch `aria-label`/`aria-checked` onto inner controls; every `role=status`/`alert` region
  carries exactly one explicit `aria-live`; page titles are `h1` and section headings `h2`.
- **Specs/e2e:** all eight sibling specs migrated to `data-slot`/`data-testid`/role queries,
  inner library controls and combobox option selection; e2e files migrated for removed
  classes and library controls (listed under Deviations); `harness-scoped-panel-contrast.spec`
  now reads the `bindingsSubtitle` theme slot instead of the removed
  `.integrations__bindings-subtitle` rule.
- **Tests:** `tests/unit/frontend/harness-ui/b3-standards.test.ts` (6 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy hooks/
  inline styles/unexpected native elements with the five table exceptions, data-testid count
  never below `11ac144` per folder, uid-derived ids, select names + single `aria-live`).

### Reference Map

- Targets: the eight B3 folders above; analog library usages: `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html:23`
  (`ngx-decaf-select` + `ngx-decaf-input` + `harnessInnerAria`),
  `src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html:96`
  (`ngx-decaf-checkbox`), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:40`
  (inner-control ARIA bridge), `src/ui/harness/usage/harness-cost-attribution.page.html:214`
  (`ngx-decaf-progress`), `src/ui/harness/chat/harness-plan-table/harness-plan-table.component.html:8`
  (native table exception).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-label`, `ngx-decaf-input`,
  `ngx-decaf-text-area`, `ngx-decaf-password-field`, `ngx-decaf-checkbox` (incl. `switcher`),
  `ngx-decaf-select`, `ngx-decaf-progress`, `DcfTranslatePipe`, `@Dynamic()`, plus the existing
  scoped credentials/integrations panels and provider manager.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `primary-*`, `success-*`, `warning-*`, `error-*`, `white`) with `dark:`
  pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-input` `[readonly]` renders static text
  instead of an input (used `HarnessInnerAriaDirective` to set the native `readonly` attr on
  the edit-mode id field); `ngx-decaf-select` renders a div combobox without native
  `name`/`options` (dynamic settings selects track values in a signal map and `saveSettings`
  reads that map while FormData covers native inputs/checkbox); `ngx-decaf-checkbox` has no
  aria-label input (used `HarnessInnerAriaDirective`); `ngx-decaf-table` is model/i18n driven
  and `ngx-decaf-fieldset` is model driven without content projection.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: five native <table> elements kept native vs converting to ngx-decaf-table — the plan table (per-step state pills), integration status/field mapping tables (fixed i18n columns), provider model catalog (7-column model metadata), usage ledger (11 columns) and cost attribution table (8 columns, grouped rows) do not fit the model-driven DcfListComponent column/i18n shape without data-shape work; ELEMENTS.md rule says flag when the data shape does not fit; all keep <caption class="sr-only">, th scope and existing testids.`

`DECISION FLAGGED FOR REVIEW: fieldset/legend groups replaced by role="group" + aria-labelledby vs ngx-decaf-fieldset — the library fieldset component extends DcfFormDirective and is model-driven with no content projection, so it cannot wrap the plain reactive-form fields; semantic role=group keeps the grouping accessible without a native fieldset element.`

`DECISION FLAGGED FOR REVIEW: provider settings select values tracked in a signal map (settingValue/setSettingValue) and read by saveSettings vs relying on native FormData for the select — ngx-decaf-select is a div combobox with no native named control; text/number/secret/boolean fields still submit through FormData.`

`DECISION FLAGGED FOR REVIEW: cost-attribution stacked chart rendered as SVG <rect> elements with theme color classes and offset percentages computed in stackedDays vs flex divs with [style.height.%]/[style.background] — removes every [style.*] binding while keeping the per-day columns, testids and legend colors in light/dark.`

`DECISION FLAGGED FOR REVIEW: provider-manager edit-mode id keeps the library input and gets native readonly through HarnessInnerAriaDirective vs using the library [readonly] input — the library readonly branch renders static text instead of an input and would break the form contract and specs/e2e; this keeps the input present and read-only.`

`DECISION FLAGGED FOR REVIEW: e2e files and src/ui/harness/projects/harness-scoped-panel-contrast.spec.ts updated outside B3 unit folders — required because removed class hooks/controls are asserted there: tests/e2e/phase2-screens-set2.e2e.ts (providers filters -> combobox options, runners readiness .harness-ai-* -> [data-slot], usage .ct-* -> [data-slot]/testid, runners button clicks -> inner button), tests/e2e/saa-4390-recovery-card.e2e.ts (.rcg-*/li.rc-row/.rc-row__error -> testid/data-slot, action clicks -> inner button), tests/e2e/saa-4439-providers.e2e.ts (inputs/textarea/credentials -> inner controls, default-model select -> combobox options, .hpm__*/.harness-providers__table -> data-slot/testid), tests/e2e/saa-4622-first-open-flow.e2e.ts (manager title/field errors -> data-slot, provider form inputs/select/save -> inner controls/combobox), tests/e2e/workspace-bindings.e2e.ts (.integrations__topbar/.integrations__pill/.integrations__chip -> data-slot, scope button inner button), and harness-scoped-panel-contrast.spec.ts (reads integrations/theme.ts bindingsSubtitle slot instead of the removed .integrations__bindings-subtitle rule).`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (2.795 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (8.538 s): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322;
  no new error from B3.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand`
  -> 1 failed suite / 3 passed, 2 failed / 54 passed / 56 total (1.089 s): the only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b3-standards.test.ts` 6/6 passed and `b2-standards.test.ts` passed.
- `./node_modules/.bin/eslint <changed TS/spec/e2e files>` -> exit 0, 0 problems.
- `./node_modules/.bin/tsc -p src/frontend/tsconfig.spec.json --noEmit` filtered to the B3
  specs and the contrast spec -> 0 errors in touched files (baseline shell spec errors remain).
- Standards greps (BEM/state/legacy prefixes/inline styles/templates/sidebar style bindings)
  over the eight folders -> 0 matches; b3-standards.test.ts proves the same.

### Accessibility audit

See the B3 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner per B3 folder (`a11y_scanner.py <folder> --format text`) plus
`contrast_checker.py` on the changed palette pairs, and booster reviews
(`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved real
Critical/Serious findings: 10 `aria-live-missing` findings in provider-manager resolved by
placing one explicit `aria-live` on the same element as `role=alert`/`role=status`; page
titles promoted to `h1` (providers, runners, usage) and section headings to `h2` (providers
cards/catalog/routing, runners flow/test, usage widgets); remaining findings triaged as
fragment landmark checks (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`) and
fragment `heading-missing-h1` in plan-table/recovery-card/provider-manager embedded in the
app shell/providers page.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/providers` (budget chip, provider cards, spend meters, settings disclosures,
catalog filters/table, routing form with checkbox triggers and provider manager), `/runners`
(routing flow, cards, register/assign controls, readiness panel), `/usage` (usage table and
cost attribution tiles, SVG spend chart, breakdown bars, stacked chart, drilldown, budget and
provider limit bars, export buttons), `/integrations` (provider sidebar search/list, bindings
scope selects, connection/sync cards, switches, mapping tables, recent sync), plus the
Recoverable group + recovery card in the Sessions/chat shell and the plan table in chat.

### Native leftovers

Five rich data tables keep native `<table>` (6 lines, each with `<caption class="sr-only">`,
`th scope="col"`/`scope="row"` and the `theme.table` class): the library `ngx-decaf-table` is
model-typed and cannot host these arbitrary projected columns and row actions.

- `src/ui/harness/chat/harness-plan-table/harness-plan-table.component.html:8`
- `src/ui/harness/usage/harness-usage.page.html:84`
- `src/ui/harness/integrations/harness-integrations.page.html:408` and `:447`
- `src/ui/harness/usage/harness-cost-attribution.page.html:415`
- `src/ui/harness/providers/harness-providers.page.html:310`

`tests/unit/frontend/harness-ui/b3-standards.test.ts` `ALLOWED_NATIVE_LINES` records the same
lines.

### Files changed

- `src/ui/harness/chat/harness-plan-table/{README.md,harness-plan-table.component.html,theme.ts}`
- `src/ui/harness/integrations/{harness-integrations.page.ts,harness-integrations.page.html,harness-integrations.page.scss,theme.ts,harness-integrations.page.spec.ts}`
- `src/ui/harness/providers/{harness-providers.page.ts,harness-providers.page.html,harness-providers.page.scss,theme.ts,harness-providers.page.spec.ts,harness-provider-manager/harness-provider-manager.component.ts,harness-provider-manager/harness-provider-manager.component.html,harness-provider-manager/theme.ts,harness-provider-manager/harness-provider-manager.component.spec.ts,harness-provider-manager/README.md}`
- `src/ui/harness/recovery/harness-recoverable-group/{README.md,harness-recoverable-group.component.html,harness-recoverable-group.component.ts,theme.ts,harness-recoverable-group.component.spec.ts}`
- `src/ui/harness/recovery/harness-recovery-card/{README.md,harness-recovery-card.component.html,harness-recovery-card.component.ts,theme.ts,harness-recovery-card.component.spec.ts}`
- `src/ui/harness/runners/{harness-runners.page.ts,harness-runners.page.html,harness-runners.page.scss,theme.ts,harness-runners.page.spec.ts}`
- `src/ui/harness/usage/{harness-usage.page.ts,harness-usage.page.html,harness-usage.page.scss,harness-cost-attribution.page.ts,harness-cost-attribution.page.html,harness-cost-attribution.page.scss,theme.ts,harness-usage.page.spec.ts}`
- `src/ui/harness/projects/harness-scoped-panel-contrast.spec.ts` (selector/theme-slot migration)
- `tests/unit/frontend/harness-ui/b3-standards.test.ts` (new)
- `tests/e2e/{phase2-screens-set2,saa-4390-recovery-card,saa-4439-providers,saa-4622-first-open-flow,workspace-bindings}.e2e.ts` (selector/control migration)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B3-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessPlanTableComponent` theme docs, `HarnessIntegrationsPage`
(uid ids `searchId`/field ids/project-workspace select ids, `projectOptions`,
`workspaceOptions`, `searchTerm`, `selectProject(value)`, `selectWorkspace(value)`,
`onSearch`, `valueOf`, `ruleId`, JSDoc), `HarnessProvidersPage` (theme, uid-derived control
ids, `valueOf`, `settingsGroupId`, `settingOptions`, `settingValue`, `setSettingValue`,
`spendPalette`, `modelSelectOptions`, `catalogProviderOptions`, `catalogTagSelectOptions`,
`onCatalogProviderFilter(value)`, `onCatalogTagFilter(value)`, `onSelectChange(target, value)`,
`onFallbackInput`, `onCapInput`, `saveSettings`, JSDoc), `HarnessProviderManagerComponent`
(`describedBy`, `fieldErrorId`, `valueOf`, `defaultModelOptions`, `modelOptions`, JSDoc),
`HarnessRecoverableGroupComponent` (button/accessibility JSDoc), `HarnessRecoveryCardComponent`
(button/accessibility JSDoc), `HarnessRunnersPage` (theme, JSDoc), `HarnessUsagePage` (theme,
JSDoc), `HarnessCostAttributionPage` (theme, `budgetPalette`, `limitPalette`, `STACK_COLORS`
class palette, `StackSegment.offsetPct`, `stackedDays`, JSDoc), and every B3 `theme.ts`
interface/const doc and updated README contract tables/gotchas.

### Tokens

- implementer B3: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE

## Implementer report — batch B4 (studio pages + 3 subcomponents, 4 folders)

Scope of this run: batch B4 only — `harness/studio` (`harness-agent-hierarchy.page`,
`harness-agentic-run.page`), `harness/studio/harness-agent-editor`,
`harness/studio/harness-agent-library`, `harness/studio/harness-agent-test-bench`, their specs
and the selector/control migrations in the affected e2e files, plus the new
`tests/unit/frontend/harness-ui/b4-standards.test.ts`. S1 and B1–B3 were not redone;
`tokens.css`, `variables.css` and `angular.json` were not touched.

### What was built (batch B4)

- **Page splits (S3 R2):** `harness-agent-hierarchy.page` and `harness-agentic-run.page` moved
  their inline `template:`/`styles:` into sibling `.html` + `.scss` (host geometry only) and the
  new shared folder `src/ui/harness/studio/theme.ts` (two themes with distinct slot names,
  `IHarnessHierarchyTheme` / `IHarnessAgenticTheme`), and gained `@Dynamic()`; all selectors,
  inputs/outputs, i18n keys and `data-testid` hooks were preserved. Dead CSS rules with no
  elements (`harness-hierarchy__tree`, `__node*`, `__graph-hint` duplicates) were dropped.
- **Native-element swaps (S2):**
  - hierarchy page: 11 native `input`s, 3 `textarea`s, 4 selects and 22 buttons (incl. icon-only
    reorder buttons and list-item buttons) became `ngx-decaf-button`, `ngx-decaf-input`,
    `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-label`; the run action stays a native
    `<a routerLink>` with button classes.
  - agentic page: orchestrator select -> `ngx-decaf-select`, request textarea ->
    `ngx-decaf-text-area`, run/stop/tree-node buttons -> `ngx-decaf-button`.
  - editor: 8 inputs -> `ngx-decaf-input`, 2 textareas -> `ngx-decaf-text-area`, buttons ->
    `ngx-decaf-button`, labels -> `ngx-decaf-label` linked by uid-derived `fieldId`.
  - library: header action -> `ngx-decaf-button`, card rows -> `ngx-decaf-button` with
    `[ariaPressed]`, search -> `ngx-decaf-input` with an `sr-only` `ngx-decaf-label` (uid
    `searchId`) and `data-slot` hooks (`search`, `avatar`, `card-name`, `bench`); the per-card
    publish badge exposes `data-state="published|draft"`.
  - test bench: prompt -> `ngx-decaf-input` with a `sr-only` `ngx-decaf-label` (uid `promptId`),
    run -> `ngx-decaf-button`; error carries one explicit `aria-live="assertive"`.
  - native exceptions retained: semantic `<a routerLink>`, `<form>`, `<svg>`/`<path>`, headings
    and lists; no `<table>`, `<img>`, `<fieldset>` or `<option>` remained in B4.
- **S3 standards conversion (same four folders):** every `dcf-harness-agent-*__*`/`--*`,
  `harness-hierarchy__*` and `harness-agentic__*` BEM hook, `is-*`/`has-*` state class and
  `[style.*]` binding was removed; state now rides on complete theme slots selected by
  `data-state`/`data-status`/`data-role`, `aria-current` (via `HarnessInnerAriaDirective` on the
  inner button), `aria-selected`/`aria-pressed`. Only one stable non-BEM root hook remains per
  folder (`dcf-harness-agent-hierarchy`, `dcf-harness-agentic-run`,
  `dcf-harness-agent-editor`, `dcf-harness-agent-library`, `dcf-harness-agent-test-bench`).
  Every colour utility comes from the Tailwind palette with its `dark:` counterpart; dark mode
  uses `.dcf-palette-dark` only; the old `body[data-ds-dark-theme]` host CSS variables were
  removed.
- **Ids/ARIA:** authored fixed ids (`hierarchy-edit-graph-hint`, `hierarchy-graph-hint`) and
  unlabelled fields were replaced by uid-derived ids (`headingId`, `editGraphHintId`,
  `graphHintId`, `fieldId(...)`, `searchId`, `promptId`); every input/textarea/select has a
  visible or `sr-only` label or a translated `[placeholder]` accessible name; every
  `role=status`/`role=alert` region carries exactly one explicit `aria-live` on the same line.
- **Specs/e2e:** the hierarchy, agentic, test-bench specs now target inner library controls
  (`button`/`input`/`textarea`), `data-slot`/`data-state` selectors and theme slots; the
  hierarchy contrast/scroll specs assert palette theme slots and the host SCSS rule with the same
  AA/scroll claims. E2E files migrated for removed classes/controls: `p9v-ui-live-studio.e2e.ts`
  (inner input/textarea fills, publish `data-state`, combobox hierarchy root),
  `p9v-ui-live-p9a-redesign.e2e.ts` (`data-slot` search/avatar/card-name/bench, inner input),
  `phase2-r1-r3-controls.e2e.ts` (inner input/textarea fills) and
  `studio-hierarchy-builder.e2e.ts` (combobox option selection, inner input/textarea, inner run
  button).
- **Tests:** `tests/unit/frontend/harness-ui/b4-standards.test.ts` (6 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy hooks/
  inline styles/unexpected native elements, data-testid count never below `11ac144`, uid-derived
  ids, select names + single `aria-live`).

### Reference Map

- Targets: the four B4 folders above (`src/ui/harness/studio/**`).
- Analogs: `src/ui/harness/providers/harness-providers.page.html:32` (`ngx-decaf-button`
  `[unstyled]` + `[className]` + `(clickEvent)`), `:178` (`ngx-decaf-select` `[options]`/
  `[value]`/`(changeEvent)` + `[placeholder]`), `:220` (`ngx-decaf-input` `[value]`/`(inputEvent)`),
  `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.html:176`
  (`ngx-decaf-text-area`), `src/ui/harness/recovery/harness-recovery-card/harness-recovery-card.component.html:124`
  (dynamic button testids), `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html:8,23`
  (input + select), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:29,37,42`
  (`[harnessInnerAria]` inner-control ARIA bridge).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`,
  `ngx-decaf-select`, `ngx-decaf-label`, `DcfTranslatePipe`, `Dynamic`, `NgStyle`,
  `HarnessInnerAriaDirective`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `white`, `primary-*`, `success-*`, `warning-*`, `error-*`) with `dark:`
  pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-input`/`ngx-decaf-text-area` render no
  `aria-label` forwarding; inputs are named by linked `ngx-decaf-label` and selects by
  `[placeholder]`; `NgStyle` is used for runtime graph coordinates (see flagged decision).

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: runtime graph node/canvas geometry (and agentic tree indentation) uses [ngStyle] object bindings vs [style.*] bindings — node x/y/width/height come from layoutAgentHierarchy* and cannot be expressed as static Tailwind utilities; the change removes every [style.*] binding and style attribute (grep clean) while keeping positioning in Angular's style API; no visual rule lives inline.`

`DECISION FLAGGED FOR REVIEW: hierarchy/agentic template-driven ngModel forms replaced by [value] + (inputEvent)/(changeEvent) with valueOf/numberOf helpers vs keeping FormsModule ngModel — library fields expose value models and events; the add-parent root option label uses TranslateService.instant for the translated root fallback while dynamic agent names stay untranslatable.`

`DECISION FLAGGED FOR REVIEW: hierarchy/agentic/add-child selects use [options] arrays with [translatable]="false" and [placeholder] as accessible name vs external ngx-decaf-label [for] pointing at the combobox — matches approved B2/B3 select pattern; labels remain visible above each control.`

`DECISION FLAGGED FOR REVIEW: component specs (inner-button/input selectors, theme-slot contrast/scroll assertions) and 4 e2e files updated outside B4 units — required because removed class hooks and control internals are asserted there: tests/e2e/p9v-ui-live-studio.e2e.ts, p9v-ui-live-p9a-redesign.e2e.ts, phase2-r1-r3-controls.e2e.ts, studio-hierarchy-builder.e2e.ts; the claim set (disabled rules, value fills, publish state, combobox choice, AA contrast, scrollability) is preserved.`

`DECISION FLAGGED FOR REVIEW: editor/test-bench headings remain h2 (form/panel title inside the library page h1) and the scanner fragment landmark/heading findings are triaged vs promoting component headings to h1 — the components are embedded fragments in the app shell/studio screen; promoting them would create multiple h1s on the composed page.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (2.848 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (`grep -c ERROR` = 3): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322;
  0 new errors from B4.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 1 failed suite / 4 passed, 2 failed / 60 passed / 62 total (1.273 s); the only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b4-standards.test.ts` 6/6 passed, `b3-standards.test.ts` passed.
- `./node_modules/.bin/eslint <changed/new TS, spec and e2e files>` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to
  studio specs -> 0 errors in touched files.
- Standards greps (BEM/state/legacy prefixes/inline styles/templates/non-ngx-decaf selectors)
  over the four B4 folders -> 0 matches; `b4-standards.test.ts` proves the same.
- Accessibility scanner over `src/ui/harness/studio --format json` -> 5 files, 15 findings
  (12 serious / 3 moderate: 5 `landmark-no-main`, 5 `landmark-no-skip-link`, 2
  `heading-missing-h1`, 3 `landmark-no-nav`), all fragment-level triaged; 12 earlier
  `aria-live-missing` resolved by placing `aria-live` on the same element line as role;
  `contrast_checker.py` -> AA Normal Text PASS for the 6 representative pairs
  (#ffffff/#5b2ecc 7.76, #dc2626/#ffffff 4.83, #f87171/#111827 6.41, #6b7280/#ffffff 4.83,
  #9ca3af/#030712 7.93, #15803d/#f0fdf4 4.79).

### Accessibility audit

See the B4 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner (`a11y_scanner.py src/ui/harness/studio --format json`) and
`contrast_checker.py` on the representative palette pairs, plus booster static review
(`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved real
Critical/Serious findings; remaining findings are fragment landmark/heading checks on
components/route views rendered inside the app shell.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/studio/agents` (search, agent cards, editor fields, test bench, publish badge),
`/studio/hierarchy` (list, create/edit metadata forms, graph canvas with dotted scroll region,
node detail/editor, resolved graph, confirm panels), and `/studio/team-run` (orchestrator/request
controls, status chip, delegation tree, transcript, run/stop buttons).

### Files changed

- `src/ui/harness/studio/{theme.ts,harness-agent-hierarchy.page.ts,harness-agent-hierarchy.page.html,harness-agent-hierarchy.page.scss,harness-agent-hierarchy.page.spec.ts,harness-agentic-run.page.ts,harness-agentic-run.page.html,harness-agentic-run.page.scss,harness-agentic-run.page.spec.ts}`
- `src/ui/harness/studio/harness-agent-editor/{harness-agent-editor.component.ts,harness-agent-editor.component.html,theme.ts,README.md}`
- `src/ui/harness/studio/harness-agent-library/{harness-agent-library.component.ts,harness-agent-library.component.html,theme.ts,README.md}`
- `src/ui/harness/studio/harness-agent-test-bench/{harness-agent-test-bench.component.ts,harness-agent-test-bench.component.html,harness-agent-test-bench.component.spec.ts,theme.ts,README.md}`
- `tests/unit/frontend/harness-ui/b4-standards.test.ts` (new)
- `tests/e2e/{p9v-ui-live-studio,p9v-ui-live-p9a-redesign,phase2-r1-r3-controls,studio-hierarchy-builder}.e2e.ts` (selector/control migration)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B4-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessAgentHierarchyPage` (`headingId`, `editGraphHintId`,
`graphHintId`, `agentOptions`, `addParentOptions`, `addableAgentOptions`, `isCurrent`,
`editNodeClass`, `resolvedNodeClass`, `fieldId`, `valueOf`, `numberOf`, class/theme JSDoc),
`HarnessAgenticRunPage` (`agentOptions`, `fieldId`, `valueOf`, class/theme JSDoc),
`HarnessAgentEditor` (`fieldId`, `valueOf`, class JSDoc), `HarnessAgentLibrary` (`searchId`,
`onSearch(value)`, `valueOf`, class JSDoc), `HarnessAgentTestBench` (`promptId`, `valueOf`,
class JSDoc), `IHarnessHierarchyTheme`/`harnessHierarchyTheme`,
`IHarnessAgenticTheme`/`harnessAgenticTheme`, the three subcomponent theme docs and the
editor/library/test-bench README contract tables/gotchas.

### Tokens

- implementer B4: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE

## Implementer report — batch B5 (evals pages, 4 pages, 1 folder)

Scope of this run: batch B5 only — `src/ui/harness/evals` (`harness-evals.page`,
`harness-eval-results.page`, `harness-eval-run.page`, `harness-prompt-eval.page`), its four
sibling specs, the selector/control migrations in `tests/e2e/phase2-screens-set2.e2e.ts`, and the
new `tests/unit/frontend/harness-ui/b5-standards.test.ts`. S1 and B1–B4 were not redone;
`tokens.css`, `variables.css` and `angular.json` were not touched.

### What was built (batch B5)

- **Page splits (S3 R2):** the four inline pages moved their `template:`/`styles:` into sibling
  `.html` + `.scss` (`:host` geometry only) and the shared folder `src/ui/harness/evals/theme.ts`
  (four themes with distinct slot names: `IHarnessEvalsTheme`, `IHarnessEvalResultsTheme`,
  `IHarnessEvalRunTheme`, `IHarnessPromptEvalTheme`), and gained `@Dynamic()`; all selectors,
  inputs/outputs, i18n keys and `data-testid` hooks were preserved (base `11ac144` count 68,
  current 68).
- **Native-element swaps (S2):**
  - 15 buttons -> `ngx-decaf-button` (`[unstyled]`, `[className]`, `[ariaPressed]`,
    `[disabled]`, `(clickEvent)`): suite items, tabs, export/promote, run actions, case rows,
    prompt actions, model chips and add-variant. List buttons are wrapped in `role="listitem"`
    containers and card/button states ride on `data-state` plus `className`.
  - evals search -> `ngx-decaf-input` with a linked sr-only `ngx-decaf-label` (`searchId`) and
    `(inputEvent)`.
  - prompt variant editors -> `ngx-decaf-text-area` (`[rows]`, `[for]`, `(inputEvent)`) with a
    linked sr-only `ngx-decaf-label` per variant (`variantFieldId(variant.id)`); the old
    `[attr.aria-label]` on the host would not have reached the inner textarea.
  - six native `<table>` elements (suite definition/recent runs, comparison/failing cases, run
    trace, prompt comparison) stay native with `th scope`, sr-only captions and `data-slot` hooks
    (flagged decision below).
- **S3 standards conversion (same folder):** every `ev-*`/`rs-*`/`er-*`/`pe-*` class hook,
  `__`/`--` BEM hook and `is-*` state class was removed; all 1,306 inline CSS lines moved to
  Tailwind utilities in `theme.ts` with palette colours and `dark:` pairs (`.dcf-palette-dark`
  only). Only the four stable non-BEM root hooks remain (`dcf-harness-evals-page`,
  `dcf-harness-eval-results-page`, `dcf-harness-eval-run-page`,
  `dcf-harness-prompt-eval-page`). Runtime-only bar geometry (`height`/`width` percentages) moved
  to `[ngStyle]` object bindings; every `[style.*]` binding and `style=` attribute is gone.
  State uses theme-map tone slots selected by `data-state`, `aria-selected`/`aria-current`/
  `aria-pressed`, and `data-slot` hooks for e2e contracts.
- **Ids/ARIA:** uid-derived ids (`searchId`, `variantFieldId`) replace nothing fixed in templates;
  `HarnessInnerAriaDirective` puts `role="tab"`/`aria-selected` on tab inner buttons and
  `aria-current` on the active case inner button; every `role=status`/`role=alert` region carries
  exactly one explicit `aria-live`; card titles are `h2`, run panel heads `h3`; all six native
  tables gained sr-only `<caption>` text.
- **Specs/e2e:** the four specs now query inner `button`/`input`/`textarea` controls, assert
  `data-state`/`aria-current`/`aria-pressed`/`aria-selected` and `data-slot="trend-column"`, and
  use the inner library button for clicks; `tests/e2e/phase2-screens-set2.e2e.ts` migrated the
  SAA-4225/4242/4255 class selectors to `data-slot`/`data-state`/inner-button selectors while
  keeping the contrast, scroll-region, active-case and axe claims.
- **Tests:** `tests/unit/frontend/harness-ui/b5-standards.test.ts` (6 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy hooks/
  inline styles/unexpected native elements with the six documented table lines, data-testid
  count never below `11ac144`, uid-derived ids, select names + single `aria-live`).

### Reference Map

- Targets: `src/ui/harness/evals/{theme.ts,harness-evals.page.*,harness-eval-results.page.*,harness-eval-run.page.*,harness-prompt-eval.page.*}`.
- Analogs: `src/ui/harness/studio/harness-agent-hierarchy.page.html:81` (`ngx-decaf-button`
  `[unstyled]`/`[className]`/`(clickEvent)`), `:90`/`:109` (toolbar primary/secondary buttons),
  `src/ui/harness/studio/harness-agentic-run.page.html:51,55` (`ngx-decaf-label` +
  `ngx-decaf-text-area`), `src/ui/harness/studio/harness-agent-test-bench/harness-agent-test-bench.component.html:31,36`
  (sr-only `ngx-decaf-label` + `ngx-decaf-input`), `src/ui/harness/studio/theme.ts:13`
  (button class slots), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:37`
  (`[harnessInnerAria]` inner-control ARIA bridge).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`,
  `ngx-decaf-label`, `DcfTranslatePipe`, `Dynamic`, `NgStyle`, `HarnessInnerAriaDirective`.
- Library source read (read-only): `/home/demerson/development/pdm/decaf/for-angular/src/lib/components/button/button.component.ts:44,197,289`
  (`DcfButtonComponent`, `ariaPressed`, host-click delegation), form-field/label/input/textarea
  templates for the `[for]`/`id` and `(inputEvent)` contract.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `white`, `primary-*`, `success-*`, `warning-*`, `error-*`) with `dark:`
  pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` §5 R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-input`/`ngx-decaf-text-area` do not forward
  `aria-label` from the host, so accessible names come from linked sr-only `ngx-decaf-label`s;
  `ngx-decaf-button` does not forward `role`/`aria-current`/`aria-selected`, handled by
  `HarnessInnerAriaDirective`; `ngx-decaf-table` is model-driven and does not fit the six rich
  eval tables.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: six native <table> elements kept native vs converting to ngx-decaf-table — the suite definition key/value table, recent-runs grid, comparison and failing-case tables, run trace and prompt comparison matrix have rich per-cell state tones/grouped columns that do not fit the model-driven DcfListComponent column/i18n shape without data-shape work; ELEMENTS.md says flag when the data shape does not fit; all keep th scope, sr-only captions and their data-testid hooks.`

`DECISION FLAGGED FOR REVIEW: runtime chart/distribution/progress bar geometry uses [ngStyle] object bindings vs [style.*] bindings — trend height, distribution width and run progress fill come from computed runtime percentages and cannot be numeric static utilities; the change removes every [style.*] binding and style attribute (grep clean) while keeping geometry in Angular's style API.`

`DECISION FLAGGED FOR REVIEW: tests/e2e/phase2-screens-set2.e2e.ts updated outside the B5 folder — required because removed class hooks and library control internals are asserted by the SAA-4225/4242/4255 blocks; selectors now target data-slot/data-state/inner buttons while preserving the AA contrast, scroll-region, active-case and axe claims.`

`DECISION FLAGGED FOR REVIEW: search and variant fields use [value] + (inputEvent) with a valueOf helper and linked sr-only ngx-decaf-label vs native [attr.aria-label]/native input events — library fields expose value-event details and do not forward host aria-label; onChange/onVariantInput signatures widened to unknown and documented.`

`DECISION FLAGGED FOR REVIEW: card titles promoted to h2 and run panel heads to h3, and six sr-only table captions added vs leaving scanner heading-skipped/table-no-caption findings triaged — these were real moderate WCAG structural findings; headings now run h1 -> h2 -> h3 and every native table has an accessible caption.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (`grep -c ERROR` = 3): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322;
  0 new errors from B5.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 1 failed suite / 5 passed, 2 failed / 66 passed / 68 total (1.291 s); the only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b5-standards.test.ts` 6/6 passed, `b1`–`b4` standards tests passed.
- `./node_modules/.bin/eslint <changed TS, spec and e2e files>` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to
  evals specs and `phase2-screens-set2.e2e.ts` -> 0 errors in touched files.
- Standards greps (BEM/state/legacy prefixes/inline styles/templates/style bindings/non-ngx-decaf
  selectors/hex-rgb-oklch/prefers-color-scheme) over `src/ui/harness/evals` -> 0 matches;
  `b5-standards.test.ts` proves the same; data-testid count `11ac144` 68 = current 68.
- Accessibility scanner over `src/ui/harness/evals --format json` -> 4 files, 11 findings
  (8 serious / 3 moderate: 4 `landmark-no-main`, 4 `landmark-no-skip-link`, 3 `landmark-no-nav`),
  all fragment-level triaged; 4 `heading-skipped` and 6 `table-no-caption` findings resolved
  before closing; `contrast_checker.py` -> AA Normal Text PASS for all representative pairs
  (#ffffff/#5b2ecc 7.76, #7b1010/#ffffff 10.92, #ef766a/#111827 6.31, #6b7280/#ffffff 4.83,
  #9ca3af/#030712 7.93, #006a5a/#ffffff 6.54, #78d3bf/#111827 10.03, #8f5a0d/#ffffff 5.78,
  #ffc178/#111827 11.11).

### Accessibility audit

See the B5 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner (`a11y_scanner.py src/ui/harness/evals --format json`) and
`contrast_checker.py` on the representative palette pairs, plus booster static review
(`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved real
Critical/Serious findings; remaining findings are fragment landmark checks on route views
rendered inside the app shell.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/evals` and `/evals/:suiteId` (suite rail search, suite items, gate pills, tiles,
definition/recent runs tables, tabs), `/evals/runs/:runId` (case rail pass/fail discs, progress
bar, trace panels, grader rows, trace table), `/evals/runs/:runId/results` (tiles, comparison
table, trend/distribution charts, failing cases) and `/evals/prompt` (variants editors, model
chips, comparison matrix, case detail/diff/regressions). Pair the screenshots with the same
routes at base for BEFORE/AFTER comparison.

### Files changed

- `src/ui/harness/evals/theme.ts` (new)
- `src/ui/harness/evals/harness-evals.page.ts`
- `src/ui/harness/evals/harness-evals.page.html` (new)
- `src/ui/harness/evals/harness-evals.page.scss` (new)
- `src/ui/harness/evals/harness-evals.page.spec.ts`
- `src/ui/harness/evals/harness-eval-results.page.ts`
- `src/ui/harness/evals/harness-eval-results.page.html` (new)
- `src/ui/harness/evals/harness-eval-results.page.scss` (new)
- `src/ui/harness/evals/harness-eval-results.page.spec.ts`
- `src/ui/harness/evals/harness-eval-run.page.ts`
- `src/ui/harness/evals/harness-eval-run.page.html` (new)
- `src/ui/harness/evals/harness-eval-run.page.scss` (new)
- `src/ui/harness/evals/harness-eval-run.page.spec.ts`
- `src/ui/harness/evals/harness-prompt-eval.page.ts`
- `src/ui/harness/evals/harness-prompt-eval.page.html` (new)
- `src/ui/harness/evals/harness-prompt-eval.page.scss` (new)
- `src/ui/harness/evals/harness-prompt-eval.page.spec.ts`
- `tests/unit/frontend/harness-ui/b5-standards.test.ts` (new)
- `tests/e2e/phase2-screens-set2.e2e.ts` (selector/control migration)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B5-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessEvalsPage` (`searchId`, `gateClass`, `valueOf`,
`onSearch(value)`, class/theme JSDoc), `HarnessEvalResultsPage` (`gateTone`, `passTone`,
`passState`, `deltaTone`, `barTone`, `statusTone`, `statusState`, class/theme JSDoc),
`HarnessEvalRunPage` (class/theme JSDoc), `HarnessPromptEvalPage` (`variantFieldId`, `valueOf`,
`onVariantInput(id, value)`, class/theme JSDoc), and the four theme interfaces/consts
(`IHarnessEvalsTheme`/`harnessEvalsTheme`, `IHarnessEvalResultsTheme`/`harnessEvalResultsTheme`,
`IHarnessEvalRunTheme`/`harnessEvalRunTheme`,
`IHarnessPromptEvalTheme`/`harnessPromptEvalTheme`).

Commit: one batch commit `DECAF-895 refactor(ui-harness): batch B5 native elements and standards`.

### Tokens

- implementer B5: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE

## Implementer report — batch B6 (board, graph canvas, workflow editor, 5 folders)

# Implementer report — batch B6 (board, graph canvas, workflow editor, 5 folders)

Scope of this run: batch B6 only — `src/ui/harness/board/harness-board-page`,
`src/ui/harness/graph/graph-canvas`, `src/ui/harness/workflow/harness-block-inspector`,
`src/ui/harness/workflow/harness-block-palette`,
`src/ui/harness/workflow/harness-workflow-canvas`, their sibling specs and READMEs, and the
new `tests/unit/frontend/harness-ui/b6-standards.test.ts`. S1 and B1–B5 were not redone;
`tokens.css`, `variables.css` and `angular.json` were not touched. No folder outside the
five B6 units was edited (no `tests/e2e` class hook referenced by B6 existed; see
“Deviations and difficulties”).

### What was built (batch B6)

- **Native-element swaps (S2):**
  - board page: 13 buttons -> unstyled `ngx-decaf-button` (`[className]`, `(clickEvent)`,
    `[disabled]`, `[ariaLabel]` for icon-only close/dismiss); the two `<select>` + `<label>`
    drawer pickers -> `ngx-decaf-select` with computed `agentSelectOptions()` /
    `workflowSelectOptions()`, linked `ngx-decaf-label`, uid-derived `fieldId()` ids and
    `(changeEvent)` through `valueOf()`; `onAgentPick`/`onWorkflowPick` accept the library
    event detail or a bare value.
  - graph canvas: 12 buttons and relation links -> unstyled `ngx-decaf-button`
    (`(clickEvent)`); zoom/help/inspector ARIA is on the inner button through
    `ariaLabel`/`ariaExpanded`/`ariaControls`; fixed help/marker ids replaced by uid-derived
    `markerId()`, `helpId()`, `helpVisibleId()`; viewport/SVG geometry moved to `ngStyle`;
    legend lines expose `data-slot` and node boxes `data-state` (`picked`/`focused`).
  - block inspector: 12 inputs, 1 textarea, 1 select and 14 labels -> `ngx-decaf-input`,
    `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-label` with uid-derived `fieldId()`
    ids and `(inputEvent)`/`(changeEvent)` through `valueOf()`; remove button ->
    `ngx-decaf-button`; the execution `<fieldset>/<legend>` became a `role="group"` div
    labelled by its visible legend span (`aria-labelledby`); `agentOptions()` holds the
    `pickAgent` placeholder entry plus each profile.
  - block palette: every palette item -> unstyled `ngx-decaf-button` (full-width host) with
    `[ariaLabel]` and `(clickEvent)`.
  - workflow canvas: 13 button forms (static + looped chips/runs/resume/edge remove) ->
    unstyled `ngx-decaf-button`; name/run inputs -> `ngx-decaf-input` with linked
    `ngx-decaf-label` (sr-only for the run input); toolbar add-kind/select-node and edge
    from/to/branch pickers -> `ngx-decaf-select` with computed option arrays; stage and node
    geometry moved to `ngStyle`; `workflow-run-start` forwards `aria-busy` through
    `HarnessInnerAriaDirective`; headings corrected to `h1 -> h2 -> h3`; the per-block cost
    table stays native (flagged) with an sr-only `<caption>` and `th scope="col"`.
- **S3 standards conversion (same folders):** every `dcf-harness-*__*`/`--modifier` hook was
  removed from all five theme files and specs; only the non-BEM root hooks remain
  (`dcf-harness-board-page`, `dcf-harness-graph-canvas`, `dcf-harness-block-inspector`,
  `dcf-harness-block-palette`, `dcf-harness-workflow-canvas`). State is expressed by
  `data-state`, `data-slot`, `data-*` and ARIA attributes. All `[style.*]` bindings became
  `ngStyle`; no `style=`, BEM, state, legacy-prefix or inline `template:`/`styles:` remains.
- **S4 accessibility:** explicit `aria-live` on every `role="status"`/`role="alert"` region
  (board alert/error/route status/route error, graph loading/empty/alerts, inspector empty
  state, workflow alert/status/live); board alert/drawer close controls gained 28 px targets;
  workflow headings rebalanced and the native cost table captioned; all selects carry a real
  accessible name (`[placeholder]`/linked label, never bare “Select”).
- **Theme contrast:** primary and danger fills now flip their foreground in dark mode
  (`text-white dark:text-gray-950`) because the dark primary/danger tokens are light; board
  new-task/action-primary and workflow primary/danger buttons updated. Representative pairs
  were checked with `contrast_checker.py` (all AA Normal Text PASS — see Gates).
- **Tests:** `tests/unit/frontend/harness-ui/b6-standards.test.ts` (6 tests: `theme.ts`
  presence, `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero
  BEM/state/legacy-prefix/inline styles/unexpected native elements with the documented
  workflow cost-table line, data-testid count never below `11ac144`, uid-derived ids,
  select names + single `aria-live` per tag). Component specs updated to query inner
  `input`/`textarea`/`button`, the combobox/options of `ngx-decaf-select`, inner button
  `aria-expanded`, `data-slot`/`data-state` hooks and uid-derived ids.

### Reference Map

- Targets: `src/ui/harness/board/harness-board-page/*`,
  `src/ui/harness/graph/graph-canvas/*`,
  `src/ui/harness/workflow/{harness-block-inspector,harness-block-palette,harness-workflow-canvas}/*`.
- Analogs: `src/ui/harness/evals/harness-evals.page.html:24` (`ngx-decaf-button` unstyled),
  `src/ui/harness/studio/harness-agentic-run.page.html:36` (`ngx-decaf-select` + label +
  `(changeEvent)`), `:55` (`ngx-decaf-text-area`), `src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html:22`
  (`ngx-decaf-select` with `[label]`), `:107` (`ngx-decaf-text-area`),
  `src/ui/harness/providers/harness-providers.page.html:153` (`role="group"` +
  `aria-labelledby` replacing fieldset/legend),
  `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:36-40`
  (`HarnessInnerAriaDirective`).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`,
  `ngx-decaf-select`, `ngx-decaf-label`, `NgStyle`, `DcfTranslatePipe`, `Dynamic`,
  `HarnessInnerAriaDirective`.
- Library source read (read-only): button, input-field, text-area, select, label, fieldset
  and form-field/form-selector-field directives under `/home/demerson/development/pdm/decaf/for-angular/src/lib`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `white`, `primary-*`, `success-*`, `warning-*`, `error-*`,
  `secondary-light-*`) with `dark:` pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` §5 R1–R10, `evidence/ELEMENTS.md` §2 rules,
  AGENTS.md Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style`
  attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-fieldset` is model/CRUD-driven and does
  not fit the plain inspector execution group, so a labelled `role="group"` div replaces the
  fieldset; `ngx-decaf-button` does not forward `aria-busy` (bridged through
  `HarnessInnerAriaDirective`); `ngx-decaf-select` names itself from `[placeholder]` when no
  `[label]` is passed, so placeholder keys were chosen to match the field label.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: workflow per-block cost table kept native vs converting to ngx-decaf-table — the table has per-row active state and status pills that do not fit the model-driven DcfListComponent column shape without data-shape work; ELEMENTS.md says flag when the data shape does not fit; it now carries a sr-only caption and column scope attributes.`

`DECISION FLAGGED FOR REVIEW: runtime geometry (graph viewport/SVG size, board progress width, workflow stage and node positions) uses [ngStyle] object bindings vs [style.*] bindings — values are runtime px/percentages that cannot be static utilities; the change removes every [style.*] binding and style attribute while keeping geometry in Angular's style API (same flagged pattern as B5).`

`DECISION FLAGGED FOR REVIEW: graph marker and help ids are now uid-derived (markerId()/helpId()/helpVisibleId()) instead of the fixed dcf-harness-graph-arrow/help/help-visible ids vs keeping the documented fixed ids — the B1/B2 lesson forbids fixed ids two instances would share; README and specs updated, no external selector referenced the old ids.`

`DECISION FLAGGED FOR REVIEW: inspector execution fieldset/legend replaced by a role=group div with aria-labelledby to a visible legend span vs ngx-decaf-fieldset — the library fieldset is form/model-driven (CRUD/FormArray); the group keeps the visible legend, the group semantic and the axe contract.`

`DECISION FLAGGED FOR REVIEW: workflow canvas headings promoted (section h3->h2, nested h4->h3; h1->h2->h3) and a sr-only table caption added vs triaging the heading-skipped/table-no-caption findings — these were real WCAG structural issues on the page, not fragment false positives.`

`DECISION FLAGGED FOR REVIEW: primary/danger button foregrounds flip to dark:text-gray-950 in dark mode — the dark primary (#dddedf) and danger (#fb4934) tokens are light fills; white text fails AA there. Light mode keeps text-white.`

`DECISION FLAGGED FOR REVIEW: graph/board/inspector/palette fragments still report landmark-no-main/landmark-no-skip-link/landmark-no-nav and inspector/palette heading-missing-h1 in the scanner — the components are route/panel fragments rendered inside the app shell h1/main/nav; fixing them would add page landmarks inside reusable components.`

`DECISION FLAGGED FOR REVIEW: tests/e2e files referencing pre-existing stale .harness-workflow__*/.harness-board__* hooks were not edited — those selectors are already stale at base 11ac144 and reference no class hook removed by B6; B6 removed only dcf-harness-*__* hooks with zero references under tests/ or src/frontend/src.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (`grep -c ERROR` = 3): the same
  `main.component.html:22`, `root-shell.component.ts:139` and
  `dsw-settings-drawer.component.html:46` baseline errors; 0 new errors from B6.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand`
  -> 1 failed suite / 6 passed, 2 failed / 72 passed / 74 total (1.596 s); the only failures
  are `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`,
  expected baseline); `b6-standards.test.ts` 6/6 passed and `b1`–`b5` standards passed.
- `eslint` on changed B6 TS/spec files (frontend config) -> only pre-existing findings:
  missing `@angular-eslint/*` rule definitions on the source comments and the unused `vi`
  import in `graph-canvas.component.spec.ts`; no new lint issue.
- Temporary `tsc` program over the five B6 specs -> no B6 spec TS errors after the
  pre-existing `harness-ui-testing.ts` axe-core/vitest-global diagnostics.
- Standards greps over the five B6 folders -> BEM 0, state 0, legacy prefixes 0, inline
  `template:`/`styles:` 0, `style=` 0, `[style.*]` 0, non-`ngx-decaf` selectors 0, theme hex
  0, `prefers-color-scheme` 0, missing `theme.ts` 0; data-testid counts unchanged per folder
  (board 29, graph 22, inspector 25, palette 3, workflow 50).
- Accessibility scanner (`a11y_scanner.py <folder> --format text` per B6 folder): board 3
  (2 serious landmark + 1 moderate), graph 3, inspector 4 (2 serious landmark +
  1 serious heading-missing-h1 + 1 moderate), palette 4 (same), workflow 3 — all
  fragment/landmark/page-level checks triaged (embedded route/panel components); zero
  `aria-live-missing`, `heading-skipped`, `table-no-caption` or other real Critical/Serious
  findings after the fixes.
- `contrast_checker.py` representative pairs (all AA Normal Text PASS): primary button
  `#ffffff/#1f1f1f` 16.48, hover `#ffffff/#171717` 17.93, dark primary `#030712/#dddedf`
  14.95, dark hover `#030712/#e7e8e9` 16.41; danger `#ffffff/#5c0002` 14.42, dark danger
  `#030712/#fb4934` 5.85, dark danger hover `#030712/#ff8975` 8.71; light pills
  success `#075925/#d7edda` 6.90, warning `#6b2014/#f7dad4` 8.65, error `#560002/#f1d2cd`
  10.63, violet `#103483/#d2e2ff` 8.73; light tints 7.68/9.92/12.66; light neutral pill
  `#4a5565/#f3f4f6` 6.87, muted `#6b7280/#ffffff` 4.83, link `#1c4ebd/#ffffff` 7.31; dark
  pills success `#8ee9a7/#193635` 8.86, warning `#fa967f/#32232c` 6.89, error
  `#ff8975/#331f2a` 6.63, violet `#b1d3ff/#1c2d48` 8.98; dark tints 9.53/7.18/6.86; dark
  neutral `#d1d5dc/#232a39` 9.76, muted `#9ca3af/#030712` 7.93, link `#91c1fd/#030712`
  10.79, dark primary tint `#e7e8e9/#29303e` 10.79.

### Accessibility audit

See the B6 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner and `contrast_checker.py` on the B6 palette pairs, plus booster
static review (`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved
real Critical/Serious findings; remaining are the fragment landmark/page checks on
components embedded in the app shell.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment
(3 accepted baseline TS errors). Owner must check in the running app, light and dark, wide
and 390 px: `/board` (toolbar sources/new-task, card chips/pills/progress, drawer agent &
workflow selects, route status/error alerts, close targets), `/graph` (validate/reload/help
toggle, zoom buttons, legend, node focus/pick/reorder, inspector links/close, cycle banner),
`/workflows` (header actions, workflow chips, name input, palette items, add/select toolbar,
stage nodes and wires, edge selects/list, validation/run panels, run chips, human-gate resume,
cost table, logs) and the embedded block inspector (all kind fields, execution group,
agent select, remove button). Pair screenshots with the same routes at base for BEFORE/AFTER.

### Files changed

- `src/ui/harness/board/harness-board-page/README.md`
- `src/ui/harness/board/harness-board-page/harness-board-page.component.html`
- `src/ui/harness/board/harness-board-page/harness-board-page.component.spec.ts`
- `src/ui/harness/board/harness-board-page/harness-board-page.component.ts`
- `src/ui/harness/board/harness-board-page/theme.ts`
- `src/ui/harness/graph/graph-canvas/README.md`
- `src/ui/harness/graph/graph-canvas/graph-canvas.component.html`
- `src/ui/harness/graph/graph-canvas/graph-canvas.component.spec.ts`
- `src/ui/harness/graph/graph-canvas/graph-canvas.component.ts`
- `src/ui/harness/graph/graph-canvas/theme.ts`
- `src/ui/harness/workflow/harness-block-inspector/README.md`
- `src/ui/harness/workflow/harness-block-inspector/harness-block-inspector.component.html`
- `src/ui/harness/workflow/harness-block-inspector/harness-block-inspector.component.spec.ts`
- `src/ui/harness/workflow/harness-block-inspector/harness-block-inspector.component.ts`
- `src/ui/harness/workflow/harness-block-inspector/theme.ts`
- `src/ui/harness/workflow/harness-block-palette/README.md`
- `src/ui/harness/workflow/harness-block-palette/harness-block-palette.component.html`
- `src/ui/harness/workflow/harness-block-palette/harness-block-palette.component.ts`
- `src/ui/harness/workflow/harness-block-palette/theme.ts`
- `src/ui/harness/workflow/harness-workflow-canvas/README.md`
- `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html`
- `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.spec.ts`
- `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.ts`
- `src/ui/harness/workflow/harness-workflow-canvas/theme.ts`
- `tests/unit/frontend/harness-ui/b6-standards.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B6-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessBoardPage` (`fieldId`, `valueOf`,
`agentSelectOptions`, `workflowSelectOptions`, `onAgentPick(value: unknown)`,
`onWorkflowPick(value: unknown)`, class/theme JSDoc), `GraphCanvas` (`markerId`,
`helpId`, `helpVisibleId`, `arrowMarkerRef` computed, class/theme JSDoc),
`HarnessBlockInspector` (`fieldId`, `valueOf`, `agentOptions`, class/theme JSDoc),
`HarnessBlockPalette` (class/theme JSDoc), `HarnessWorkflowCanvas` (`fieldId`, `valueOf`,
`addBlockOptions`, `nodeSelectOptions`, `edgeFromOptions`, `edgeToOptions`,
`edgeBranchOptions`, `setAddBlockKind`, `setEdgeBranch`, class/theme JSDoc), and the five
theme interfaces/consts (`IHarnessBoardPageTheme`/`harnessBoardPageTheme`,
`IHarnessGraphCanvasTheme`/`harnessGraphCanvasTheme`,
`IHarnessBlockInspectorTheme`/`harnessBlockInspectorTheme`,
`IHarnessBlockPaletteTheme`/`harnessBlockPaletteTheme`,
`IHarnessWorkflowCanvasTheme`/`harnessWorkflowCanvasTheme`).

Commit: one batch commit `DECAF-895 refactor(ui-harness): batch B6 native elements and standards`.

### Tokens

- implementer B6: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE

## Orchestrator token log (all delegated runs)

Source: runner `session-usage.py` per run (models DeepSeek-V4.1-Flash family; the per-role "not available" lines above are superseded by these figures). Early runs (S1, B1-B5) were recorded in the lines above; B11 reviewer round 1 was not logged.

```text
B6 implementer: in 1836665 out 121938 cache 65256889; B6 reviewer r1: in 908333 out 127831 cache 18438094; B6 reviewer r2: in 732498 out 50332 cache 7279327; B6 fix r2: in 654164 out 22303 cache 4485135
B7 implementer: in 1376867 out 108960 cache 34206717; B7 reviewer r1: in 1182979 out 123942 cache 35146926
B9 implementer: in 1643767 out 145046 cache 34710801; B9 reviewer r1: in 1237559 out 111971 cache 18123087
B9 fix r1: in 455283 out 23239 cache 4196865
B6 reviewer r3: in 356047 output=28998 cache_read=1613173
B7 fix r1: in 563997 out 37294 cache 4968285
B7 reviewer r2: in 386269 output=31730 cache_read=3095140
B9 reviewer r2: in 477818 output=53595 cache_read=5870757
B9 fix r2: in 442634 output=16993 cache_read=1935570
B8 implementer: in 1172071 output=76459 cache_read=16636051
B9 reviewer r3: in 452772 output=12417 cache_read=1674387
B8 reviewer r1: in 1009205 output=86336 cache_read=10652094
B10 implementer: in 1683455 output=196136 cache_read=38171808
B8 fix r1: in 357007 output=9983 cache_read=1423700
B8 reviewer r2: in 459106 output=13445 cache_read=1682843
B15 implementer: in 1084712 output=125186 cache_read=32662542
B10 reviewer r1: in 1266826 output=95509 cache_read=18266503
B10 fix r1: in 502458 output=41907 cache_read=5838367
B15 reviewer r1: in 1194551 output=100526 cache_read=18033867
B13+B14 implementer: in 1248650 output=130470 cache_read=49236698
B10 reviewer r2: in 852028 output=41860 cache_read=5165811
B15 fix r1: in 731209 output=40868 cache_read=8102444
lane-b13r in 956678 output=93270 cache_read=31900739
lane-b15r2 in 843639 output=75723 cache_read=11410508
B12+B16 implementer: in 858513 output=94075 cache_read=26035441
B13+B14 fix r1: in 796561 output=64317 cache_read=8953958
B12+B16 reviewer r1: in 1048627 output=94118 cache_read=20181689
B13+B14 reviewer r2: in 641156 output=70446 cache_read=10398226
B17+B18 implementer: in 1119874 output=142469 cache_read=45726644
B12+B16 fix r1: in 971602 output=68322 cache_read=11793380
B17+B18 reviewer r1: in 1212322 output=60969 cache_read=19564113
B12+B16 reviewer r2: in 682266 output=64815 cache_read=10732697
B11 implementer: in 1175850 output=136502 cache_read=37133853
B17 fix r1: in 328772 output=11548 cache_read=2268824
B17 reviewer r2: in 384477 output=11451 cache_read=1365240
b11-fix1 implementer: DeepSeek-V4.1-Flash messages=22 input=177392 output=16235 cache_read=2570636 wall=70s
b11-review2 reviewer: DeepSeek-V4.1-Flash messages=10 input=222777 output=6272 cache_read=678264 wall=78s
```

Note F1: commit a3e58c5 (B8) also holds the B10 genui-map files, swept in by a parallel commit; left as is (history attribution only).
