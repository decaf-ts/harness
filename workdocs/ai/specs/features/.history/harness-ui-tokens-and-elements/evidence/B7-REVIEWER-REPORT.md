# B7 reviewer report

Reviewer task: `working/harness-ui-b7-reviewer.md` (page id `01a28c3c-b07a-73c1-b1fc-65cdc6d5a7ba`,
read with `memory_read_page`, `truncated: false`, 1018 chars), which substitutes B6 -> B7 in
`working/harness-ui-b6-reviewer.md` (page id `01a28bf1-b2cb-78f0-bb40-03e475614cce`,
`truncated: false`, 1492 chars) -> `working/harness-ui-b3-reviewer.md` (page id
`01a28bac-c566-77d0-b5f8-b6e0e89bc6ff`, `truncated: false`, 2708 chars), with the parallel-lane
rules from `working/harness-ui-parallel-rules.md` (page id
`01a28c01-beab-7620-ac14-54e13bb337fb`, `truncated: false`, 3813 chars). Scope is batch B7 only:
commit `63c742e` (diff `9edd4f4..63c742e`); S1 and B1-B6 were not re-reviewed. Other lanes'
commits (B6 round 2, B9) are in the branch and untouched.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base: `9edd4f4f72c159599bdd2d07a8c359e158e8dfe4` (`DECAF-895 docs(ui-harness): batch B6 review doc fixes`)
- Head under review: `63c742e9c37cafd46f556d9cd910b3b6e56dca77` (`DECAF-895 refactor(ui-harness): batch B7 native elements and standards`)
- Diff: 53 files, 1014 insertions(+), 518 deletions(-)
- B7 folders (`evidence/STANDARDS.md` §6 B7 row and `evidence/ELEMENTS.md` batch B7 minus the four
  dsw shells owned by B11): `src/ui/agent/components/{chat-composer,chat-knowledge-base-selector,chat-message-actions,chat-model-selector,chat-skill-row,chat-slash-commands,chat-visibility-selector}`.
- Worktree note: other lanes advanced the branch while this review ran; `git diff --name-only
  63c742e..HEAD` for the seven B7 folders and `tests/unit/frontend/harness-ui/b7-standards.test.ts`
  is empty, so the proofs below describe the B7 head.
- Reviewer doc-only fix committed separately as `713dc86`
  (`DECAF-895 docs(ui-harness): batch B7 review doc fixes`, 1 file:
  `src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts` `persistent`
  JSDoc only). No behaviour or markup was changed by this review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 74 `ERROR` blocks (environment drift from the 3-error baseline: `node_modules/@decaf-ts/for-angular` dist was rebuilt mid-run adding the public `theme` and `valueOf` contract; `grep "components/chat-(composer|knowledge-base-selector|message-actions|model-selector|skill-row|slash-commands|visibility-selector)"` = 0 errors name B7 files); no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 8 passed, 9 total`; `Tests: 2 failed, 89 passed, 91 total`; only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b7-standards.test.ts` 8/8 passed |
| Scoped eslint | `git diff --name-only 9edd4f4..63c742e -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 1 with 5 pre-existing findings only: unused `EVENTS_URL` in `agent-chat.component.spec.ts:56`; missing `@angular-eslint/no-output-native` rule definition in `chat-message-actions.component.ts:86`, `chat-skill-row.component.ts:98`, `chat-slash-commands.component.ts:69,72` (present at base) |
| Whitespace | `git diff --check 9edd4f4..63c742e` | `CHECK_EXIT=0` |
| Standards greps (§7) | BEM, state, legacy prefixes, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf-*` selector, missing `theme.ts`, colour literals, `prefers-color-scheme` over the 7 folders | zero matches in every grep |
| Native-element grep | `grep -rnE '<(button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend)\b' <7 folders>` non-spec | zero matches (`<form>` wrapper in composer is the only native element and is an allowed exception) |
| `data-testid` counts | base `11ac144` vs head (non-spec `.ts`/`.html`) | never decreased: composer 0->4, KB 0->21, message-actions 0->3, model-selector 0->0, skill-row 0->1, slash-commands 3->3, visibility-selector 0->0 |
| Removed-class grep | 115 removed B7 class hooks over `src/`, `tests/`, `plugins/` | **stale refs remain** — F1 below (agent-chat spec); non-B7 dsw scss refs noted below; fixture mirror refs ignore |
| Scope diff | `git diff --name-only 9edd4f4..63c742e` | exactly the 7 B7 folders, `agent-chat.component.spec.ts` selector migration, 14 e2e + parity selector files, `b7-standards.test.ts`, `evidence/B7-IMPLEMENTER-REPORT.md`; no `tokens.css`/`variables.css`/`angular.json`/`REPORT.md` edit |
| Accessibility scanner | `python3 .../a11y_scanner.py src/ui/agent/components/<folder> --format text` per folder | composer 3, KB 4, message-actions 3, model-selector 3, skill-row 3, slash-commands 3, visibility-selector 3: landmark-no-main/landmark-no-skip-link/landmark-no-nav on reusable fragments at line 1, plus KB `heading-missing-h1` on the dialog `<h2>` at line 8; all triaged as app-shell fragment checks; no real Critical/Serious in changed templates |
| Contrast checker + independent calc | `python3 .../contrast_checker.py <fg> <bg> --json` on every B7 theme text/UI pair, both themes | **6 failing pairs** — F6-F11 below; all other resolved pairs >=4.5 (text) / >=3 (UI) |
| Component specs | Angular `*.spec.ts` beside `src/ui` components | not executable in this environment (accepted baseline, `testRegex` does not cover `src/ui/**`; same as B4-B6), reviewed statically — F2/F3 below are static proof failures |
| Visual / screenshots | `evidence/screens/` absent; development build emits no bundle | `not visually verified` (accepted environment) |

## Blocking findings

### F1 — B7 removed class hooks still queried by `agent-chat.component.spec.ts`

B7 changed this consumer spec only for the KB checkbox selectors (two lines) but left the removed
composer, slash-commands, model-selector and visibility-selector hooks in place; none of those
classes exist in the B7 templates anymore:

```
$ grep -rnE '\.(chat-composer__|dcf-chat-composer__|chat-model-selector__|dcf-chat-slash-commands__|dcf-chat-visibility-selector__)' src/ui/agent/components/agent-chat/agent-chat.component.spec.ts
305:  const textarea = (fixture.nativeElement as HTMLElement).querySelector('.chat-composer__input') as HTMLTextAreaElement;
464:    const sendButton = element().querySelector('.chat-composer__action--send') as HTMLButtonElement;
469:    expect((element().querySelector('.chat-composer__action--send') as HTMLButtonElement).disabled).toBe(false);
474:    expect(element().querySelector('.chat-composer__action--send')).toBeNull();
475:    expect(element().querySelector('.chat-composer__action--stop')).not.toBeNull();
476:    expect((element().querySelector('.chat-composer__input') as HTMLTextAreaElement).disabled).toBe(true);
480:    expect(element().querySelector('.chat-composer__action--stop')).toBeNull();
481:    const restored = element().querySelector('.chat-composer__action--send') as HTMLButtonElement;
483:    expect((element().querySelector('.chat-composer__input') as HTMLTextAreaElement).disabled).toBe(false);
657:    const stopButton = element().querySelector('.chat-composer__action--stop') as HTMLButtonElement;
695:    const popover = element().querySelector('.dcf-chat-slash-commands__list');
739:      expect(element().querySelector('.chat-model-selector__trigger')?.textContent).toContain('Demo Reasoning');
745:      const selector = element().querySelector('.chat-model-selector__trigger') as HTMLButtonElement;
758:      element().querySelector<HTMLButtonElement>('.chat-model-selector__trigger')!.click();
767:      element().querySelector<HTMLButtonElement>('.chat-model-selector__trigger')!.click();
798:    expect(composer.querySelector('.dcf-chat-composer__start ngx-decaf-chat-attachment-input')).not.toBeNull();
799:    expect(composer.querySelector('.dcf-chat-composer__end .chat-model-selector__trigger')).not.toBeNull();
800:    expect(composer.querySelector('.dcf-chat-composer__end .dcf-chat-visibility-selector__trigger')).not.toBeNull();
808:    (element().querySelector('.dcf-chat-visibility-selector__trigger') as HTMLButtonElement).dispatchEvent(
819:    expect(element().querySelector('.dcf-chat-visibility-selector__value')?.textContent).toContain('Shared');

$ grep -rlE 'chat-composer__|dcf-chat-composer__|chat-model-selector__|dcf-chat-slash-commands__|dcf-chat-visibility-selector__' src/ui/agent/components/chat-composer src/ui/agent/components/chat-slash-commands src/ui/agent/components/chat-model-selector src/ui/agent/components/chat-visibility-selector
(no output)
```

`typeInto` (line 305) and the composer stop/send/model/visibility tests therefore throw on `null`
or fail on absent elements; line 695 `.dcf-chat-slash-commands__list` returns `null` before
`popover!.querySelectorAll(...)`. The B7 `b7-standards.test.ts` stale-hook guard scans `tests/**`
only, not `src/ui/**/*.spec.ts`, which is why this slipped through.

**Required output:** migrate every B7 selector above to the new hooks without weakening
assertions: composer input `[data-testid="chat-composer-input"] textarea`, send/stop
`ngx-decaf-button[data-action="send"] button` / `...="stop"] button` (inner button `disabled`),
slash list `[data-testid="chat-slash-commands"]`, model trigger
`ngx-decaf-button[data-action="trigger"] button`, composer slots `[data-role="start"]` /
`[data-role="end"]`, visibility trigger `ngx-decaf-button[data-action="trigger"] button`; add a
stable hook (e.g. `data-slot="value"`) or assert the trigger text for line 819. Also extend the
`b7-standards.test.ts` stale-hook check to `src/ui/**/*.spec.ts`.

### F2 — KB spec querySelector is malformed and cannot match the dismiss button

`chat-knowledge-base-selector.component.spec.ts:705` uses
`'[data-testid="chat-knowledge-base-queue"]-dismiss'`, while the template puts
`data-testid="chat-knowledge-base-queue-dismiss"` on the `ngx-decaf-button` host:

```
$ sed -n '125p' src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.html
                      data-testid="chat-knowledge-base-queue-dismiss"
$ sed -n '705p' src/ui/agent/components/chat-knowledge-base-selector/chat-knowledge-base-selector.component.spec.ts
      (button(fixture, '[data-testid="chat-knowledge-base-queue"]-dismiss') as HTMLButtonElement).click();
$ node -e "const {JSDOM}=require('jsdom'); const d=new JSDOM('<div data-testid=\"chat-knowledge-base-queue\"></div>'); console.log(d.window.document.querySelector('[data-testid=\"chat-knowledge-base-queue\"]-dismiss'))"
null
```

The query returns `null`, so `.click()` throws `TypeError` (browsers may throw `SyntaxError` for
the compound selector); the test cannot pass.

**Required output:** use `'[data-testid="chat-knowledge-base-queue-dismiss"] button'` (or the
host itself, whose host click forwards to the inner button).

### F3 — slash spec reads `data-command` from the `ngx-decaf-button` host

`chat-slash-commands.component.spec.ts:131` selects `[data-testid="chat-slash-command-dummy.echo"]`
(the `ngx-decaf-button` host) and asserts `getAttribute('data-command') === 'dummy.echo'`, but the
template applies `data-command` only to the inner button through `HarnessInnerAriaDirective`:

```
$ sed -n '27,34p' src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.html
            [attr.data-testid]="'chat-slash-command-' + command.name"
            [harnessInnerAria]="{
              id: optionId(index),
              role: 'option',
              'aria-selected': activeIndex() === index ? 'true' : 'false',
              'data-command-index': '' + index,
              'data-command': command.name
            }"
$ sed -n '131p' src/ui/agent/components/chat-slash-commands/chat-slash-commands.component.spec.ts
    expect(echo?.getAttribute('data-command')).toBe('dummy.echo');
$ sed -n '46,58p' src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts
    afterRenderEffect(() => {
      const attributes = this.attributes();
      const control = this.host.nativeElement.querySelector<HTMLElement>('button, input, a');
      ...
      for (const [name, value] of Object.entries(attributes)) {
        ... control.setAttribute(name, String(value));
```

The host has only `data-testid`; the assertion is null. `optionsOf()` (which selects
`[data-command-index]` on the inner button) shows the attribute is on the inner element.

**Required output:** assert on the inner control, e.g.
`echo?.querySelector('button')?.getAttribute('data-command')` (or
`expect(element(fixture).querySelector('button[data-command="dummy.echo"]')).not.toBeNull()`).

### F4 — e2e catalogue asserts `data-command` on the slash option host

```
$ sed -n '110,114p' tests/e2e/chat-command-catalogue.e2e.ts
    const enabledCommand = page.locator(
      '[data-testid="chat-slash-command-terminal.command"]',
    );
    await expect(enabledCommand).toBeVisible();
    await expect(enabledCommand).toHaveAttribute("data-command", "terminal.command");
```

`enabledCommand` resolves to the `ngx-decaf-button` host (template line 27), which has no
`data-command`; the attribute is written to the inner `<button>` (template line 33 + directive
line 56), so this assertion fails.

**Required output:** target the inner button, e.g.
`enabledCommand.locator('button')` or
`page.locator('[data-testid="chat-slash-command-terminal.command"] button[data-command="terminal.command"]')`.

### F5 — e2e board-routing asserts `aria-selected` on the slash option host

```
$ sed -n '644,648p' tests/e2e/board-routing-chat-commands.e2e.ts
    const echoOption = page.locator(
      '[data-testid="chat-slash-command-dummy.echo"]'
    );
    await expect(echoOption).toBeVisible();
    await expect(echoOption).toHaveAttribute("aria-selected", "true");
```

`aria-selected` is part of the `[harnessInnerAria]` map on the inner button (template line 31),
not on the host; line 648 fails.

**Required output:** assert on `echoOption.locator('button')` (or locate
`[data-testid="chat-slash-command-dummy.echo"] button[aria-selected="true"]`).

### F6 — visibility selected/hover option hint fails AA in dark mode (3.96:1)

`chatVisibilitySelectorTheme.optionSelected` uses `dark:bg-gray-700` (and `option` uses
`dark:hover:bg-gray-700`) while `theme.hint` is `dark:text-gray-400`. Resolved Tailwind v4 values:
gray-400 `#99a1af`, gray-700 `#364153`:

```
$ python3 .../contrast_checker.py '#99a1af' '#364153' --json
"ratio": 3.96, "AA Normal Text", "required": 4.5, "pass": false
```

The hint is visible text (`text-[11px]`) in the selected option and in every option on dark
hover. Light mode passes (6.87 on gray-100, 7.56 on white); dark non-selected on gray-800 passes
(5.64).

**Required output:** make the dark hint pass on gray-700, e.g. `dark:text-gray-300` (7.00:1 on
gray-700) in `theme.ts:27`; keep the light `text-gray-600`.

### F7 — slash-command active option description fails AA in dark mode (3.96:1)

`chatSlashCommandsTheme.optionActive` uses `dark:bg-gray-700` while `theme.description` is
`dark:text-gray-400`:

```
$ python3 .../contrast_checker.py '#99a1af' '#364153' --json
"ratio": 3.96, "AA Normal Text", "required": 4.5, "pass": false
$ grep -n "optionActive:\|description:" -A2 src/ui/agent/components/chat-slash-commands/theme.ts
22:  optionActive:
23-    '... dark:bg-gray-700 dark:text-gray-100 dark:focus-visible:outline-primary-tint ...'
25:  description:
26-    'text-left text-[11px] leading-snug text-gray-600 dark:text-gray-400',
```

The active option is visible while keyboard/mouse navigation highlights it. Light active passes
(6.87 on gray-100); dark inactive on gray-800 passes (5.64).

**Required output:** make the dark description pass on gray-700, e.g. `dark:text-gray-300`
(7.00:1), in `chat-slash-commands/theme.ts:26`.

### F8 — message-actions neutral menu item fails AA on hover in light mode (4.31:1)

`chatMessageActionsTheme.root` is `text-neutral-500 ...`, `menuItem` is `text-inherit
hover:bg-gray-100`, so a neutral menu item renders neutral-500 `#737373` on gray-100
`#f3f4f6` on hover:

```
$ python3 .../contrast_checker.py '#737373' '#f3f4f6' --json
"ratio": 4.31, "AA Normal Text", "required": 4.5, "pass": false
$ grep -n "root:\|menuItem:" -A2 src/ui/agent/components/chat-message-actions/theme.ts
15:  root: 'dcf-chat-message-actions flex items-center gap-1 text-neutral-500 dark:text-neutral-400',
22:  menuItem:
23-    'flex w-full ... text-left text-inherit hover:bg-gray-100 ... dark:hover:bg-gray-800 ...',
```

Normal state on white is 4.74 pass; dark hover neutral-400 on gray-800 is 5.68 pass; hover on
gray-100 fails. Only destructive items override the inherited color (error-700 passes).

**Required output:** give `menuItem` an explicit light/dark text color that passes both normal
and hover (e.g. `text-neutral-700 dark:text-neutral-300`; neutral-700 on gray-100 is >9:1) or
change the hover surface.

### F9 — model-selector root row label fails AA on hover (4.39:1 light, 3.96:1 dark)

`row` is `text-gray-800 ... hover:bg-gray-100 ... dark:hover:bg-gray-700`; the nested
`rowLabel` is `text-gray-500 dark:text-gray-400`. On hover the label contrast is:

```
$ python3 .../contrast_checker.py '#6a7282' '#f3f4f6' --json
"ratio": 4.39, "AA Normal Text", "required": 4.5, "pass": false
$ python3 .../contrast_checker.py '#99a1af' '#364153' --json
"ratio": 3.96, "AA Normal Text", "required": 4.5, "pass": false
$ grep -n "row:\|rowLabel:" src/ui/agent/components/chat-model-selector/theme.ts
44:  row: '... text-gray-800 ... hover:bg-gray-100 ... dark:text-gray-100 dark:hover:bg-gray-700 ...',
46:  rowLabel: 'text-xs font-medium text-gray-500 dark:text-gray-400',
```

The root-pane Model/Effort rows render `theme.rowLabel` (template lines 93, 118). Non-hover
pairs pass (4.84 light / 5.64 dark).

**Required output:** make `rowLabel` pass on the hover surfaces (e.g. `text-gray-700` light,
`dark:text-gray-300`; 9.36 light, 7.00 dark on gray-700), or avoid changing the label color
assumption on hover.

### F10 — model-selector placeholder text fails AA on the light trigger (4.39:1)

`theme.trigger` has `bg-gray-100`; the no-selection state renders `theme.placeholder` =
`text-gray-500` on it:

```
$ python3 .../contrast_checker.py '#6a7282' '#f3f4f6' --json
"ratio": 4.39, "AA Normal Text", "required": 4.5, "pass": false
$ grep -n "trigger:\|placeholder:" src/ui/agent/components/chat-model-selector/theme.ts
31:  trigger: '... bg-gray-100 ... text-gray-700 ...',
37:  placeholder: 'max-w-40 truncate whitespace-nowrap text-gray-500 dark:text-gray-400',
```

This is the visible "Select model" text when no model is selected; dark `text-gray-400` on
`bg-gray-800` is 5.64 pass.

**Required output:** darken the light placeholder color, e.g. `text-gray-600` (7.56:1 on
gray-100), keeping the `dark:text-gray-400` pair.

### F11 — skill-row status text fails AA in light mode after `opacity-80` (4.48:1)

`chatSkillRowTheme.status` applies `opacity-80` to the status span whose inherited color is
neutral-600 `#525252` on root neutral-50 `#fafafa`; compositing 80% neutral-600 over neutral-50
gives `#747474`:

```
$ python3 .../contrast_checker.py '#747474' '#fafafa' --json
"ratio": 4.48, "AA Normal Text", "required": 4.5, "pass": false
$ grep -n "status:" src/ui/agent/components/chat-skill-row/theme.ts
66:  status: 'ml-auto inline-flex items-center gap-1 text-[0.72rem] capitalize opacity-80',
```

The status text ("running"/"ok"/etc.) is the visible state label at 11.5 px; dark composited
neutral-300 on neutral-900 passes (8.08). The running name `opacity-75` also passes (7.73 light /
9.65 dark).

**Required output:** remove `opacity-80` from `status` or use a stronger base color so the
composited light ratio is >=4.5 (e.g. `text-neutral-700` / keep full opacity).

## Documentation fixed by the reviewer

- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts:75`: the
  `persistent` input JSDoc still described the pre-B7 "remains visible without hover/focus"
  behaviour while README marks it `data-persistent="true"` on the root. Updated the JSDoc to
  match the README. Commit `713dc86`
  (`DECAF-895 docs(ui-harness): batch B7 review doc fixes`) made with the exact-pathspec method;
  `git show --stat HEAD` at commit time showed only that one file. No behaviour or markup changed.

## Notes (non-blocking)

- **Docs and JSDoc:** READMEs for all seven B7 folders were updated for the library controls,
  `HarnessInnerAriaDirective` attribute forwarding and `data-slot`/`data-testid` hooks;
  `contentId` (`uid`-derived computed, `chat-skill-row.component.ts:101-102`), `optionId`
  (`uid`-derived, `chat-slash-commands.component.ts:103-105`) and `entryCheckboxId`
  (`uid`-derived, `chat-knowledge-base-selector.component.ts:204-206`) have current docs. Public
  methods use the existing one-line JSDoc style of their files. No stale signature docs found after
  the reviewer `persistent` JSDoc fix above. Minor pre-existing nits not touched: visibility README
  "native listbox attributes" wording and `npm run test:fast` command references.
- **dsw-composer-shell scss:** `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss:147-159`
  still targets removed `.chat-composer`, `.chat-composer__input` and
  `.chat-composer__action--send`; the implementer flagged this as a B11 handoff (folder owned by
  B11). It is outside B7's folder-disjoint scope; B11 must migrate those selectors. Same for the
  reference fixture mirror under `tests/fixtures/for-angular/agent/components/chat-skill-row`
  (not runtime code).
- **Composer placeholder colors:** `chat-composer/theme.ts:18` declares
  `placeholder:text-gray-400` (2.60:1 on white) and `dark:placeholder:text-gray-500` (at most
  4.34:1 even on pure black, 3.98 on the ~#0b0e19 dark composer surface). The textarea also
  receives `formFieldTheme.base`, which carries `placeholder:text-gray-500` and
  `dark:placeholder:text-white/50`; in `for-angular/dist/lib/assets/core.css` the canonical rule
  order puts `.placeholder\:text-gray-500` after `.placeholder\:text-gray-400` and
  `.dark\:placeholder\:text-white\/50` after `.dark\:placeholder\:text-gray-500`, which would
  make the library rules win (4.84 light; white/50 on dark ~pass). Because the app build emits no
  stylesheet at the assessed head (`ENOENT dist/client2/browser/styles.css`), the effective
  computed placeholder color is not proven; owner should verify placeholder contrast in the
  running app (or the implementer should remove the duplicate composer placeholder tokens).
- **Pre-existing contrast/palette debt** (unchanged from base, noted like B6's border debt):
  `chat-skill-row/theme.ts:77` `border-l-neutral-400` on neutral-50 is 2.48:1 (<3:1 UI); the
  stopped state is never returned by `resolveSkillState` today (`README.md` documents that).
  `ring-primary-500/20` / `ring-primary-500/10` focus rings in composer/model/visibility themes
  are a shared pre-existing low-alpha pattern also present in approved B2 workspaces components;
  B7 preserved the tokens. `dialog` backdrop/landmark scanner findings are the reusable fragment
  triage above.
- **Contrast matrix (resolved Tailwind v4 / tokens.css values, independent oklch calc):** all
  other B7 theme text/UI pairs pass both themes: KB status/footer 7.56/6.82, KB meta/queue
  4.84/6.82, KB icon 10.30/14.33, KB badge 8.34/8.34, KB uploadAction/done 5.28/5.56, KB clear
  5.28/14.13, KB danger 6.42/9.25; composer input/send 17.75/14.33; message-actions action icons
  4.74 light / 6.87 dark (UI glyphs >=3), danger 15.04/9.84, active 19.56/15.31, menu danger
  15.04/9.84; model-selector trigger 9.36/13.33, compact 4.84/6.82, current 9.36/13.33, row
  14.67/13.33, groupTitle 4.84/5.64, empty 7.56/5.64; skill-row root 7.49/12.09, label/name
  17.18/16.44, error 14.41/9.94, running name 7.73/9.65; slash option 17.75/13.33, active light
  16.13, description 7.56 (dark inactive 5.64), plugin 6.87/7.00, empty 7.56/5.64; visibility
  trigger 9.36/13.33, option 17.75/13.33, selected light 16.13, hint light 7.56/6.87, dark
  non-selected 5.64. State borders/accents preserved from base token-for-token (zero removed
  colour utilities except the `entryCheckbox` classes moved into the library `ngx-decaf-checkbox`,
  which supplies `focus-visible:outline-primary-shade/primary-tint`; the component README
  exception was removed).
- **ARIA/keyboard preservation:** all converted buttons are `ngx-decaf-button` with `unstyled`,
  inner native `<button>` carries `role`/`aria-selected`/`aria-current`/`data-model-id`/
  `data-visibility`/`data-command*` via `HarnessInnerAriaDirective`; triggers use
  `ariaLabel`/`ariaExpanded`/`ariaHasPopup` forwarded by the library; skill-row uses
  `ariaExpanded`/`ariaControls` and `disabled`; slash option ids and `aria-activedescendant` stay
  uid-derived; visibility trigger keeps `aria-haspopup="listbox"`; model focus handler queries
  inner `button[role="menuitem"]`; message-actions focus restoration targets the inner trigger
  button. One `aria-live` per status/alert region; linked `ngx-decaf-label` for composer;
  checkbox accessible name on the inner input. `model-selector` `aria-current` on rows and
  `skill-row` contentId/region remain unique per uid.
- **`data-testid`/selector scope:** removed-hook grep is clean in `tests/e2e` and `tests/parity`
  except F1's agent-chat spec and the B11 dsw scss; migrated e2e selectors match the new template
  hooks (`chat-composer-input textarea`, `[data-role]` slots, `button[data-model-id]`,
  `[data-slot="plugin"/"description"]`, `[data-testid="chat-message-actions-overflow"]`).
  `b7-standards.test.ts` 8/8 green; its syntax check covers `tests/e2e` but not
  `tests/parity/ui/capture.e2e.ts` (those edits are simple selector replacements).
- **Gates/environment:** `ng build` now reports 74 errors (not the 3 accepted baseline) because the
  shared read-only `for-angular` dist was rebuilt with the public `theme`/`valueOf` contract and
  other lanes have in-flight code; zero errors name B7 files, matching the implementer's flagged
  decision. `[C1]`/`[C10]` remain the only Jest failures. Component specs are not wired into Jest
  and `ng test` is blocked by the baseline app-graph TS error (same as B4-B6).
- **`## Tokens` status:** `REPORT.md` is orchestrator-owned and was not edited by this review; the
  B7 implementer report's `### Tokens` entry says `not available`. Reviewer token counts:
  `not available` (harness exposes no token usage).
- **Visual verification:** `not visually verified` (build emits no bundle, `evidence/screens/`
  absent; dev server 4210 untouched).

VERDICT: CHANGES REQUESTED
STATUS: DONE
