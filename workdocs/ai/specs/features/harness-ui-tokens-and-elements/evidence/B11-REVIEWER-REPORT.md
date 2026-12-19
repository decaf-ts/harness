# B11 reviewer report

Reviewer task: `working/harness-ui-b11-reviewer.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28cb7-bde7-7e62-bd48-3fd9a183abac`, `truncated: false`, 1,983 chars), which points at `working/harness-ui-b17-b18-reviewer.md` -> `working/harness-ui-b12-b16-reviewer.md` -> `working/harness-ui-b13-b14-reviewer.md` -> `working/harness-ui-b15-reviewer.md` -> `working/harness-ui-b8-reviewer.md` -> `working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` -> `working/harness-ui-b3-reviewer.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `d377deef719acd3f28ba090c84f7402bb20c1c38` (`DECAF-895 refactor(ui-harness): batch B11 rename dsw shells to agent, standards and elements`), 51 files, +2042/-1841.
- Scope judged: the four B11 folders (`agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar`, formerly `dsw-*`), `src/ui/agent/index.ts`, `src/ui/agent/README.md`, `agent-chat/README.md`, `src/ui/harness/styles/variables.css` (sidebar selector block), `en.json`/`pt.json`, e2e prose comments, `tokens-css.test.ts` folder paths, `b11-standards.test.ts`, and `evidence/B11-IMPLEMENTER-REPORT.md`.
- Commit scope checked: `git show --name-only --format= d377dee` contains only the paths above; no `REPORT.md`, no `INVENTORY.md`/`styles/README.md`/plugin TICKET-18-12-2026-03 debt, no other batch folder or `upstream/` file. `git status --short -- <B11 paths>` is empty.
- Other lanes' uncommitted files in the tree were left alone.

## Blocking findings

### B11-F1 — settings drawer focus effect reads `nativeElement` from a component template ref (`viewChild` without `read: ElementRef`)

`#closeButton` was moved from the native `<button>` onto the `ngx-decaf-button` host, but the query kept its old shape:

```
$ nl -ba src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.html | sed -n '23,26p'
    23        <ngx-decaf-button
    24          type="button"
    25          #closeButton
    26          [unstyled]="true"

$ nl -ba src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts | sed -n '80,95p'
    80    /** Template ref to the close button host; focus moves to its inner button on open. */
    81    readonly closeButton = viewChild<ElementRef<HTMLElement>>('closeButton');
    ...
    91      effect(() => {
    92        if (this.open() && this.closeButton()) {
    93          this.closeButton()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
    94        }
    95      });
```

Angular resolves a template reference on a component element to the **component instance**, not an `ElementRef` unless `opts.read` is given (`node_modules/@angular/core/types/core.d.ts:451-457` exposes `viewChild(locator, { read: ProviderToken<ReadT> })`, and lines 483-488 show `#el` -> `ElementRef` vs `#cmp` -> component). Here `closeButton()` is therefore the `DcfButtonComponent` instance typed unsafely as `ElementRef<HTMLElement>` through the generic; `nativeElement` is `undefined`. Opening the drawer throws `TypeError: Cannot read properties of undefined (reading 'querySelector')` in the effect, and focus never moves to the inner button. The spec `moves focus to the inner close button when opened` (`agent-settings-drawer.component.spec.ts:213-218`) asserts exactly the lost behaviour.

The same repository pattern on a library button already uses the explicit read token:

```
$ grep -n "cancelButton\|acceptButton" src/ui/harness/chat/harness-rewind-confirm/harness-rewind-confirm.component.ts | head -2
122:  private readonly cancelButton = viewChild('cancelButton', { read: ElementRef });
123:  private readonly acceptButton = viewChild('acceptButton', { read: ElementRef });
```

**Required output:** query the host `ElementRef` explicitly, e.g. `readonly closeButton = viewChild('closeButton', { read: ElementRef });`, so `closeButton()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus()` resolves the inner `<button>`; keep the existing spec assertion green once runnable (or add an equivalent assertion that fails if focus does not land on the inner `button[data-slot="close"]`).

## Notes (non-blocking)

- **Rename evidence (`git show --stat -M d377dee`):** the commit contains the old four `dsw-*` folders removed and the four `agent-*` folders added/renamed, and default rename detection shows `R` for 9 files (`agent-composer-shell.component.{spec,ts}`, `agent-session-header.component.{spec,ts}`, `agent-settings-drawer.component.{html,spec,ts}`, `agent-sidebar.component.ts`), while heavily rewritten files appear as delete+add (`README.md`, `*.html`, `*.scss`, `theme.ts`, slot directive, sidebar spec/html/scss). At `-M10%` 16 files are detected as renames (`README`, html, directive, spec) — the remaining scss/theme files were rewritten far past any similarity threshold. `git log`/tree shows the move, and `git show --name-status -M10%` is the proof the rename was done with `git mv`. The "`git show --stat -M d377dee` shows renames not delete+add" check therefore passes only partially at default similarity; this is a git rename-detection limit from the standards rewrite, not an un-renamed file.
- **Stale identifier scan:** `rg -n 'ngx-decaf-dsw-|DcfDsw|dswComposer|dswSessionHeader|dswSidebar|dcf-dsw-|dsw-settings-drawer-in|agent\.dsw' src plugins tests` returns only the negative assertions in `tests/unit/frontend/harness-ui/b11-standards.test.ts` (self-excluded from its own stale-hook walk). No other occurrence in `src/`, `plugins/` or `tests/`; the old folders are absent from the tree.
- **i18n parity:** both `en.json` and `pt.json` dropped `agent.dsw` and now carry `agent.{sidebar,session,composer,settings}.*`; a value-for-value comparison of the former `agent.dsw.*` subtrees against the new `agent.*` keys returned `True` for all four families in both locales. Component defaults, specs and READMEs reference the new keys; no `agent.dsw` remain outside the negative test/comment. `agent.sidebar.title`/`agent.session.title` are test/consumer-supplied keys with fallbacks (same as before the rename; neither existed in the catalogues at base).
- **Selectors / registry / consumers:** the four components keep `@Dynamic()` and `ngx-decaf-agent-*` selectors (`Dynamic()` derives its registry key from the selector); `src/ui/agent/index.ts` exports all renamed paths; `variables.css` selects `ngx-decaf-agent-sidebar` and still declares `--dcf-sidebar-width`/`--dcf-sidebar-rail-width`; no app route or dynamic registration referenced the old names. The sidebar `sidebarId`/`sessionsId` are now `computed` from `uid`; specs assert `aria-controls === region.id`.
- **Dropped-rule audit (B11 scss -> utilities, pre-batch `dsw-*` scss read with `git show d377dee^:`):**
  - `agent-composer-shell`: root/notice/dock/card/accessory/editor/tools/tools-slot/permissions/permissionsActive/footer all map to theme slots with pre-batch spacing, radius (`rounded-md` = 8px `--dcf-radius-md`, `rounded-xl` = 14px `--dcf-radius-panel`, `rounded-sm` = 6px `--dcf-radius-sm` resolved through `variables.css`) and colours (AA-safe palette pairs). The `::ng-deep` block was retargeted to the post-B7 DOM (`.dcf-chat-composer`, `[data-testid="chat-composer-input"] textarea:focus-visible`, `[data-action='send'] button`), with dark-palette pairs; dead `--gx-*` aliases and the no-rule `--running` hook were dropped. Minor drift: permissions border is now `border` (1px) vs base `0.5px`, and the card gained a 1px gray border; no behaviour change.
  - `agent-settings-drawer`: root/variants/scrim/header/title/close/body/card/empty all mapped; drawer animation uses `motion-safe:animate-[agent-settings-drawer-in_200ms_ease-out_both]` with keyframes kept in scss (R7); panel omits animation; `prefers-reduced-motion` is preserved by `motion-reduce:animate-none`. Radius (`rounded-lg` = 8px `--dcf-radius-lg`), spacing and state colours preserved.
  - `agent-session-header`: root/leading/row/titleCluster/title/subtitle/status/statusDot/actions/menu mapped 1:1 (including `min-h-[76px]`, border `0.5px`, 28px menu, dot states); `role="status"` now carries explicit `aria-live="polite"`.
  - `agent-sidebar`: root/variants/top/brand/brandSlot/brandCollapsed/brandName/toggle/glyph/newSession/collapsed/region/plugins/plugin/buttons/dots/labels/state/footer mapped; `corner-shape: round` maps to `rounded-full`; disabled opacity replaced by AA palette pairs; focus/transition/reduced-motion preserved. Minor drift: expanded new-session button is `h-9` (36px) vs base `height: 38px`; the implementer report's "38px preserved" line is inaccurate for that one control (all others keep 28/32/36px). Note only — visual verification not possible in this environment.
- **Contrast (Chromium probe loading shipped `core.css` + imports-stripped `variables.css` + `tokens.css`; sRGB resolved through canvas; light, dark on host wrapper and dark on html; `contrast_checker`-equivalent ratio calculation):** all B11 pairs meet WCAG 2.2 AA (4.5:1 text, 3:1 UI) in both themes. Representative light/dark(host) ratios: session root 17.75 / 16.13, subtitle 7.56 / 12.05, status chip 9.36 / 9.96, menu hover 6.87 / 9.96; focus outlines `primary-600` light 17.93 / `primary-300` dark `#868686` on `gray-900` `#101828` = 4.87 (on white 17.93); composer notice 9.36 / 9.96, permissions 10.30 / 12.05, active `primary-700` on `primary-50` 15.67 / dark `primary-200` on `primary-950` 8.94 (html-dark 18.06); drawer root/title 17.75 / 16.13-17.75, card 16.98 / 13.33, empty 7.56 / 12.05; sidebar root/brand 16.98 / 18.30, toggle 7.23 / 13.67, disabled 6.87 / 9.96, plugin state 7.23 / 13.67; status dots UI: running dark `#868686` on `#1e2939` 4.03, error dark `#c26256` on `#1e2939` 3.62 (both >= 3), sidebar dots light 4.70/4.63/10.64 and dark 9.08/7.74/4.96, session idle 4.39/5.64. Note: the implementer report's dark `primary-300` derivation (`#eeeeef`, 15.31) is wrong for component-host dark mode (`--color-*` resolves on `:root`, so dark `primary-300` is `#868686`); the measured pairs still pass. No `primary-400`, `dark:*text-error-400`, `opacity-*` on text, hex/rgb/oklch literal or `prefers-color-scheme` in the four theme maps; no duplicated `aria-live`.
- **ARIA / host-vs-inner / ids:** six native buttons were swapped to `ngx-decaf-button` (`unstyled`, theme class via `className`, `(clickEvent)`); inner-control hooks use `HarnessInnerAriaDirective` (`data-slot` permissions/menu/close/toggle/new-session/plugin-button + plugin title) and library inputs `ariaLabel`/`ariaPressed`/`ariaExpanded`/`ariaControls` forward to the inner control. Specs query the inner `button[data-slot=...]`. Decorative glyphs/dots carry `aria-hidden="true"`. No fixed ids or `for`; sidebar ids derive from `uid`. `new-session` is icon-only when collapsed and has `ariaLabel` but no `title` tooltip (same as base, pre-existing pattern — note only).
- **Specs / selectors:** every `[data-slot="..."]` query in the four specs matches a template `data-slot` or a `harnessInnerAria` `data-slot` value (`permissions`, `menu`, `close`, `new-session`, `plugin-button`, `toggle` are written onto the inner controls). Theme-slot assertions are per-slot `expectTokens`/`expect` checks that fail when a slot binding is removed (no `outerHTML` substring loops). `tests/e2e/**` and `tests/unit` carry no removed B11 hooks; e2e edits are prose-only. Specs under `src/ui` are outside `tsconfig.spec.json` and not runnable here (accepted environment note from B12–B18).
- **Accessibility scanner (`a11y_scanner.py <folder> --format text`):** `agent-composer-shell` 3 (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`), `agent-session-header` 3 (same), `agent-settings-drawer` 4 (same + `heading-missing-h1` on embedded `<h2>`), `agent-sidebar` 2 (`landmark-no-main`, `landmark-no-skip-link`) — all reusable-fragment triage, zero unresolved real Critical/Serious other than the B11-F1 runtime focus failure. `fixing-accessibility`/`baseline-ui` static pass: labels/names, focus-visible, reduced motion, targets >= 24x24, no hover-only actions.
- **Build/typecheck environment:** `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`. `cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.app.json --noEmit` -> 289 `error TS` lines (257 `TS6059` rootDir + 22 `TS2420` + 8 `TS2416` + 1 `TS2654` + 1 `TS2344`); 9 lines name B11 paths and all are the known baseline `TS6059` class (zero non-`TS6059` errors in B11 files). `ng build --configuration development` exits `1`; the only error naming a B11 file is the pre-existing baseline `TS2322 Model<false>` at `agent-settings-drawer.component.html:49` (was `dsw-settings-drawer.component.html:46`). No bundle emitted, so `tokens-css.test.ts` `[C1]`/`[C10]` remain the accepted failures. Visual verification: `not visually verified`.
- **Standards greps:** native-element grep over the four folders = 0; BEM/state/prefix/inline-style/style-binding/selector greps = 0 in class-hook contexts (only the documented attribute-marker directive selector, base file's pre-existing eslint disable comment retained); every folder has `theme.ts`; `data-testid` count 0 at base and 0 at head (never decreased). `git diff --check` clean; `b11-standards.test.ts` 9/9 passes.

## Fixed by the reviewer (documentation-only)

None. No stale JSDoc/TSDoc/README/comment required a separate commit (`agent-*-shell` READMEs describe the converted theme maps, `data-slot` hooks and i18n keys; `variables.css` comment updated; e2e comments updated). The out-of-scope `INVENTORY.md`/`styles/README.md` `dsw-*` drift belongs to TICKET-18-12-2026-03 and was correctly left untouched.

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Frontend typecheck | `cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.app.json --noEmit` | 289 errors; 0 new non-`TS6059` in B11 paths (known baseline classes) |
| Harness-ui Jest | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 18 passed, 19 total; Tests: 2 failed, 182 passed, 184 total` (only accepted `tokens-css` `[C1]`/`[C10]`; `b11-standards` 9/9) |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`; only B11-named error is the baseline `TS2322` `Model<false>` at settings-drawer html:49 |
| ESLint | `./node_modules/.bin/eslint` on changed/new TS/spec/test files | exit 1 only for the pre-existing missing-rule `// eslint-disable-next-line @angular-eslint/directive-selector` at `agent-composer-slot.directive.ts:21` (same as base) |
| Whitespace | `git diff --check d377dee~1 d377dee` | clean (`0`) |
| §7 / native / rename greps | Python/rg equivalents over the four folders and repo-wide stale identifiers | zero unexpected hits; only negative assertions in `b11-standards.test.ts` |
| a11y scanner | `a11y_scanner.py <folder> --format text` per folder | reusable-fragment landmarks/embedded heading triage only |
| Contrast probe | Chromium `core.css` + stripped `variables.css` + `tokens.css`; sRGB via canvas; ratio calculation | all changed pairs pass light and dark (details above) |

## Documented symbols check

Renamed/updated public surface documented in the batch: `IAgentComposerShellTheme`/`agentComposerShellTheme`, `AgentComposerSlotDirective`, `DcfAgentComposerShellComponent` (public `theme`), `IAgentSessionHeaderTheme`/`agentSessionHeaderTheme`, `AgentSessionStatus`, `DcfAgentSessionHeaderComponent`, `IAgentSettingsDrawerTheme`/`agentSettingsDrawerTheme`, `AgentSettingsModel`, `DcfAgentSettingsDrawerComponent`, `IAgentSidebarTheme`/`agentSidebarTheme`, `AgentSidebarPluginState`, `AgentSidebarPluginStatus`, `DcfAgentSidebarComponent`; READMEs for the three documented shells and the two agent READMEs updated. JSDoc on the renamed files matches the new names and contracts (no stale `dsw` docs). `closeButton` JSDoc says focus moves to the inner button — true only after B11-F1 is fixed.

## Token report

`evidence/B11-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
