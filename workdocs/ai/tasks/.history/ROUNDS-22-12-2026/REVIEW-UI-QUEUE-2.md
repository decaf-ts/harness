# Review — UI queue 2 (BUG-22-12-2026-28, -29, -30)

Reviewed at HEAD `35ee4937` (on top of the task commits); other tasks' uncommitted files set aside.
Scratch copies used for old-state and build runs under the scratchpad (`rev-uiq2-*`), removed at the end.
No server left running. No sensitive data in any diff.

BUG-22-12-2026-28: APPROVED
- `select-state-focus-css.test.ts`, `invalid-field-css.test.ts`, `field-rule-buttons-css.test.ts`,
  `toned-border-css.test.ts`: 4 suites / 14 passed at head.
- Failing-before confirmed in a scratch copy at `7b168466`: `select-state-focus-css` 1 failed
  (`Expected: false, Received: true`), 2 passed.
- Fix is one selector in `src/frontend/src/global.scss`; test adds 63 lines; nothing else touched.
- `before-measurements.json` vs `after-measurements.json`: focused error border equals rest error
  border, light `rgb(157, 0, 6)` and dark `rgb(251, 73, 52)`, at 1440 and 390 px.
- Note: focus was measured via `:focus-within` (same for mouse and keyboard); hover/disabled do not
  apply to this state.

BUG-22-12-2026-29: CHANGES REQUESTED
- Refusing finding (Major, lint gate): `plugins/gen-ui/scripts/build-assets.mjs:2` carries
  `/* global process */`, which root and plugin ESLint reject as `no-redeclare`.
  - Command: `./node_modules/.bin/eslint plugins/gen-ui/scripts/build-assets.mjs` (from repo root;
    same from `plugins/gen-ui`).
  - Output: `2:11  error  'process' is already defined as a built-in global variable  no-redeclare`
    (exit 1, 1 error).
  - Required: lint-clean under the root ESLint config (REVIEWER-PROMPT step 4); `npm run lint`
    (`eslint .`) fails on this file. REPORT claims `ESLint: No issues found`.
  - Fix: drop the directive and import/use Node's `process` as the config expects (or match a
    linted node script pattern), then re-run ESLint.
- Everything else verified: `engine-assets-build.test.ts` 2 passed at head and 2 failed at
  `0dc8f3f5` (scratch copy; missing script, `files` lacks `dist`). Scratch build
  (`npm run build` with root `tsconfig.json` and linked `node_modules`) copied `echarts.js`;
  byte-identical to `node_modules/echarts/dist/echarts.min.js`; `npm pack --dry-run` lists
  `dist/assets/echarts.js` (1.1MB); live probe returned `echarts.js 200 text/javascript;
  charset=utf-8`, other engines 404. Fix stays in `plugins/gen-ui`, no dependency, `files`
  includes `dist`, both build scripts chain the copy; no `src/server` or `src/core` change; no
  bundle committed to git (`plugins/*/dist` ignored). Asset route/loader untouched; traversal
  guard `GENUI_ASSET_FILE_RE` unchanged.
- Flagged decision (engine table with unverified paths for absent packages): sound — absent or
  wrong paths are skipped with a note and keep the 404/message.
- Quality gate scripts: pr analyzer 5 files, complexity 1, no risks; quality score 98/96 (A);
  generator verdict APPROVE 100/100 (supporting only; the lint failure above stands).

BUG-22-12-2026-30: APPROVED
- Named suites (`success-text-contrast`, `tokens-css`, `text-contrast-css`, `b15-standards`,
  `b16-standards`): 5 suites / 63 passed at head. Failing-before confirmed in a scratch copy at
  `9c778373`: 3 failed (missing token, old slots, composer light 3.30).
- Test computes contrast from `tokens.css` literals, not copied theme values. Tokens exist in both
  palettes (`#166534`/`#4ade80`, on-success `#041a0c`), listed in Table B, counts 553/436 pass.
- Independent contrast check: on-success `#041a0c` 5.50 on `#16a34a`, 10.41 on `#4ade80`.
- Sweep: all former success-base text slots now use `text-success`; only text token names changed,
  no bg/border success colour touched; composer pairs success fill with on-success ink.
- `after-measurements.json`: light message 6.83, approval 6.26, composer 5.50; dark 10.10 / 7.93 /
  10.41; narrow390 identical. Note: these slots define no hover/disabled colour variants, so
  rest-state measurement covers the states that exist.
- Flagged decisions (dedicated on-success ink token; full sweep of 24 slots) are sound: the
  palette-dependent pair failed the existing `text-contrast-css` guard, and the sweep shares one
  root cause.
- DOC FIXED: `src/ui/harness/styles/TOKEN-MAP.md:428-429` - corrected the dark line references of
  the two new token rows (1073/1074 -> 1075/1076).
- DOC FIXED: `workdocs/ai/design/DESIGN.md:242-243` - added `success-text` and `on-success` rows
  to the token table (AGENTS.md requires DESIGN.md updated with every token change).
- Doc fixes committed together as `590cf507`; `tokens-css.test.ts` 39 passed after the commit.
- Quality gate scripts: pr analyzer 24 files, complexity 4, no risks; quality score 96 (A);
  generator verdict APPROVE 100/100.

Tokens: not available

STATUS: DONE
