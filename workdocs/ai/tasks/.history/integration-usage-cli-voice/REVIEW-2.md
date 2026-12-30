# REVIEW-2 — second merge of `refactoring`, documents and clean-up

- Reviewer: skt-reviewer (clean context), 2026-12-23, ~10:55–11:05.
- Range: `db8ead72..ba368407` only (all before was approved). Head `ba368407`, tree clean, no uncommitted files.
- Method: read-only. No suite, build or typecheck run by the reviewer (task rule); suite evidence read from the
  implementer's logs in `/tmp/claude-1000/s/125786440501/scratchpad/integration2/`. Both merges re-read with
  `git show --remerge-diff`. Loaded: root `AGENTS.md`, `harness-settings`, `harness-ui-components`,
  `harness-plugin` skills, `code-reviewer` skill (universal + typescript rules).

## Findings (refusing)

### F1 — Major: the frontend suite is red at the head, two failures in this range's own spec

Proof at the head: implementer's `npm run test:frontend` log `frontend.log` (run started 10:44:20, after the
head commit `ba368407` at 10:43:21; tree unchanged since, `git status` clean): `6 failed | 3882 passed (3888)`,
`3 errors`, exit 1. Both causes are also provable statically at the head:

1. `plugins/providers/src/cli/ui/layout/CliLayoutModel.spec.ts:352` (check C56, "the models behave as the ones
   by key") queries `[data-model="small"] [data-handle] button` and dispatches a keydown on it. `6be96426`
   removed the reordering ("the models are no longer reordered on screen"): no `data-handle` is rendered
   anymore anywhere under `plugins/providers/src/{ui,cli/ui}` (grep over the head: the only hit is the spec's
   own line). The selector returns `null` → `TypeError: Cannot read properties of null (reading
   'dispatchEvent')`, exactly the logged failure. The commit message says C56 "still asks for it and waits for
   the owner" — but a committed spec that fails is not a walk left open, and
   `workdocs/ai/specs/features/claude-cli-provider/proofs.md:69` records C56 as `pass`, which is false at the
   head. Fix: update C56 to the decided behaviour (no reorder; drop lines 352–360) or restore the behaviour —
   one of the two, in this delivery, and re-run the spec; then correct the proofs.md row.
2. `plugins/providers/src/cli/ui/layout/CliLayoutModel.spec.ts:431` (check C57, "reuses the parts that exist")
   expects the named imports from `@decaf-ts/harness-core/ui` in `src/cli/ui` to equal exactly
   `['DcfHarnessSettingsItemComponent', 'DcfHarnessSettingsSaveQueueService', 'withinLimit']`. `6be96426`
   added `harnessSettingsCardSurfaceClass` to that import (`plugins/providers/src/cli/ui/layout/CliLayoutModel.ts:12`),
   so the equality fails. Fix: add the name to the expected list (it is a wanted import).

The other 4 failures of that log (`harness-path-input` C1/C40/C27, `chat-message-editor`) are **not** part of
this finding: the implementer's own run of the same 4 files on a copy of the base (`old-fe.log`, tree at
`/tmp/.../integration2/old`) reproduces identical errors, so they exist before `db8ead72` and are a note
(N1), not a refusal.

## Notes (do not refuse)

- **N1 — pre-existing frontend failures.** `src/ui/harness/path-input/harness-path-input.component.spec.ts`
  C1 (`:182`), C40 (`:645`), C27 (`:858`) and
  `src/ui/agent/components/chat-message-editor/chat-message-editor.component.spec.ts` ("renders library
  components for every control and state", expected 3 controls, got 2) fail on the base identically to the
  head (`old-fe.log` vs `frontend.log`). The range touches the path-input spec only in its colour-token
  filter, not in these cases. Out of scope: deserves its own BUG-*.md (path-input: the clear button the
  tests click is not in the DOM; chat-message-editor: a control was removed without the spec following).
- **N2 — script false positives, disproven.** The `code-reviewer` `pr_analyzer` flags two "critical" risks:
  SQL concatenation in `plugins/commands/src/ui/components/list/list.component.html` (an Angular template;
  no SQL anywhere) and a hardcoded secret in
  `src/ui/agent/components/harness-command-claim-chip/theme.ts:8` (`readonly token: string` — a claim-chip
  label field plus Tailwind classes; no credential). Both manually disproven. My own scan of the whole diff
  for credential/token/key/connection-string patterns: clean. No `environment.ts` in the range. Commit
  format complaints lose to the project rule (`DECAF-895 <summary>`, `workdocs/ai/project/instructions.md`);
  no AI attribution line in any of the 7 messages.
- **N3 — Quality Gate scores.** `code_quality_checker`: `plugins/providers/src/ui` A (96.0, 30 files),
  `plugins/core/src/ui` A (98.3, 40 files); no high/critical structural issue. Combined script verdict BLOCK
  (25/100) rests solely on the two false positives of N2; the manual review rules.
- **N4 — merges lose nothing (`--remerge-diff`).** `04f6b4f4`: keeps `src/ui/harness/usage/theme.ts` deleted
  (its screens live in `plugins/usage/src/ui`; `tests/unit/structure/usage-plugin-structure.test.ts:69`
  asserts the folder stays gone), carries the brand-purple focus and the `--dcf-font-size`-relative size of
  `1510e73d` into the usage, CLI and providers screens, drops the conversation font size from the workspace
  chat while keeping the microphone seat (`micSeat`/`micSeatInputs` remain,
  `harness-workspace-chat/harness-workspace-chat.component.ts:246-255`; the slot stays declared in
  `plugins/workspaces/src/ui/slots.ts:59` and `plugins/voice/src/ui/panels.ts`). `6be96426`: resolves
  `models.component.html` to the required behaviour — set as default, test, edit and delete all inside
  `@if (!state.program)` (final file lines 76–130), switch kept for every row; keeps the
  `--dcf-font-size` `id` slot and drops `handle` from the theme; takes the stricter regexes of the
  layout-styles test; guards the default-reading `effect` with `!this.state.program`
  (`models.component.ts:202` — safe: `PROVIDERS_STATE` is a per-tab instance provided by the CLI directive,
  `plugins/providers/src/cli/ui/directives/cli.directive.ts:19`, constant for the component's life, and the
  constructor is an injection context).
- **N5 — new rules followed in the three areas.** Every `var(--dcf-harness-*)` used in `plugins/usage/src/ui`,
  `plugins/providers/src/cli/ui`, `plugins/voice/src/ui` is defined in `tokens.css`/`variables.css`
  (cross-check: zero undefined); no fixed `text-[NNpx]` remains in the three areas (the 13px slots now read
  `text-[length:calc(var(--dcf-font-size)*13/14)]`); both framed settings layouts take the card surface
  (`harnessSettingsCardSurfaceClass` at `ProvidersLayoutModel.ts:183` and `CliLayoutModel.ts:162`), matching
  `global.scss:150` painting `dcf-card` once. The remaining `--dcf-harness-color-brand-logo` in
  `tokens.css:64,266` is the alias the TOKEN-MAP kept until plugins/providers renamed: this range renamed
  those uses, so the alias has no reader anymore — candidate for the next clean-up (TOKEN-MAP.md:186).
- **N6 — structure test and settings layouts.** `tests/unit/structure/settings-layouts.test.ts` changes only
  the PENDING list: `commands, skills, hooks` → `commands` (skills and hooks converted in `12cf0e64`;
  nothing added). No approved check loosened anywhere: b9/b12 expectations updated to the new size-token
  form, b17/b18 exclude `text-[length:...]` from the colour check (sizes are not colours), a new
  `font-size-css.test.ts` validates the `--dcf-font-size` cascade, `required-fields.test.ts` gains
  `wideFontSize` plus an old-row migration test, `tokens-css.test.ts` retargets the trimmed set and refuses
  classes that read deleted variables.
- **N7 — clean-up `ba368407` removes only dead things.** `resetForOsModule`, `VOICE_ENGINE_IDS`,
  `chatFontSize`, the models `handle` slot and the i18n keys `mcpPlaceholder`/`environmentPlaceholder` have
  zero remaining references (grep over `src`, `plugins`, `tests`). The README key counts (155/17) match the
  removal of the two `harness.ai.usage.*.` prefixes. The `getDefault` transport added to the two spec mocks
  answers the new default reading of the models component.
- **N8 — documents and skills say what the code does.** Verified against sources: `settings.providers.tab`
  declared by `plugins/providers/src/ui/slots.ts:10` and asked by `plugins/usage/src/ui/panels.ts`;
  `ProvidersTabsLayoutModel` exists and is what `plugins/providers/src/ui/plugin.ts:22` gives;
  `DcfHarnessSettingsRowsComponent` (`ngx-decaf-harness-settings-rows`), `harnessSettingsHeading`,
  `bindSettingsFilter` and `nameRefreshButton` exist in `plugins/core/src/ui`; `withDefaults` is a protected
  member of the `HarnessPlugin` base (`plugins/core/src/ui/plugin/plugin.ts:82`), used by
  `plugins/voice/src/ui/plugin.ts:26` as the saving reference says; the focus-colour rule of
  `harness-ui-components` (`brand-primary` on keyboard focus, grey `alias-border-focus` on fields) matches
  the code. No `decaf-*` skill changed. `static ownCard` (`ProvidersLayoutModel.ts:159`) matches the
  components reference. Bug BUG-23-12-2026-04 resolved per its own ticket: the switch-height case was
  replaced by the checkbox-corner check (`global.scss:152-154` holds the rule it asserts).
- **N9 — commits.** All 7 messages start `DECAF-895`; bodies only on the two merges, matching what they did;
  no `Co-Authored-By`/byline, no `environment.ts`, no secret (see N2).

## DECISION FLAGGED FOR REVIEW

DECISION FLAGGED FOR REVIEW: refusing the delivery over C56 (`CliLayoutModel.spec.ts:352` failing at the
head) vs approving it as a walk "waiting for the owner" as the merge message frames it — a committed spec
that fails, with `proofs.md` recording `pass`, is a red suite and false evidence, not an open question; the
owner still decides the reorder question itself, but the tree must land with the spec agreeing with the
shipped behaviour.

## Verdict

CHANGES REQUESTED

F1 is the only refusing finding: update C56/C57 in `plugins/providers/src/cli/ui/layout/CliLayoutModel.spec.ts`
(and the `proofs.md` rows) so the frontend suite is green at the head, then this range is approvable — every
other check of the task passed on read evidence.

Token report: not available (this harness exposes no token counts for the run).

STATUS: DONE
