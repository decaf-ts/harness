# Review J: the tab "CLIs" and the CLI among the usage accounts

Reviewer of track J, clean-context run, read-only on code. Commits reviewed whole with `git show`:
`e0834109`, `5c28b15d`, `08fb901d`, `9fa40edf`, `22f04ded`, `e51b8ac6`, against base `e0834109~1`
(`d18fae8a`). Uncommitted files (IMPLEMENTER/REVIEW letters E–K, usage-accounts letters, voice files)
belong to other agents and were neither read as this delivery nor touched. Nothing was restored,
reset, stashed, cleaned or committed. Skills loaded whole: `code-reviewer` (+ universal,
+ typescript), `harness-settings` (+ model, layout, saving, components), `harness-ui-components`,
`harness-plugin`, `decaf-angular-component`, `decaf-angular-renderer`, `decaf-angular-styling`,
`decaf-angular-testing`, `decaf-code-smells`, `accessibility-audit`. Docs read whole: plan.md (S7,
Changes underneath), checks.md, guide.md (Screen), texts.md, IMPLEMENTER-PROMPT-J.md, REPORT-J.md,
root AGENTS.md, plugins/providers/AGENTS.md, plugins/usage/AGENTS.md.

## Checks proved again (all run at HEAD `05146b22`, which differs from track J only by voice fixes
and docs)

- C51–C57 + profiles, `npm run test:frontend -- '../../../plugins/providers/src/cli/ui/**/*.spec.ts'`:
  `Test Files 1 passed (1)`, `Tests 8 passed (8)` (C51 137→ ok, C52, C53, C54, C55, C56, profiles,
  C57 all ✓). The glob in checks.md (`../../plugins/...`) indeed finds nothing: the runner resolves
  includes from `src/frontend/src`, so one more `../` is needed, as REPORT-J says.
- Each proof would fail if its claim were false: C51 asserts the tab order `[byKey, CLIs, Other
  plugin]` with a slot tab registered at `order: -1000`, that the by-key layout is drawn first, and
  that `cli.list` is never called before the tab opens; C52 asserts name/mark/state in the list, the
  `dcf-width-1-4@m`/`dcf-width-3-4@m` columns and the document order header → form → quota → models
  via `compareDocumentPosition`, plus the three quota rows with `aria-valuenow` 40/10/5; C53 asserts
  the shown helpers equal the JSON catalogs (en and pt, switched at runtime), that the isolated help
  contains "runs without asking"/"roda sem pedir aprovação", that each control is labelled and
  described (`aria-labelledby`/`aria-describedby` resolving to real ids), and that no raw
  `harness.ai.` key leaks into the text; C54 asserts one `PUT` per changed field, a refused save
  showing the server reason with the typed value kept, a retry resending `{ timeLimit: 45 }`, the
  list parsing (quoted `--root "a b"`, `#` off), the secret written back as `!KEY=`, broken lines
  and `1.5` sending no request at all, and the two switches sending `{ isolated: false }` and
  `{ on: false }`; C55 asserts facts, install command from the plugin text, a working copy button
  (clipboard spy), `usage` never called while signed out, and the refresh seeing the new state;
  C56 asserts order, levels badge (present for `large`, absent for `small`), no add/edit/test
  buttons, full-list model patches, ArrowUp reordering, fetch appending `new` and a failed fetch
  showing its reason; C57 scans every source of `cli/ui`: imports restricted to an allowlist of the
  parts AC 49 names, and exactly one `@Component(` — the quota rows.
- C59 server, `env -u CLAUDE_CONFIG_DIR flock …/build.lock npx jest
  tests/integration/server/cli-provider.accounts.test.ts`: `✓ C59 lists the program with the
  accounts (3775 ms)` — `1 passed`. The CLI off is in no list and has no account (`404`), on it is
  `claude-cli`, `kind: "cli"`, with windows, and the fake received no `user` message. Builds were
  current (lib/dist 08:32, after the last code commit of the track; only voice/docs commits are
  newer), so no rebuild was needed.
- Consumers and by-key: `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts'
  './app/pages/settings/plugin-settings.registry.spec.ts' './app/components/main/main.component.spec.ts'`:
  `Test Files 7 passed (7)`, `Tests 142 passed (142)` — matches the report's gate and proves the
  "Por chave" tab unchanged in behaviour.
- Structure: `npx jest tests/unit/structure/settings-layouts.test.ts`: `Tests: 8 passed, 8 total`
  (reads `src/cli/ui/layout` too, finds no theme and no style sheet there).
- Usage unit: `cd plugins/usage && npx jest tests/unit`: `Tests: 8 passed, 8 total` (C59 unit among
  them).
- Typechecks: `npx tsc -p tsconfig.json --noEmit` (root) 0 errors; `npm --prefix plugins/providers
  run typecheck` 0 errors; `npm --prefix plugins/usage run typecheck` 0 errors; `cd src/frontend &&
  npx tsc -p tsconfig.app.json --noEmit` → 0 non-TS6059 errors.
- Lint: `npx eslint` over the 35 changed `.ts` files of the track: clean.
- C58: `not run: the owner walks it` — kept as REPORT-J states; steps recorded there. No browser,
  no screenshot, per the owner decision.

## texts.md vs the JSON files

All 12 rows compared literally in both languages against `plugins/providers/src/ui/i18n/en.json`
and `pt.json` under `harness.ai.cli.help`: every one is an exact match (on, command, isolated, way,
mcpServers, environment, timeLimit, profile, newProfile, token, models, quota). The isolated help
carries the sentence AC 48 asks for in both languages. C53 additionally proves what is shown equals
the catalogs at runtime.

## Cases nobody named (tried)

Run against the real `src/cli/ui/helpers/fields.ts` with `node` (script outside the repo):

- MCP command with quotes: `shell "my prog.exe" -x "p #1"` parses to command
  `["my prog.exe","-x","p #1"]` and `serversText` writes it back byte-identical; the `# web …` line
  round-trips as `enabled: false`.
- Variable values with `=` and `#`: `A=a=b` → value `a=b`; `B=x#y` → value `x#y`; round-trip stable.
- Secret already saved, not typed again: `!KEY=` parses to `{ name, secret: true }` with no value,
  and the overlay keeps no value for a secret — nothing is echoed, kept or sent back. C54 proves
  the screen shows `!KEY=` after the save.
- Broken lines give the first bad line number (`{"line":1}`), blank lines are skipped, and a name
  containing `#` (`A#B=1`) parses and is left to the server to accept or refuse with its reason.

Traced in the implementation (no run, reported as notes of proof, not refusals):

- Two changes of one field before the first answer: both overlay at once; the save queue merges
  waiting values newest-last (`merge: (waiting, next) => ({ ...waiting, ...next })`), and after a
  success the form is not rewritten while `queue.waiting` is non-empty, so typing is never clobbered.
- A failed save followed by a good one: the refused fields stay in `failed` and on screen; a newer
  change deletes its own fields from the refused set; `retry()` resends only what is still refused;
  `settle` shows saved once nothing waits. C54 runs refusal → retry → saved end to end.
- A CLI turned off while its models are being fetched: the answer (or a `409`) lands in the models
  notice as its reason (C56 runs the rejection branch); the quota row re-read is keyed on
  id/installed/signedIn/profile/loaded, and a plain `on` flip neither restarts it nor breaks
  anything (see notes).
- Enter on a button of the profiles: the fix of `22f04ded` moves `(keydown.enter)` to the inner
  field wrap so the button's Enter is its click alone; the spec presses Enter on the button and
  asserts zero calls, then clicks and asserts exactly one.

## "Por chave" is exactly as before

`git diff e0834109~1 HEAD` over `src/ui/components/{list,pane,models}` shows only: the state source
swapped to `PROVIDERS_STATE` (default stays `DcfHarnessProvidersService`), `program?.… ??` fallbacks
that resolve to the same keys when there is no program, the `program` branches that render nothing
by-key, the heading-state guard (`instanceof`) that stops the CLI list from stealing the by-key
refresh button, and the extracted `requestJson` (byte-equal request logic, type-only import back —
no runtime cycle). The layout models are untouched; the pane/menu/test/draft flows are the same
nodes nested in `@if (!state.program)`. The 142 green consumer/by-key tests and the untouched
`ProvidersLayoutModel.spec.ts` are the behaviour proof.

## Secrets and markup

Manual scan of the whole track diff (`git diff e0834109~1 e51b8ac6` over plugins/providers,
plugins/usage, src/frontend, tests): no credential, token, key, connection string, infrastructure
detail or PII. The only token-looking strings are the spec fakes (`'a-token'`, `!KEY=hidden`) and
identifiers; the install command `npm install -g @anthropic-ai/claude-code` is the public documented
command. No secret is drawn (token input is `type="password"`, cleared after save; the view contracts
carry no token and no secret value — `CliProfileUpdateRequest.token` is request-only), none is kept
beyond the typed field state in the page, and none is sent back. No `innerHTML`/`bypassSecurity`
anywhere in the new code; the profile name reaches the confirm modal through `escapeHtml`; every
other string is interpolation or translation. The word `claude` appears in `src/cli/ui` only in the
spec file, which the C64 checker excludes (`.spec.ts` filtered), and the C64-scanned sources stay
clean. `workdocs/ai/project/secret-allowlist.md` does not exist; nothing needed it.

## Quality Gate scripts

`pr_analyzer` (base `e0834109~1`, head `e51b8ac6`): 75 files, +4714/−582, complexity 9/Critical;
report generator verdict `BLOCK`, score 0/100, driven by three "critical" heuristics. Each was
verified by hand and is a false positive: two `hardcoded_secrets` are the fake fixture values of
specs (`'a-token'`, fake-claude fixtures; tests are supposed to hardcode expectations) and the
`sql_concatenation` is template interpolation in `pane.component.html`, nowhere near SQL. The
`csharp_*`/`loose_type` mediums are the repo's established `!`-after-guard and typed-`any` style.
The score is recorded as supporting evidence only; the manual review found no secret and no
injection. Some flagged files (`cli-provider.live.test.ts`, `live.ts`) are track I's, not this
delivery.

## Decisions flagged in REPORT-J, judged against the plan

1. One new component for logins + quota rows — AC 44 puts both in one block, AC 49 allows exactly
   one new part: conforms.
2. State through a directive on the renderer — the plan's own "Changes underneath" asks for a token;
   a directive provides it without a new part: conforms.
3. MCP/variables as one-entry-per-line text areas — IMPLEMENTER-PROMPT-J prescribes exactly this
   when no list control exists (AC 49): conforms.
4. Install command as plugin text — the API has no such field; AC 47 needs a command with a copy
   button: conforms (the text is public documentation, not a secret).
5. Account id = provider id (`claude-cli`) — plan door 1 fixes that id; no user provider can take
   it: conforms.
6. An on-but-unaskable CLI listed (`unavailable`/`unauthorized`) — "Changes underneath" says lists a
   CLI that is on, and the usage rule prefers a reason over silence: conforms.
7. `model` kept on the weekly window though `UsageWindow` does not declare it — AC 12 wants the
   model name; folding it into `kind` would break the documented shape. The declared-field follow-up
   is correctly in "For other tracks": conforms.
8. Four files changed outside the list (providers AGENTS/README, usage AGENTS, usage unit test) —
   repo rules require AGENTS/README/tests with the change; all are inside the reviewed commits and
   flagged: acceptable deviation.
9. Tab list has no hidden state any more — with "Por chave" and "CLIs" there are always two tabs;
   the real invariant (first panel never recreated) stays guarded and tested: conforms.

All nine were decided on the plan's own words, and none hides a gap.

## Findings

No refusing finding. Every check proof above ran green at the head; no secret; no behaviour against
the plan; C58 is the owner's walk, as agreed.

Notes (reported, refusing nothing):

- N1. The i18n keys `harness.ai.cli.mcpPlaceholder` and `harness.ai.cli.environmentPlaceholder` are
  dead: nothing binds a placeholder to the two text areas (the model declares `type: "textarea"`
  with no placeholder). The line format therefore reaches the user only through the error messages
  (`mcpLine`, `variableLine`) — while the flagged decision 3 says "The format is in the placeholder
  only". Either bind the placeholders (the settings item would need the input) or drop the keys and
  fix the decision's wording. Suggested for the owner, not for this delivery to block on.
- N2. The quota rows and model switches of a CLI stay drawn when the switch turns it off; only a
  refresh or another load clears them (the re-read key omits `view.on`). No AC is violated (AC 6 is
  about offering models, server-side, proved by C6/C9 of earlier tracks), and a quota refresh while
  off shows the server's reason. Cosmetic; a one-word addition to the key would do.
- N3. `ProvidersHeadingHandler.state` / `CliHeadingHandler.state` are mutable statics — the pattern
  the by-key screen already used; the list now guards the by-key assignment with `instanceof`, which
  is the fix, and the CLI heading hands its state over when the quota rows draw. Consistent with the
  existing style; no action.
- N4. `PARITY.md` and the root `AGENTS.md` module map still lack the rows for this feature
  (`git log -- PARITY.md`: last touch `f76899cf`; no CLI tab or usage-account row). REPORT-J hands
  the exact text forward under "For other tracks", and REVIEW-E already accepted the same deferral
  for the earlier tracks of this spec. Stands as a tracked deferral, not a refusal.
- N5. The script Quality Gate verdict (BLOCK, 0/100) rests on the three verified false positives
  listed above; nothing behind it survived the manual read.

DOC FIXED: none — no doc comment, README line or JSDoc in the diff is stale or missing (the moved
`request()` documentation landed on `requestJson`; the touched components' READMEs, the pane theme
interface and the module comments were updated in the same commits; the documented symbols of
REPORT-J all carry their JSDoc).

Token report (this reviewer run): not available.

APPROVED
STATUS: DONE
