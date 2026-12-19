# B15 reviewer report

Reviewer task: `working/harness-ui-b15-reviewer.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c6b-310f-7a90-b26a-dfe4a8014fa0`, `truncated: false`, 1,816
chars). Its substitutions point at `working/harness-ui-b8-reviewer.md` ->
`working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` ->
`working/harness-ui-b3-reviewer.md` and `working/harness-ui-parallel-rules.md` (all read with
`memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `7c58a0f6330d80762c8445be324528aecfaea2c3`
  (`DECAF-895 refactor(ui-harness): batch B15 decaf standards`), 43 files, 950 insertions, 403
  deletions.
- Scope judged: the eight B15 folders (`chat-message`, `chat-message-editor`,
  `chat-nested-agent`, `chat-notification`, `chat-progress`, `chat-reasoning`,
  `chat-reference-text`, `chat-structured-object`), the allowed selector migration in
  `agent-chat.component.spec.ts`, `tests/unit/frontend/harness-ui/b15-standards.test.ts` and
  `evidence/B15-IMPLEMENTER-REPORT.md`.
- `git show --name-only --format= 7c58a0f` matches the report file list; no `.scss`, `REPORT.md`,
  `tokens.css`, `variables.css` or `angular.json` path is in the commit.
- Other lanes' uncommitted work is present in the tree: `chat-message.component.spec.ts` has an
  uncommitted selector migration for `chat-code-block` (B14 lane), and `agent-chat`/`chat-code-block`
  and other folders have uncommitted files. Those were not edited, staged or judged; B15 files
  judged at `7c58a0f` (our doc-fix commit `52607e5` touches comments/README only).
- Reviewer doc-only fixes: commit `52607e5` (three files, listed below as "fixed by the reviewer").

## Blocking findings

### F1 — No-op duplicated utilities make the migrated state/layout/input spec assertions vacuous (R8)

`chatMessageTheme.state` now sets every role except `user` to the same utility `flex-row`
(`src/ui/agent/components/chat-message/theme.ts:142-149`), while the component default role is
`assistant` (`src/ui/agent/components/chat-message/chat-message.component.ts:69`):

```
$ grep -n "readonly role = input" src/ui/agent/components/chat-message/chat-message.component.ts
69:  readonly role = input<AgentChatRole>('assistant');
$ sed -n '142,149p' src/ui/agent/components/chat-message/theme.ts
  state: {
    user: 'flex-row-reverse',
    assistant: 'flex-row',
    system: 'flex-row',
    error: 'flex-row',
    pending: 'flex-row',
    active: 'flex-row',
  },
```

Every assertion that checked the old per-state hooks through `theme.state[...]` now checks
`flex-row`, which is already present on a default assistant message from `state.assistant`:

- `chat-message.component.spec.ts:179`: `article.classList.contains(chatMessageTheme.state[role].split(' ')[0])`
  cannot distinguish `assistant` / `system` / `error` (all `flex-row`), so it passes even if the
  template stops applying `theme.state[role()]`.
- `chat-message.component.spec.ts:318`: `chatMessageTheme.state.active.split(' ')[0]` is
  `flex-row`, already present from `state.assistant`; the streaming assertion passes with
  `streaming: false`.
- `chat-message.component.spec.ts:328`: same for `state.pending` on a default assistant message.
- `chat-message.component.spec.ts:447,452`: `expectSlotRendered(pending, state.pending)` and
  `expectSlotRendered(active, state.active)` find the article carrying `flex-row` from
  `state.assistant`, so neither proves the pending/active state class was applied.

The same pattern exists in two other converted specs:

- `chat-reasoning.component.spec.ts:133`: `standaloneRoot` contains
  `chatReasoningTheme.layout.standalone.split(' ')[0]` (`block`), but `chatReasoningTheme.root`
  already contains `block` (`theme.ts:15`), so the positive assertion is vacuous (the negative
  `not.toContain('inline-block')` still catches one direction).
- `chat-message-editor.component.spec.ts:402`:
  `textareaOf(f).classList.contains(chatMessageEditorTheme.input.split(' ')[0])` checks `w-full`,
  which the library `formFieldTheme.base` already puts on every textarea
  (`node_modules/@decaf-ts/for-angular/dist/lib/fesm2022/decaf-ts-for-angular.mjs:17939`), so the
  assertion does not prove `theme.input` is bound.

The base assertions proved the state/layout hooks (`dcf-chat-message--streaming`,
`dcf-chat-message--pending`, `--system`, `--error`, `dcf-chat-reasoning--standalone`); the
converted assertions no longer fail when the state is not applied. R8: "never weaken a test claim".

**Required output:** give each state/layout/input slot a distinguishing utility or expose and
assert a semantic attribute (for example `data-streaming`, `aria-busy`, `data-role`, `data-layout`,
or a `data-slot` value) so each spec assertion fails if the template stops applying that specific
state/layout/input slot. If a slot is genuinely empty (no visual effect), remove the no-op utility
string and assert the semantic attribute instead of keeping `flex-row`/`block`/`w-full` duplicates.

### F2 — `chat-structured-object` still carries an AA-failing `dark:...primary-400` pair in two edited theme lines

The batch edited both lines while removing the BEM hooks, keeping `dark:text-primary-400` and
`dark:border-primary-400` unchanged:

```
$ grep -n "emptyIcon\|stateLabelGhost" src/ui/agent/components/chat-structured-object/theme.ts
102:  emptyIcon: 'shrink-0 text-primary-600 dark:text-primary-400',
125:    stateLabelGhost:
126:      'border-primary-600 text-primary-700 dark:border-primary-400 dark:text-primary-300',
```

Resolved palette in Chromium (shipped `core.css` + `variables.css` + `tokens.css`):
`dark:text-primary-400` / `dark:border-primary-400` resolve to `#5a5a5a` (oklch 0.467998);
the structured-object dark surface `dark:bg-gray-900` resolves to `#101828`.

```
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#5a5a5a' '#101828' --json
"ratio": 2.57
"level": "AA Normal Text", "required": 4.5, "pass": false
"level": "AA UI Components", "required": 3.0, "pass": false
```

This fails R9's text/icon 4.5:1 (and even 3:1 UI) in dark for the empty-state info icon (2.57) and
the ghost state-badge border (2.57). The report's claim `chat-structured-object: existing text
pairs verified AA ... no colour change needed` does not hold for these two pairs; both lines were
rewritten in `7c58a0f`, copying the failing pair into the converted map ("the change copies it").
The AA-safe sibling step already used by the same file is `primary-300` (`#868686` on `#101828`):

```
$ python3 .../contrast_checker.py '#868686' '#101828' --json
"ratio": 4.87
"level": "AA Normal Text", "required": 4.5, "pass": true
"level": "AA UI Components", "required": 3.0, "pass": true
```

**Required output:** move both dark pairs to an AA-safe step (for example
`emptyIcon: '... dark:text-primary-300'` and `stateLabelGhost: '... dark:border-primary-300 ...'`),
or another palette pair that passes 4.5:1 text/icon and 3:1 UI against `dark:bg-gray-900`, and
extend the B15 standards test with the same pair check.

## Fixed by the reviewer (documentation-only)

Committed in `52607e5` (`DECAF-895 docs(ui-harness): batch B15 review doc fixes`) with the
exact-pathspec method, three files only:

1. `src/ui/agent/components/chat-reference-text/theme.ts:14-17` — interface `@summary` still said
   "Every slot is a plain Tailwind class string with a stable `dcf-` hook"; corrected to say only
   the root carries the stable `dcf-chat-reference-text` hook and structure is exposed through
   `data-slot` attributes.
2. `src/ui/agent/components/chat-structured-object/theme.ts:12-17` — the same stale "stable
   `dcf-` hook" summary corrected to the `dcf-chat-structured-object` root plus `data-slot`.
3. `src/ui/agent/components/chat-notification/README.md:46` — removed the false claim that "each
   border colour carries its `dark:` pair" (only `error` has one; `info`/`success`/`warning` keep
   single palette tokens that pass AA UI contrast on both card surfaces, verified below).

## Notes (non-blocking)

- **Notification severity borders lack `dark:` pairs for three of four entries** (`theme.ts:16-20`:
  `info: 'border-info'`, `success: 'border-success-500'`, `warning: 'border-warning-500'`; only
  `error` has `dark:border-error-400`). Values are unchanged from base and pass AA UI contrast in
  dark against `dark:bg-gray-900` (`info #2563eb` 3.43, `success #16a34a` 5.38, `warning #c2412d`
  3.45; light on white all pass). Per the B8 precedent this is pre-existing single-token debt, not
  newly introduced; adding dark steps (where a palette scale exists) would satisfy R3 strictly.
- **`chat-structured-object` `state.committed: 'block'` is appended to `stateLabel` which already
  has `inline-flex`** (`theme.ts:125` / template `stateLabel + ... + state.committed`). The
  compiled order in `core.css` puts `.inline-flex` after `.block` (byte offsets 17616 > 17389), so
  the computed display stays `inline-flex`; no visual regression found, but this is a competing
  utility like the `flex-row` entries in F1. `state.ghost: 'block'` on the section is likewise a
  no-op (`section` is block by default). Recommend semantic attributes or distinct tokens.
- **Pre-existing borders below 3:1 UI** (unchanged base values, decorative/component outlines):
  `chat-nested-agent` waiting `border-gray-200` on white 1.24 / `dark:border-gray-700` on
  `dark:bg-gray-900` 1.72; `chat-notification` action `border-gray-300` on white 1.47 /
  `dark:border-gray-600` on `dark:bg-gray-900` 2.35; `chat-structured-object` `stateLabel` border
  `gray-300`/`dark:gray-700` and history separators. Not introduced by B15; text labels identify
  the controls.
- **Hover/focus pairs:** `chat-structured-object` history hover background (`hover:bg-gray-50` /
  `dark:hover:bg-gray-800`) keeps gray-900 / gray-100 text (contrast passes); focus outlines resolve
  to `primary-600` light (#0c0c0c) and `primary-300` dark (#868686 on #101828 4.87, UI pass);
  progress fills/borders, reference chip borders and nested status borders were separately
  recalculated and pass (matrix below).
- **ARIA/data hooks:** every `aria-label`/`aria-expanded`/`aria-controls` used on
  `ngx-decaf-button` is forwarded through the library's `ariaLabel`/`ariaExpanded`/`ariaControls`
  or `aria-label` attribute input onto the inner `<button>` (verified in the installed for-angular
  build, lines 15902-15920 and 15760); specs query the inner button. `data-slot`/`data-action`
  test hooks sit on library hosts by the B7/B8 pattern; no ARIA state remains only on a host.
  One `aria-live` per element; `aria-live="assertive"` on `role="alert"` matches the accepted
  precedent in B6/B8/B9.
- **`chat-message-editor` theme input `w-full`** duplicates `formFieldTheme.base`'s `w-full`
  (no visual change); see F1 for its vacuous spec assertion.
- **Build environment:** `ng build --configuration development` at this head exits 1 with 50
  `ERROR` blocks (vs the implementer's 64; other lanes' uncommitted files / for-angular dist
  drift); grep for the eight B15 component paths in the build log returns 0 matches. No bundle
  emitted, so `tokens-css.test.ts` `[C1]`/`[C10]` remain the accepted failing baseline. Visual
  verification: `not visually verified`.
- **Scoped eslint:** 4 pre-existing findings on B15 files (`terminalEnvelope`/`options` unused in
  `chat-message-editor.component.spec.ts:109,291`; missing `@angular-eslint/no-output-native`
  rule definition in `chat-message-editor.component.ts:62` and
  `chat-reasoning.component.ts:58`). `agent-chat.component.spec.ts` currently fails to parse at
  line 895 because of another lane's uncommitted edit; the committed version at `7c58a0f` did not
  introduce that parse error.
- **Token report:** `evidence/B15-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not
  available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer
  tokens: `not available`.

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B15 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b15-standards" --runInBand --verbose` | `Tests: 8 passed, 8 total` |
| All harness-ui unit suites | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 13 passed, 14 total; Tests: 2 failed, 135 passed, 137 total`; failures only accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 50 `ERROR` blocks (environment drift; 0 mention B15 paths) |
| Scoped eslint | `./node_modules/.bin/eslint` on B15 source/test files excluding other-lane `agent-chat.spec.ts` | 4 pre-existing errors listed above |
| Whitespace | `git diff --check 7c58a0f~1 7c58a0f` | `CHECK_EXIT=0` |
| §7 greps (grep -P; this rg build has no PCRE2) | BEM `__`/`--`, state `is-/has-`, `ct|pe|dsw|dsl|dcfh-`, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf` selectors, missing `theme.ts`, native elements | all zero matches; all eight folders have `theme.ts`; all components use `@Dynamic()`, `ngx-decaf-*` selector, `templateUrl`, `styleUrl`; the 8 standards test assertions pass |
| Removed-hook grep | `grep -rn` for `dcf-chat-{message,message-editor,nested-agent,notification,progress,reasoning,reference-text,structured-object}(__|--)` across `src/ tests/ plugins/` (`.ts/.html/.scss/.css/.json`) | zero matches; only `evidence/STANDARDS.md` and the implementer report mention them in prose |
| a11y scanner | `a11y_scanner.py <folder> --format text` per folder | chat-message 3, message-editor 3, nested-agent 3, notification 3, progress 3, reasoning 3, reference-text 3, structured-object 4; only reusable-fragment landmarks (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav` line 1) and `heading-missing-h1` on `chat-structured-object.component.html:8` (`<h3>` inside the message panel) — triage matches report; no real finding |
| Contrast probe | Chromium page (shipped `core.css` + `variables.css` + `tokens.css`) resolved 312 pair-modes across all B15 themes | 0 failures on newly changed text pairs; F2 two `dark:...primary-400` pairs fail 2.57; 4 pre-existing decorative borders and 2 hover/focus selectors (verified separately) are the only other rows below threshold |

### Contrast matrix highlights (all resolved through Chromium, light / dark)

- `chat-message` changed text: avatar neutral-600 on neutral-100, role/time/tool-summary/attachment-meta
  neutral-600 on white/primary-50/neutral-50/error-50 and dark neutral-400 on
  neutral-900/primary-950/neutral-800/error-950 pass AA; streaming and tool states
  success-700/error-700/warning-600 and dark success-400/error-300/warning-400 pass on every body
  surface; permanent `toolJson` neutral-100 on neutral-950 passes both palettes. All pass.
- `chat-message-editor`: save white on primary-600/500, cancel gray-700 on white / gray-200 on
  gray-800, error danger-shade on light / danger-tint dark — all pass; focus outline pairs pass.
- `chat-nested-agent`: all five status surfaces and text pairs pass in both palettes (running
  gray-700/300, success-700/400, error-900/100, warning-900/100, waiting gray-700/300); muted
  neutral-600/400, borders, error block and caret pass. Only pre-existing waiting border noted.
- `chat-notification`: title/message/action/close pairs pass both palettes; error border passes
  UI in both; other severity borders pass UI in dark (contrast_checker: info 3.43, success 5.38,
  warning 3.45) and light on white; action border pre-existing note.
- `chat-progress`: label/percent/message/icon/doneIcon pass both palettes; track border, both
  fills and icon borders pass UI in both palettes.
- `chat-reasoning`: meta, streaming, title, root text, content rule and dark focus outline pass
  both palettes on light/dark surfaces; layout tokens are the F1 issue only.
- `chat-reference-text`: chip text, file/folder/skill text and borders pass both palettes.
- `chat-structured-object`: root/stateLabel/empty/emptyTitle/key/rowsGhost/container/history
  text pairs pass; ghost state label text primary-700/300 passes; **emptyIcon dark
  primary-400 and stateLabelGhost dark border primary-400 fail 2.57 (F2)**; history hover/focus
  pairs pass.

## Documented symbols check

Changed/added public members and their docs: `IChatMessageTheme` / `chatMessageTheme` (state,
bodyState, streaming, toolState, toolSummary/attachmentMeta/role/time/avatar colours),
`IChatMessageEditorTheme` / `chatMessageEditorTheme`, `IChatNestedAgentTheme` /
`chatNestedAgentTheme` (removed dead `streaming` slot; status map docs match template),
`IChatNotificationTheme` / `chatNotificationTheme`, `IChatProgressTheme` / `chatProgressTheme`,
`IChatReasoningTheme` / `chatReasoningTheme` (removed dead `open` slot; layout docs),
`IChatReferenceTextTheme` / `chatReferenceTextTheme`, `IChatStructuredObjectTheme` /
`chatStructuredObjectTheme` (state descriptions updated), public `theme` members of the eight
components, and the eight READMEs. All public signatures unchanged except the two dead theme
slots flagged by the implementer (no consumer reads them; repo grep confirms). Remaining stale
JSDoc/README claims were fixed by the reviewer in `52607e5` (three files above); after that
commit the documented symbols match the templates.

## Accessibility skill rerun

- `a11y_scanner.py` per folder: counts above; only reusable-fragment landmarks (`landmark-no-main`,
  `landmark-no-skip-link`, `landmark-no-nav`, line 1) triaged as app-shell checks, plus
  `heading-missing-h1` on the embedded `chat-structured-object` panel (`<h3>` line 8) — no real
  Critical/Serious finding.
- `contrast_checker.py` + Chromium-resolved palette probe: F2 is the only real AA failure in
  changed lines; all other changed pairs pass.
- Boosters `fixing-accessibility` and `baseline-ui`: static review — accessible names on all
  controls, labels/for on the editor textarea, focus visible outlines with dark pairs, no
  hover-only action added, reduced motion preserved, no gradient/glow; targets are >=24px.
  `improve-ui` read-only reference only. `fixing-motion-performance` not needed (no motion
  change except preserving existing `motion-reduce`).

VERDICT: CHANGES REQUESTED
STATUS: DONE
