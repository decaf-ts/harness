# B7 fix round 1 implementer report

Base: current branch head at commit time `aebb932`
(`DECAF-895 fix(ui-harness): batch B9 review round 1`); the B7 files were unchanged
between reviewer head `713dc86` and `aebb932` (`git diff --name-only 713dc86..HEAD --
<B7 folders, b7-standards.test.ts, F4/F5 e2e files>` empty). Worktree:
`/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`. Reviewer report: `evidence/B7-REVIEWER-REPORT.md`
(CHANGES REQUESTED). Doc-only findings fixed by the reviewer in `713dc86` were not redone.

## Blocking findings

### F1 — stale B7 class hooks in `agent-chat.component.spec.ts`

Migrated every removed hook in
`src/ui/agent/components/agent-chat/agent-chat.component.spec.ts`: composer input
`[data-testid="chat-composer-input"] textarea`, send/stop inner buttons
`ngx-decaf-button[data-action="send"] button` / `...="stop"] button`, slash list
`[data-testid="chat-slash-commands"]`, model trigger
`ngx-decaf-chat-model-selector ngx-decaf-button[data-action="trigger"] button` (scoped so
the visibility trigger in the same composer end slot is not matched), composer slots
`[data-role="start"]` / `[data-role="end"]`, visibility trigger
`ngx-decaf-chat-visibility-selector ngx-decaf-button[data-action="trigger"] button`.
Added `data-slot="value"` to the visibility trigger value span
(`chat-visibility-selector.component.html:19`) and asserted
`ngx-decaf-chat-visibility-selector [data-slot="value"]` for the Shared value.
Extended the stale-hook check in `tests/unit/frontend/harness-ui/b7-standards.test.ts` to
`walk("src/ui").filter((file) => file.endsWith(".spec.ts"))`.

Proof:

```
$ grep -rnE '\.(chat-composer__|dcf-chat-composer__|chat-model-selector__|dcf-chat-slash-commands__|dcf-chat-visibility-selector__)' src/ui/agent/components/agent-chat/agent-chat.component.spec.ts
(no output; exit 1)
```

`b7-standards.test.ts` (now scanning `src/ui/**/*.spec.ts` too) passes 8/8:

```
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="b7-standards" --runInBand --verbose
PASS tests/unit/frontend/harness-ui/b7-standards.test.ts
    ✓ keeps tests and component specs free of the removed B7 class hooks (32 ms)
Tests:       8 passed, 8 total
```

### F2 — malformed KB dismiss selector

`src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.spec.ts:705`
now queries the inner button of the dismiss host:

```
$ sed -n '705p' src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.spec.ts
      (button(fixture, '[data-testid="chat-knowledge-base-queue-dismiss"] button') as HTMLButtonElement).click();
```

### F3 — slash spec read `data-command` from the library host

`src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.spec.ts:131`
now asserts the attribute on the inner button:

```
$ sed -n '131p' src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.spec.ts
    expect(echo?.querySelector('button')?.getAttribute('data-command')).toBe('dummy.echo');
```

### F4 — e2e catalogue `data-command` on the slash option host

`tests/e2e/chat-command-catalogue.e2e.ts` now targets the inner button:

```
$ grep -n "data-command" tests/e2e/chat-command-catalogue.e2e.ts
114:    await expect(enabledCommand.locator("button")).toHaveAttribute("data-command", "terminal.command");
121:    await expect(page.locator('[data-command="dummy.command"]')).toHaveCount(0);
```

### F5 — e2e board-routing `aria-selected` on the slash option host

`tests/e2e/board-routing-chat-commands.e2e.ts:648` now targets the inner button:

```
$ sed -n '648p' tests/e2e/board-routing-chat-commands.e2e.ts
    await expect(echoOption.locator("button")).toHaveAttribute("aria-selected", "true");
```

### F6 — visibility hint contrast in dark mode

`src/ui/agent/components/chat-visibility-selector/theme.ts:27` hint:
`text-gray-600 dark:text-gray-300`.

```
$ python3 .../contrast_checker.py '#d1d5dc' '#364153' --json
ratio=7.0 AA_Normal=True   (gray-300 on gray-700 selected/hover option)
$ python3 .../contrast_checker.py '#d1d5dc' '#1e2939' --json
ratio=9.96 AA_Normal=True  (gray-300 on gray-800 panel)
$ python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json
ratio=6.87 AA_Normal=True  (light gray-600 on gray-100 selected/hover)
```

### F7 — slash-command active description contrast in dark mode

`src/ui/agent/components/chat-slash-commands/theme.ts:26` description:
`text-gray-600 dark:text-gray-300`.

```
$ python3 .../contrast_checker.py '#d1d5dc' '#364153' --json
ratio=7.0 AA_Normal=True   (gray-300 on gray-700 active option)
$ python3 .../contrast_checker.py '#d1d5dc' '#1e2939' --json
ratio=9.96 AA_Normal=True  (gray-300 on gray-800 inactive option/panel)
$ python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json
ratio=6.87 AA_Normal=True  (light gray-600 on gray-100 active)
```

### F8 — message-actions neutral menu item contrast on light hover

`src/ui/agent/components/chat-message-actions/theme.ts:15` root text changed
`text-neutral-500` -> `text-neutral-600`; `menuItem` keeps `text-inherit`, so the
inherited menu text and the action icon base are neutral-600 in light and neutral-400 in
dark (destructive `menuItemDanger` still overrides the color; no new class-order conflict).

```
$ python3 .../contrast_checker.py '#525252' '#f3f4f6' --json
ratio=7.1 AA_Normal=True   (neutral-600 on gray-100 hover)
$ python3 .../contrast_checker.py '#525252' '#ffffff' --json
ratio=7.81 AA_Normal=True  (neutral-600 on white menu)
$ python3 .../contrast_checker.py '#a1a1a1' '#1e2939' --json
ratio=5.68 AA_Normal=True  (dark neutral-400 on gray-800 hover)
$ python3 .../contrast_checker.py '#a1a1a1' '#101828' --json
ratio=6.87 AA_Normal=True  (dark neutral-400 on gray-900 menu)
```

### F9 — model-selector row label contrast on hover

`src/ui/agent/components/chat-model-selector/theme.ts:46` rowLabel:
`text-gray-700 dark:text-gray-300`.

```
$ python3 .../contrast_checker.py '#364153' '#f3f4f6' --json
ratio=9.36 AA_Normal=True  (light gray-700 on gray-100 hover)
$ python3 .../contrast_checker.py '#d1d5dc' '#364153' --json
ratio=7.0 AA_Normal=True   (dark gray-300 on gray-700 hover)
```

### F10 — model-selector placeholder contrast on the light trigger

`src/ui/agent/components/chat-model-selector/theme.ts:37` placeholder:
`text-gray-600 dark:text-gray-400`.

```
$ python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json
ratio=6.87 AA_Normal=True  (light gray-600 on gray-100 trigger)
$ python3 .../contrast_checker.py '#99a1af' '#1e2939' --json
ratio=5.64 AA_Normal=True  (dark gray-400 on gray-800 trigger)
```

### F11 — skill-row status contrast after `opacity-80`

`src/ui/agent/components/chat-skill-row/theme.ts:66` status: removed `opacity-80`
(full opacity inherited root neutral-600 / dark neutral-300).

```
$ python3 .../contrast_checker.py '#525252' '#fafafa' --json
ratio=7.49 AA_Normal=True   (light neutral-600 on neutral-50)
$ python3 .../contrast_checker.py '#d4d4d4' '#171717' --json
ratio=12.09 AA_Normal=True  (dark neutral-300 on neutral-900)
```

### Sibling grep over all seven B7 theme files

After the edits, every remaining `dark:text-gray-400` / `text-gray-500` occurrence in the
seven B7 theme files is on white/gray-900/gray-800 (no gray-700 active/hover surface)
or guarded by a hover text override:

```
$ grep -rn "dark:text-gray-400\|dark:bg-gray-700\|dark:hover:bg-gray-700\|hover:bg-gray-100\|text-gray-500\|text-neutral-500\|opacity-80" <seven B7 theme.ts>
chat-kb theme: status/emptyText/entryMeta/queueStatus/queueDismiss/footerCount on white|gray-900 (pass per reviewer matrix 4.84/6.82; queueDismiss hover text-gray-400 on gray-800)
chat-model-selector: compactTrigger hover:text-white; placeholder/rowLabel fixed; groupTitle on white/gray-800 (4.84/5.64); empty gray-600/gray-400
chat-slash-commands: optionActive text-gray-100 on dark gray-700; plugin dark:text-gray-300; empty gray-600/gray-400
chat-visibility-selector: option/optionSelected text-gray-900/gray-100; hint fixed
chat-message-actions: menuItem hover:bg-gray-100 with inherited neutral-600 (7.1 pass)
```

No `dark:text-gray-400` remains paired with `dark:bg-gray-700` / `dark:hover:bg-gray-700`
in any B7 theme; `text-neutral-500` and `opacity-80` are gone from the B7 themes.

## Non-blocking notes handled

- **Composer duplicate placeholder tokens:** removed `placeholder:text-gray-400` and
  `dark:placeholder:text-gray-500` from `chat-composer/theme.ts` input class so the
  library `formFieldTheme.base` placeholders (`placeholder:text-gray-500` /
  `dark:placeholder:text-white/50`) are not duplicated by lower-contrast B7 tokens.
  `grep -n "placeholder" src/ui/agent/components/chat-composer/theme.ts` now returns no
  utility tokens (exit 1). Library light placeholder `#6a7282` on white `#ffffff` is
  4.84 AA Normal Text PASS (`contrast_checker.py`).
- **Visibility README:** documented the new `data-slot="value"` / `data-slot="hint"`
  hooks in `chat-visibility-selector/README.md`.
- **Pre-existing debt left as recorded:** `dsw-composer-shell.component.scss` removed
  `.chat-composer*` selectors (folder owned by B11); fixture mirror under
  `tests/fixtures/for-angular/...` (not runtime code);
  `chat-skill-row/theme.ts` stopped-state `border-l-neutral-400` (unreachable state,
  unchanged from base); low-alpha focus rings preserved; visual verification remains
  `not visually verified` in this accepted environment.

## Files changed

- `src/ui/agent/components/agent-chat/agent-chat.component.spec.ts`
- `src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.spec.ts`
- `src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.spec.ts`
- `tests/e2e/chat-command-catalogue.e2e.ts`
- `tests/e2e/board-routing-chat-commands.e2e.ts`
- `src/ui/agent/components/chat-visibility-selector/theme.ts`
- `src/ui/agent/components/chat-slash-commands/theme.ts`
- `src/ui/agent/components/chat-message-actions/theme.ts`
- `src/ui/agent/components/chat-model-selector/theme.ts`
- `src/ui/agent/components/chat-skill-row/theme.ts`
- `src/ui/agent/components/chat-composer/theme.ts`
- `src/ui/agent/components/chat-visibility-selector/chat-visibility-selector.component.html`
- `src/ui/agent/components/chat-visibility-selector/README.md`
- `tests/unit/frontend/harness-ui/b7-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B7-FIX1-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `DcfChatVisibilitySelectorComponent` template hook
`data-slot="value"` and its README hook description.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)`
  -> `BUILD_EXIT=1`, 74 `ERROR` blocks (accepted environment drift, same as reviewer
  head); `grep "chat-(composer|knowledge-base-selector|message-actions|model-selector|skill-row|slash-commands|visibility-selector)"`
  over the errors = 0.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> `Test Suites: 1 failed, 8 passed, 9 total; Tests: 2 failed, 92 passed, 94 total`;
  only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing
  `dist/client2/browser/styles.css`; `b7-standards.test.ts` 8/8 passed.
- `./node_modules/.bin/eslint <changed TS/spec/e2e/b7-test files>` -> exit 1 with only
  the pre-existing `EVENTS_URL` unused var in `agent-chat.component.spec.ts:56`
  (noted by the reviewer at head); 0 new findings.
- `git diff --check` over the changed files -> `DIFFCHECK_EXIT=0`.

## Tokens

- implementer B7 fix round 1: input: not available, output: not available (harness
  exposes no token usage).

## Flags

None.

Commit: `DECAF-895 fix(ui-harness): batch B7 review round 1` on top of branch head
`aebb932` (hash in the commit itself; verified with `git log --oneline -1`,
`git show --stat HEAD` and `git status --short -- <changed paths>` before reporting).

STATUS: DONE
