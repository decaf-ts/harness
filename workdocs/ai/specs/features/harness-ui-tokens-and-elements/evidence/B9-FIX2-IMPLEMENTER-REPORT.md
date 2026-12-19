# B9 fix round 2 — implementer report

Task: `working/harness-ui-b9-fix2.md` (page id `01a28c58-7535-7a81-9f2a-1692f3b069bc`,
`truncated: false`, 1,090 chars), following `working/harness-ui-b9-fix1.md` ->
`working/harness-ui-b3-fix1.md` with the round 1 -> round 2 substitutions and the
parallel-lane rules (`working/harness-ui-parallel-rules.md`).
Reviewer report: `evidence/B9-REVIEWER-REPORT-round2.md` (blocking F5; F1-F4 FIXED).

- Workdir: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base head: `d9ef446` (`git log --oneline -1`; B9 round-1 commit `aebb932`)

## Resolved palette (light / dark)

Resolved from `src/ui/harness/styles/tokens.css` and `variables.css` (OKLCH -> sRGB, `color-mix`
in OKLCH, sRGB alpha compositing over the page `#fafafa` / `#181819`):

- gray-300 `#d1d5dc`, gray-400 `#99a1af`, gray-500 `#6a7282`, gray-600 `#4a5565`,
  gray-100 `#f3f4f6`, gray-50 `#f9fafb`, white `#ffffff`
- light primary-500 `#1f1f1f`, primary-700 `#0c0c0c`; dark primary-400 `#e7e8e9`,
  primary-300 `#eeeeef`
- light success-700 `#075925`; dark success-400 `#8ee9a7`
- inherited ink light `#121212`, dark `#f4f5f6`
- dark card (`white/[0.03]`) `#1f1f20`, dark flat card (`white/[0.06]`) `#262627`,
  nested flat-in-card `#2c2c2d`
- hero tint start (`from-primary-500/10` light, `dark:from-primary-400/10`):
  light over page `#e4e4e4`, card `#e9e9e9`, flat card `#e3e4e5`;
  dark over page `#2d2d2e`, card `#333334`, flat card `#39393a`, nested flat-in-card `#3f3f40`.

## Finding fixed

### F5 — dark hero subtitle AA on flat-card surface

`heroSubtitle` changed from `m-0 text-gray-600 dark:text-gray-400` to
`m-0 text-gray-600 dark:text-gray-300` (`theme.ts:485`). The module summary (`theme.ts:7-11`) now
states the resolved pairs: `text-gray-500 dark:text-gray-400` neutral surfaces,
`text-gray-600 dark:text-gray-400` muted tone/icon slots, `text-gray-600 dark:text-gray-300` accent-tinted
hero panel. `b9-standards.test.ts` regex updated to `dark:text-gray-300` plus a negative guard
against `heroSubtitle` keeping `dark:text-gray-400`.

Proof (`contrast_checker.py` AA Normal Text, required 4.5):

OLD dark hero subtitle gray-400 `#99a1af`:

```
/ hero page   #2d2d2e: ratio=5.29 pass=True
/ hero card   #333334: ratio=4.85 pass=True
/ hero flat   #39393a: ratio=4.43 pass=False
/ hero nested #3f3f40: ratio=4.04 pass=False
```

NEW dark hero subtitle gray-300 `#d1d5dc`:

```
/ hero page   #2d2d2e: ratio=9.34 pass=True
/ hero card   #333334: ratio=8.57 pass=True
/ hero flat   #39393a: ratio=7.84 pass=True
/ hero nested #3f3f40: ratio=7.14 pass=True
```

Light hero subtitle gray-600 `#4a5565`:

```
/ hero page   #e4e4e4: ratio=5.94 pass=True
/ hero card   #e9e9e9: ratio=6.23 pass=True
/ hero flat   #e3e4e5: ratio=5.94 pass=True
```

Every other hero slot in B9, both themes, every surface (page/card/flat, plus nested flat-in-card
in dark), `contrast_checker.py` AA Normal Text PASS:

```
L heroLabel primary-700 #0c0c0c: page 15.39, card 16.11, flat 15.37
D heroLabel primary-300 #eeeeef: page 11.87, card 10.89, flat 9.95, nested 9.07
L inherited ink #121212:         page 14.73, card 15.43, flat 14.71
D inherited ink #f4f5f6:         page 12.6,  card 11.56, flat 10.57, nested 9.64
L heroDelta success-700 #075925: page 6.7,   card 7.02,  flat 6.69
D heroDelta success-400 #8ee9a7: page 9.41,  card 8.63,  flat 7.89,  nested 7.19
```

Same-pair grep over the B9 theme file (`src/ui/gen-ui/components/genui-node/theme.ts` is the only
B9 theme file; folder `gen-ui/components/genui-node`): `text-gray-600 dark:text-gray-300` now only
`heroSubtitle` (`:485`) plus the existing `fallback` (`:417`) and `empty` (`:419`, both on
gray-100/white-[0.06] tinted boxes). Remaining `text-gray-600 dark:text-gray-400` slots:
`textTones.muted` (`:437`, inert per reviewer — `textClass()` pushes `textMuted` for
`tone === 'muted'`) and `iconTones.muted` (`:516`) on `iconTile` (`bg-gray-100`,
`dark:bg-white/[0.06]`): light `#4a5565` on `#f3f4f6` 6.87 PASS; dark `#99a1af` on `#262627`
5.81 PASS and nested `#2c2c2d` 5.36 PASS. Remaining `text-gray-500 dark:text-gray-400` slots stay
on neutral surfaces: light `#6a7282` on `#fafafa` 4.63 / `#ffffff` 4.84 / `#f9fafb` 4.63; dark
`#99a1af` on `#181819` 6.82 / `#1f1f20` 6.33 / `#262627` 5.81.

## Gates and proofs after fix

- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b9-standards" --runInBand --verbose` -> 10/10 passed.
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `./node_modules/.bin/eslint src/ui/gen-ui/components/genui-node/theme.ts tests/unit/frontend/harness-ui/b9-standards.test.ts` -> `ESLINT=0`.
- `git diff --check -- <changed files>` -> `CHECK=0`.
- `not visually verified` (accepted environment; no bundle emitted).

## Files changed

- `src/ui/gen-ui/components/genui-node/theme.ts`
- `tests/unit/frontend/harness-ui/b9-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B9-FIX2-IMPLEMENTER-REPORT.md`

Documented symbols updated: `genuiNodeTheme.heroSubtitle` value and module summary of `theme.ts`.

Flagged decisions: none.

## Tokens

- implementer B9 fix2: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
