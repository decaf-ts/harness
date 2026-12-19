# B7 reviewer report — round 2

Reviewer task: `working/harness-ui-b7-reviewer-round2.md` (page id
`01a28c53-e401-7f70-92ea-035c6e127fa2`, read with `memory_read_page`, `truncated: false`, 1292
chars), which substitutes B6 -> B7 in `working/harness-ui-b6-reviewer-round2.md` (page id
`01a28c01-ecb5-70f3-b8aa-6ab3f566272d`, `truncated: false`, 941 chars) -> read
`working/harness-ui-b3-reviewer-round2.md` (page id `01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`,
`truncated: false`, 1577 chars), with the parallel-lane rules from
`working/harness-ui-parallel-rules.md` (page id `01a28c01-beab-7620-ac14-54e13bb337fb`,
`truncated: false`, 3813 chars).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `d9ef44614981587fe892e41967cc70ba70cd670f`
  (`DECAF-895 fix(ui-harness): batch B7 review round 1`), on top of `aebb932` (other lane's B9
  commit; `713dc86..d9ef446` therefore includes B9 work, which was NOT judged here).
- Scope judged: ONLY commit `d9ef446` and B7's folders/e2e files. `git show --stat d9ef446`:
  15 files changed, 313 insertions(+), 38 deletions(-) — the B7 folders, `agent-chat.component.spec.ts`,
  the two F4/F5 e2e files, `b7-standards.test.ts`, and `evidence/B7-FIX1-IMPLEMENTER-REPORT.md`.
- `git status --short` over the B7 folders and the three B7 test/e2e files: empty (nothing
  uncommitted). Other lanes' untracked evidence files were left untouched.
- Reviewer doc-only fixes: none required this round; no commit made by the reviewer.

## Frozen round-1 findings (F1-F11) — re-verified at head

### F1 — stale B7 class hooks in `agent-chat.component.spec.ts` — FIXED

```
$ grep -rnE '\.(chat-composer__|dcf-chat-composer__|chat-model-selector__|dcf-chat-slash-commands__|dcf-chat-visibility-selector__)' src/ui/agent/components/agent-chat/agent-chat.component.spec.ts
(no output; exit 1)
```

Every replacement selector exists in the B7 templates:

- composer: `data-testid="chat-composer-input"` on `ngx-decaf-text-area` (template line 16,
  library renders inner `<textarea>`), `data-role="start"` / `data-role="end"` (lines 32, 35),
  `data-action="stop"` (line 52) / `data-action="send"` (line 72) on `ngx-decaf-button` whose
  inner `<button>` receives the click and `disabled` state.
- slash list: `data-testid="chat-slash-commands"` on the listbox div (template line 9).
- model trigger: `ngx-decaf-chat-model-selector ngx-decaf-button[data-action="trigger"] button`
  scoped to the model selector host; template lines 39-48 put `data-action="trigger"` on
  `ngx-decaf-button`.
- visibility trigger: `ngx-decaf-chat-visibility-selector ngx-decaf-button[data-action="trigger"] button`
  (template lines 5-15); value hook `data-slot="value"` added to the value span (template line 19)
  and asserted with `ngx-decaf-chat-visibility-selector [data-slot="value"]`. Assertion content
  (`toContain('Shared')`) is preserved, not weakened.
- `b7-standards.test.ts` stale-hook check now also scans `src/ui/**/*.spec.ts`
  (`...walk("src/ui").filter((file) => file.endsWith(".spec.ts"))`, line 204).

```
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="b7-standards" --runInBand --verbose
PASS tests/unit/frontend/harness-ui/b7-standards.test.ts
  batch B7 standards and native elements
    ✓ keeps a theme.ts in every B7 component folder (2 ms)
    ✓ uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B7 component (5 ms)
    ✓ has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B7 files (15 ms)
    ✓ keeps every base 11ac144 data-testid hook (count never decreases per folder) (163 ms)
    ✓ derives every control id from the component uid instead of fixed ids (2 ms)
    ✓ labels every B7 control and keeps at most one aria-live attribute per element (6 ms)
    ✓ keeps every B7 e2e spec syntactically valid (558 ms)
    ✓ keeps tests and component specs free of the removed B7 class hooks (32 ms)
Test Suites: 1 passed, 1 total
Tests:       8 passed, 8 total
```

### F2 — malformed KB dismiss selector — FIXED

```
$ sed -n '705p' src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.spec.ts
      (button(fixture, '[data-testid="chat-knowledge-base-queue-dismiss"] button') as HTMLButtonElement).click();
```

The template puts `data-testid="chat-knowledge-base-queue-dismiss"` on the `ngx-decaf-button` host
(template line 125); the inner `<button>` carries the `(click)="handleClick($event)"` wiring that
emits `clickEvent` (verified in the library `ngx-decaf-button` template). The `button()` spec helper
returns `element(fixture).querySelector(selector)`, so this now returns the inner native button and
clicks it, dismissing the row as the following `expect(queueRows(fixture)).toHaveLength(0)`
requires.

### F3 — slash spec read `data-command` from the `ngx-decaf-button` host — FIXED

```
$ sed -n '131p' src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.spec.ts
    expect(echo?.querySelector('button')?.getAttribute('data-command')).toBe('dummy.echo');
```

`echo` is the host selected by `[data-testid="chat-slash-command-dummy.echo"]`; template lines
28-34 pass `data-command` through `[harnessInnerAria]`, which the directive writes to the inner
`button, input, a` (directive lines 46-58). `querySelector('button')` now reads the attribute from
the element that actually carries it; the assertion still fails on `undefined` if missing.

### F4 — e2e catalogue asserts `data-command` on the slash option host — FIXED

```
$ grep -n "data-command" tests/e2e/chat-command-catalogue.e2e.ts
114:    await expect(enabledCommand.locator("button")).toHaveAttribute("data-command", "terminal.command");
121:    await expect(page.locator('[data-command="dummy.command"]')).toHaveCount(0);
```

`enabledCommand` locates the host `[data-testid="chat-slash-command-terminal.command"]`; the
chained `.locator("button")` targets the inner button that receives `data-command`. Line 121
targets the inner button selector directly, so the disabled-plugin count remains meaningful.

### F5 — e2e board-routing asserts `aria-selected` on the slash option host — FIXED

```
$ sed -n '648p' tests/e2e/board-routing-chat-commands.e2e.ts
    await expect(echoOption.locator("button")).toHaveAttribute("aria-selected", "true");
```

`aria-selected` is written by `HarnessInnerAriaDirective` to the inner button (template line 31);
`echoOption.locator("button")` lands on that control.

### F6 — visibility selected/hover option hint fails AA in dark mode — FIXED

`chatVisibilitySelectorTheme.hint` is now `text-gray-600 dark:text-gray-300`
(`chat-visibility-selector/theme.ts:27`). Recomputed with `contrast_checker.py`:

```
#d1d5dc on #364153 (dark gray-300 on gray-700 selected/hover option): ratio 7.0  AA Normal Text pass=true (required 4.5)
#d1d5dc on #1e2939 (dark gray-300 on gray-800 panel):               ratio 9.96 AA Normal Text pass=true
#4a5565 on #f3f4f6 (light gray-600 on gray-100 selected/hover):      ratio 6.87 AA Normal Text pass=true
#4a5565 on #ffffff (light gray-600 on white):                        ratio 7.56 AA Normal Text pass=true
```

`option` (`dark:hover:bg-gray-700`) and `optionSelected` (`dark:bg-gray-700 dark:hover:bg-gray-700`)
carry the same fixed hint, so both dark surfaces pass.

### F7 — slash-command active option description fails AA in dark mode — FIXED

`chatSlashCommandsTheme.description` is now `text-gray-600 dark:text-gray-300`
(`chat-slash-commands/theme.ts:26`):

```
#d1d5dc on #364153 (dark gray-300 on gray-700 active option):   ratio 7.0  AA Normal Text pass=true
#d1d5dc on #1e2939 (dark gray-300 on gray-800 inactive option): ratio 9.96 AA Normal Text pass=true
#4a5565 on #f3f4f6 (light gray-600 on gray-100 active):         ratio 6.87 AA Normal Text pass=true
#4a5565 on #ffffff (light gray-600 on white):                   ratio 7.56 AA Normal Text pass=true
```

### F8 — message-actions neutral menu item fails AA on light hover — FIXED

`chatMessageActionsTheme.root` is now `text-neutral-600 dark:text-neutral-400`
(`chat-message-actions/theme.ts:15`); `menuItem` keeps `text-inherit` and `menuItemDanger`
overrides the destructive color:

```
#525252 on #f3f4f6 (light neutral-600 on gray-100 hover):        ratio 7.1  AA Normal Text pass=true
#525252 on #ffffff (light neutral-600 on white menu):            ratio 7.81 AA Normal Text pass=true
#a1a1a1 on #1e2939 (dark neutral-400 on gray-800 hover):         ratio 5.68 AA Normal Text pass=true
#a1a1a1 on #101828 (dark neutral-400 on gray-900 menu):          ratio 6.87 AA Normal Text pass=true
```

### F9 — model-selector root row label fails AA on hover — FIXED

`chatModelSelectorTheme.rowLabel` is now `text-gray-700 dark:text-gray-300`
(`chat-model-selector/theme.ts:46`):

```
#364153 on #f3f4f6 (light gray-700 on gray-100 hover):          ratio 9.36 AA Normal Text pass=true
#d1d5dc on #364153 (dark gray-300 on gray-700 hover):           ratio 7.0  AA Normal Text pass=true
#364153 on #ffffff (light gray-700 on white):                   ratio 10.3 AA Normal Text pass=true
#d1d5dc on #1e2939 (dark gray-300 on gray-800):                 ratio 9.96 AA Normal Text pass=true
```

### F10 — model-selector placeholder fails AA on the light trigger — FIXED

`chatModelSelectorTheme.placeholder` is now `text-gray-600 dark:text-gray-400`
(`chat-model-selector/theme.ts:37`):

```
#4a5565 on #f3f4f6 (light gray-600 on gray-100 trigger):        ratio 6.87 AA Normal Text pass=true
#99a1af on #1e2939 (dark gray-400 on gray-800 trigger):         ratio 5.64 AA Normal Text pass=true
```

### F11 — skill-row status fails AA in light after `opacity-80` — FIXED

`chatSkillRowTheme.status` dropped `opacity-80`
(`chat-skill-row/theme.ts:66`: `'ml-auto inline-flex items-center gap-1 text-[0.72rem] capitalize'`),
so the status text inherits the root `text-neutral-600 dark:text-neutral-300`:

```
#525252 on #fafafa (light neutral-600 on neutral-50):           ratio 7.49 AA Normal Text pass=true
#d4d4d4 on #171717 (dark neutral-300 on neutral-900):           ratio 12.09 AA Normal Text pass=true
```

## Sibling grep over ALL seven B7 theme files

```
$ grep -rnE 'text-gray-500|dark:text-gray-400|dark:bg-gray-700|dark:hover:bg-gray-700|hover:bg-gray-100|text-neutral-500|opacity-80|opacity-70' <seven B7 theme.ts>
```

Every remaining occurrence and its recomputed ratio:

- `chat-knowledge-base-selector/theme.ts`
  - `status:89`, `emptyText:98`, `footerCount:126` `text-gray-600 dark:text-gray-400` on white /
    gray-900: `#4a5565/#ffffff` 7.56, `#99a1af/#101828` 6.82 — pass.
  - `entryMeta:112`, `queueStatus:121` `text-gray-500 dark:text-gray-400` on white / gray-900:
    `#6a7282/#ffffff` 4.84, `#99a1af/#101828` 6.82 — pass.
  - `iconButton:86` `text-gray-700 … hover:bg-gray-100 … dark:text-gray-200 dark:hover:bg-gray-800`:
    `#364153/#f3f4f6` 9.36, `#e5e7eb/#1e2939` 11.85 — pass.
  - `queueDismiss:123` `text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800`:
    `#4a5565/#f3f4f6` 6.87, `#99a1af/#1e2939` 5.64 — pass.
  - `skeletonCheck:92`, `skeletonLine:94` are `bg-gray-200 dark:bg-gray-700` decoration only (no text).
- `chat-message-actions/theme.ts:23` `menuItem` inherits neutral-600 and `hover:bg-gray-100`
  / `dark:hover:bg-gray-800`: F8 pairs 7.1 / 5.68 — pass.
- `chat-model-selector/theme.ts`
  - `compactTrigger:34` `text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400
    dark:hover:bg-white/[0.06] dark:hover:text-white`: `#6a7282/#ffffff` 4.84, `#99a1af/#1e2939` 5.64
    (icon glyph, and >=4.5 even as text); hover text overrides to gray-900/white — pass.
  - `trigger:31` `text-gray-700` on `bg-gray-100` / hover `bg-gray-200` / dark `bg-gray-800` / dark
    hover `bg-gray-700`: `#364153/#f3f4f6` 9.36, `#364153/#e5e7eb` 8.32, `#f3f4f6/#1e2939` 13.33,
    `#f3f4f6/#364153` 9.36 — pass.
  - `back:41` and `row:44` on hover `bg-gray-100` / dark hover `bg-gray-700`: `#364153/#f3f4f6`
    9.36, `#f3f4f6/#364153` 9.36; row light `#1e2939/#f3f4f6` 13.33 — pass.
  - `groupTitle:53` `text-gray-500 dark:text-gray-400` on panel white / `dark:bg-gray-800`:
    `#6a7282/#ffffff` 4.84, `#99a1af/#1e2939` 5.64 — pass (not on gray-700).
  - `placeholder:37` fixed (F10); `empty:56` gray-600 on white / gray-400 on gray-800 — pass.
- `chat-slash-commands/theme.ts`
  - `optionActive:23` `dark:bg-gray-700 dark:text-gray-100`: name `#f3f4f6/#364153` 9.36; description
    fixed F7; `plugin:28` `dark:text-gray-300 dark:bg-gray-700` 7.0, light `#4a5565/#f3f4f6` 6.87 —
    pass.
  - `option:21` (inactive) light `#101828` on white, dark `#f3f4f6` on gray-800 13.33 — pass.
  - `empty:29` gray-600 on white / gray-400 on gray-800 — pass.
- `chat-visibility-selector/theme.ts`
  - `trigger:17` on `bg-gray-100` hover `bg-gray-200` / dark `bg-gray-800` dark hover `bg-gray-700`:
    9.36 / 8.32 / 13.33 / 9.36 — pass.
  - `option:23` hover `bg-gray-100` / dark hover `bg-gray-700`: light `#101828/#f3f4f6` 16.13, dark
    `#f3f4f6/#364153` 9.36 — pass.
  - `optionSelected:25` `bg-gray-100`, `dark:bg-gray-700`, `dark:hover:bg-gray-700`: same pairs;
    hint fixed F6 — pass.
- `chat-skill-row/theme.ts`
  - `status:66` fixed F11; root `text-neutral-600 dark:text-neutral-300`.
  - `nameRunning:65` `opacity-75` applies to `name` (`text-neutral-900 dark:text-neutral-100`):
    composited neutral-900 on neutral-50 `#505050/#fafafa` 7.73; dark neutral-100 on neutral-900
    `#c6c6c6/#171717` 10.5 — pass (reviewer ready). `separator:63` `opacity-50` is
    `aria-hidden="true"` decorative dot (template line 26) — not a contrast pair.
- `chat-composer/theme.ts`
  - `placeholder:text-gray-400` / `dark:placeholder:text-gray-500` removed from
    `theme.input:18`. The library `ngx-decaf-text-area` extends `DcfFormFieldDirective`, whose
    `elementClass` starts with `formFieldTheme.base` (`placeholder:text-gray-500` +
    `dark:placeholder:text-white/50`), and `textAreaTheme` has no competing placeholder token.
    Checked: `#6a7282/#ffffff` 4.84; dark `white/50` composite `#85878c/#0b0e19` 5.35 — pass.

No `dark:text-gray-400` remains paired with `dark:bg-gray-700`/`dark:hover:bg-gray-700` in any
B7 theme; `text-neutral-500` and `opacity-80` are gone from the B7 themes.

## Docs, JSDoc and new-defect classes

- **Changed signatures/JSDoc:** no public method or input signature changed in `d9ef446`. The only
  template contract added is `data-slot="value"` in `chat-visibility-selector.component.html:19`,
  documented in `chat-visibility-selector/README.md:46-48` (`data-slot="value"` /
  `data-slot="hint"`); README matches the template. `b7-standards.test.ts` test name/scan updated
  to match. No stale doc found in the seven B7 READMEs or component sources.
- **ARIA/hosts:** no new ARIA attribute was added; the new `data-slot="value"` span is not
  focusable and carries no role/state. All migrated specs/e2e selectors read roles/state/data
  attributes from the focusable inner control (`button`), matching the templates and
  `HarnessInnerAriaDirective`.
- **Shared ids:** none added; no `id` changes in `d9ef446`.
- **Assertions:** every migration preserves the original assertion target/meaning (send/stop
  `disabled` on inner buttons, slash list non-null + option count, model/visibility trigger text,
  composer start/end slots, Shared value text); no `toBeTruthy`-style weakening and optional
  chaining still fails on missing elements (`expect(undefined).toBe('dummy.echo')`).
- **Removed B7 class hooks:** extracted 114 unique removed hooks from base `11ac144` across the
  seven B7 folders; grep across `src/`, `tests/`, `plugins/` is clean except the B11-owned
  `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss:147-159` and the
  non-runtime `tests/fixtures/for-angular/agent/components/chat-skill-row` mirror (unchanged
  handoff/debt noted in round 1).

## Gates at head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 74 `ERROR` blocks (same accepted environment drift as round 1 — `for-angular` dist contract rebuild and other lanes' files); grep for B7 component folder names = 0 errors; no bundle emitted |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 8 passed, 9 total; Tests: 2 failed, 92 passed, 94 total`; only failures are accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b7-standards.test.ts` 8/8 passed |
| Scoped eslint | `git diff --name-only 713dc86..d9ef446 -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 123, only pre-existing `EVENTS_URL` unused var at `agent-chat.component.spec.ts:56`; 0 new findings |
| Whitespace | `git diff --check 713dc86..d9ef446` | `CHECK_EXIT=0` |
| Standards greps | BEM/state, legacy prefixes, inline `styles:`/`style=`, colour literals, `prefers-color-scheme`, non-spec native elements over the 7 folders | zero production matches (only pre-existing `createElement('style')` in component specs, expected) |
| `data-testid` counts | base `11ac144` vs head (non-spec `.ts`/`.html`) | never decreased: composer 0->4, KB 0->21, message-actions 0->3, model-selector 0->0, skill-row 0->1, slash-commands 3->3, visibility-selector 0->0 |
| Removed-class grep | 114 base hooks over `src/`, `tests/`, `plugins/` | clean for B7; only B11 `dsw-composer-shell` scss and fixture mirror remain |
| Accessibility scanner | `python3 .../a11y_scanner.py src/ui/agent/components/<folder> --format text` per folder | same as round 1: composer 3, KB 4 (incl. `heading-missing-h1` on dialog `<h2>`), message-actions 3, model-selector 3, skill-row 3, slash-commands 3, visibility-selector 3 — fragment landmark checks triaged; no real Critical/Serious |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg> --json` on every F6-F11 pair + every remaining sibling pair | all AA Normal Text ratios >= 4.5 (see tables above) |
| Component specs | Angular `*.spec.ts` beside `src/ui` components | not executable in this environment (accepted baseline; `testRegex` does not cover `src/ui/**`), reviewed statically; F1-F5 proof commands above |
| Visual | `evidence/screens/` absent; build emits no bundle | `not visually verified` (accepted environment; dev server 4210 untouched) |

## Notes (non-blocking)

- `## Tokens` in `REPORT.md` untouched (orchestrator-owned). Reviewer token counts: not available.
- Pre-existing debt unchanged: `chat-skill-row/theme.ts:77` stopped-state `border-l-neutral-400`
  (unreachable state, unchanged from base); low-alpha focus rings preserved; B11
  `dsw-composer-shell.scss` removed hooks; fixture mirror.
- The B9 fix files present in `713dc86..d9ef446` belong to the other lane's commit `aebb932` and
  were not reviewed here.

VERDICT: APPROVED
STATUS: DONE
