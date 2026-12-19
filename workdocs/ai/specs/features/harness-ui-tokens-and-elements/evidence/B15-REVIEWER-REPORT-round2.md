# B15 reviewer report — round 2 (incremental, parallel mode)

Reviewer task: `working/harness-ui-b15-reviewer-round2.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c7b-83ca-7070-af61-94c4164ba124`, `truncated: false`, 1,263
chars), read with `memory_read_page`; page id and truncation match the request. The task points at
`working/harness-ui-b10-reviewer-round2.md` (`01a28c73-e674-7860-b047-8b8b1301c6dc`),
`working/harness-ui-b8-reviewer-round2.md` (`01a28c65-a895-72e3-99c8-b5fdeab92374`),
`working/harness-ui-b9-reviewer-round2.md` (`01a28c53-4b99-75d2-bc95-c3b5b67d9eaf`),
`working/harness-ui-b6-reviewer-round2.md` (`01a28c01-ecb5-70f3-b8aa-6ab3f566272d`),
`working/harness-ui-b3-reviewer-round2.md` (`01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`) and
`working/harness-ui-parallel-rules.md` (`01a28c01-beab-7620-ac14-54e13bb337fb`); all read
untruncated.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head at review: `839de59017df64503a1d5b34d297cc8448b352d3`
  (`DECAF-895 fix(ui-harness): batch B15 review round 1`), 15 files, 101 insertions, 52 deletions.
- Judged scope: only `839de59` and the B15 folders (`chat-message`, `chat-message-editor`,
  `chat-reasoning`, `chat-structured-object`, plus the B15 standards test). Other lanes'
  commits/files were not touched or judged.
- Round-1 report: `evidence/B15-REVIEWER-REPORT.md` (F1, F2 blocking; CHANGES REQUESTED).
- Fix report: `evidence/B15-FIX1-IMPLEMENTER-REPORT.md` **does not exist** in the worktree at this
  head. `evidence/B15-FIX1-COMMIT-NOTE.txt` exists and contains `839de59 15 files`. The fix was
  reviewed directly from commit `839de59`; this is a non-blocking process note, not a code finding.
- `git status --short --` on the B15 folders and `b15-standards.test.ts` is empty before and after
  the review.
- Reviewer doc-only fixes: none needed; no commit made by the reviewer.

## Round-1 findings re-checked at `839de59` — both FIXED

### F1 — vacuous state/layout/input assertions: FIXED

Round-1 proof command at this head:

```
$ grep -n "readonly role = input" src/ui/agent/components/chat-message/chat-message.component.ts
69:  readonly role = input<AgentChatRole>('assistant');
$ sed -n '142,155p' src/ui/agent/components/chat-message/theme.ts
  listsUser: 'justify-end',
  state: {
    user: 'flex-row-reverse',
    assistant: '',
    system: '',
    error: '',
    pending: '',
    active: '',
  },
  bodyState: {
    user: `${bodyLayout} border-primary-300 bg-primary-50 dark:border-primary-700 dark:bg-primary-950`,
    system: `${bodyLayout} border-dashed border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800`,
    error: `${bodyLayout} border-error-500 bg-error-50 text-error-900 dark:border-error-400 dark:bg-error-950 dark:text-error-100`,
    pending: 'border-dashed',
```

The duplicated `flex-row`/`block`/`w-full` no-op utilities are gone; the semantic hooks are real:

- `chat-message`: `state` only keeps `user: 'flex-row-reverse'`; the article now binds
  `[attr.data-pending]="pending() ? 'true' : null"` and
  `[attr.data-streaming]="streaming() ? 'true' : null"` beside `data-role` and `aria-busy`
  (`chat-message.component.html:9-11`). Specs assert the attributes (`spec.ts:179-181, 316-336,
  439-456`) and `state.assistant` is asserted empty (`spec.ts:440`).
- `chat-reasoning`: `layout.standalone: ''`; the section binds
  `[attr.data-layout]="inline() ? 'inline' : 'standalone'"`; the spec asserts `data-layout` for both
  modes and `layout.standalone === ''` (`spec.ts:130-141, 204-209`).
- `chat-message-editor`: `input: ''`; spec asserts the `ngx-decaf-text-area[data-slot="input"]`
  host exists and `theme.input === ''` (`spec.ts:402-404`), with the textarea width still supplied
  by library `formFieldTheme.base`.
- `chat-structured-object`: `state.ghost: ''`, `state.committed: ''`; spec asserts the empty
  strings plus the existing `aria-busy="true"` root and `data-state="ghost"` / `"committed"` badge
  (`spec.ts:328-341`). The `data-state` attributes are present in the template (`html:5,12-15,61`).
- Migrated `chat-code-block` selectors in `chat-message.component.spec.ts:271-272, 493` point at
  real hooks in `chat-code-block.component.html:4` and its spec (`data-slot="title"`,
  `data-token="keyword"`, `data-slot="copy"`).
- The acceptance standard test `b15-standards.test.ts` passes 9/9 at this head.

**Mutation proof (F1).** The `src/ui` Angular component specs are not executable in this
repository's base test setup (B1 accepted note; an isolated `ng test` attempt still hits the
baseline app-graph TS errors and the missing `src/assets/core.css`). I therefore mutated each
changed theme slot in place, ran a throwaway assertion harness executing the exact rewritten
assertion expressions from the specs against the mutated theme, then restored every file
(`git status` clean; contents verified identical):

| Mutation | Rewritten assertion result |
| --- | --- |
| `chat-message` `state.assistant: ''` -> `'flex-row'` | FAIL `article.classList.contains('flex-row')` expected `false` (`spec.ts:179-180`); FAIL `theme.state.assistant` expected `''` (`spec.ts:440`) |
| `chat-message` `state.system: ''` -> `'flex-row'` | FAIL role-loop `flex-row` false assertion (`spec.ts:179-180`) |
| `chat-message` `state.error: ''` -> `'flex-row'` | FAIL role-loop `flex-row` false assertion (`spec.ts:179-180`) |
| `chat-reasoning` `layout.standalone: ''` -> `'block'` | FAIL `layout.standalone` expected `''` (`spec.ts:134`) |
| `chat-message-editor` `input: ''` -> `'w-full'` | FAIL `theme.input` expected `''` (`spec.ts:404`) |
| `chat-structured-object` `state.committed: ''` -> `'block'` | FAIL `state.committed` expected `''` (`spec.ts:328`) |
| `chat-structured-object` `state.ghost: ''` -> `'block'` | FAIL `state.ghost` expected `''` (`spec.ts:336`) |

Template-binding checks confirm the rewritten attribute assertions (`data-pending`,
`data-streaming`, `data-layout`, `data-slot="input"`, `data-state`, `aria-busy`) exist in the
templates. Non-blocking note: re-introducing a utility only into `state.pending` or `state.active`
would not fail a dedicated empty-string assertion (their semantic `data-pending`/`data-streaming`
assertions still pass); the values are empty today and documented.

### F2 — `chat-structured-object` dark `primary-400` pairs: FIXED

Round-1 proof command at this head:

```
$ grep -n "emptyIcon\|stateLabelGhost" src/ui/agent/components/chat-structured-object/theme.ts
23: * @property {string} emptyIcon - Empty-state icon classes (primary accent).
45: * @property {string} stateLabelGhost - State badge classes while the value streams.
60:  readonly emptyIcon: string;
80:    readonly stateLabelGhost: string;
104:  emptyIcon: 'shrink-0 text-primary-600 dark:text-primary-300',
127:    stateLabelGhost:
```

`stateLabelGhost` now reads
`'border-primary-600 text-primary-700 dark:border-primary-300 dark:text-primary-300'`.
Resolved palette (Chromium, compiled B15 utilities + `variables.css` + `tokens.css`):
`dark:text-primary-300` / `dark:border-primary-300` -> `#868686`; structured-object dark surface
`dark:bg-gray-900` -> `#101828`.

```
$ python3 .../contrast_checker.py '#5a5a5a' '#101828' --json     # old primary-400 pair
"ratio": 2.57
"level": "AA Normal Text", "required": 4.5, "pass": false
"level": "AA UI Components", "required": 3.0, "pass": false

$ python3 .../contrast_checker.py '#868686' '#101828' --json     # new primary-300 pair
"ratio": 4.87
"level": "AA Normal Text", "required": 4.5, "pass": true
"level": "AA UI Components", "required": 3.0, "pass": true
```

Both fixed pairs pass at 4.87 in dark: `emptyIcon` text and `state.stateLabelGhost` text and
border. Grep over all eight B15 `theme.ts` files for `primary-400` (and
`dark:[a-z:-]*primary-400`): **zero matches**. The B15 standards test's new AA-safe test ("keeps
dark primary accents on the AA-safe primary-300 step across every B15 theme") passes.

## Contrast recomputation over all B15 theme files

Method: compiled Tailwind utilities for the eight B15 folders with the shared
`tailwind.theme.css` + dark variant, loaded the compiled CSS with
`src/ui/harness/styles/variables.css` and `tokens.css` in Chromium (Playwright), resolved every
text/bg/border/outline colour utility per light/dark mode and computed WCAG ratios against the
component/parent surfaces (301 pair-modes):

- **205 text pairs: 0 failures.**
- **20 outline (focus-visible) pairs: 0 failures.**
- **4 progress fill-vs-track pairs: 0 failures.**
- **72 border pairs: 36 below 3:1 UI, all pre-existing decorative/component borders unchanged by
  `839de59`** (`chat-message` body/part/avatar/attachment borders, `chat-message-editor` cancel
  border, `chat-notification` action border, `chat-progress` root border, `chat-structured-object`
  root/header/history/stateLabel borders, `chat-nested-agent` waiting border). None is on a line
  changed by the fix commit; the changed `stateLabelGhost` border now passes 4.87.

## Known defect classes — no new defect introduced

- **AA contrast:** no new failing pair; F2 pairs pass 4.87; no `primary-400` left in B15 themes.
- **ARIA/data hooks:** new `data-pending`/`data-streaming` are on the native `<article>`;
  `data-layout` is on the native `<section>`; no ARIA state was moved to a library host and no
  duplicate `aria-live` was added.
- **Stale selectors:** remaining `dcf-chat-code-block__*` hooks in the B15 spec were migrated to
  `data-slot`/`data-token`; grep returns zero old B15 hooks across `src/ui/agent/components` and
  `tests/`.
- **Dropped rules:** `chat-reasoning` standalone still gets `block` from `theme.root`; editor
  textarea still gets `w-full` from `formFieldTheme.base`; structured badge keeps `inline-flex`;
  message state layout is preserved by the existing flex-column root. No visual rule lost.
- **Stale docs:** JSDoc and READMEs updated in the same commit for `chat-message` state,
  `chat-reasoning` layout, `chat-message-editor` input and `chat-structured-object`
  ghost/committed; matches code.
- **Docs-only reviewer fixes:** none.

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B15 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b15-standards" --runInBand --verbose` | `Tests: 9 passed, 9 total` |
| All harness-ui suites | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 152 passed, 154 total`; failures only accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 43 `ERROR` blocks (accepted environment drift); 0 lines mention B15 component paths |
| Scoped eslint | `./node_modules/.bin/eslint` on the 15 changed files | 2 pre-existing errors only (`chat-message-editor.component.spec.ts:109,291` unused `terminalEnvelope`/`options`); same as round 1 |
| Whitespace | `git diff --check 839de59~1 839de59` | `CHECK_EXIT=0` |
| Removed-hook grep | `dcf-chat-{message,message-editor,nested-agent,notification,progress,reasoning,reference-text,structured-object}(__|--)` in `src/ui/agent/components` and `tests/` | zero matches |
| Contrast probe | Chromium-resolved 301 pair-modes across all B15 themes | 0 text/outline/fill failures; 36 pre-existing decorative border pairs unchanged; F2 4.87 |

Build emits no bundle in this environment; visual verification remains `not visually verified`.
Token report: reviewer counts not available (delegate harness exposes no token usage).

VERDICT: APPROVED
STATUS: DONE
