# Review E - batch E and the whole delivery

**APPROVED**

Head `32bbe82a`, base `4c8f1a73`, batch E `883ef0f7..32bbe82a`. No failing run at this head and no bug a user would
meet. The findings below are notes, but finding 1 must be fixed before anything in `UNUSED.md` is deleted.

The look was not seen in a browser: the owner checks it.

No sensitive data found in the diff (manual scan). The 12 "critical" items of the quality scripts (score 0/100) are
string matches on theme slots named `token`, test fixtures and template text: false positives.

## Runs

| Run | Result |
| --- | --- |
| three `tsc` of the `Build:` line | exit 0 |
| `eslint` of the `Build:` line with `plugins/chat` | 0 errors, 1 old warning (`src/ui/gen-ui/schedule-data.ts`) |
| `npm run test:frontend` | 3940 passed, 4 failed, 3 errors: the baseline |
| jest `tests/unit/(structure\|frontend\|ui)/` | 507 passed, 1 failed: baseline `usage plugin structure > C48` |
| jest `tests/unit/plugins/gen-ui/` | 155 passed |
| jest `tests/integration/server/chat-plugin.test.ts` (in process, on the existing `lib` and `dist`) | 3 passed |

## Rehearsal of `UNUSED.md`

Done in a clone outside the repository. All seven steps were applied **at once**, not one commit per step. The order
itself was checked from the import graph: every importer leaves in the same step or in an earlier one.

After the deletion and the listed edits: the three `tsc` pass; the frontend suite has only the 3 `path-input`
baseline failures (the fourth leaves with `chat-message-editor`); the jest run fails on `C48` (baseline), on 7
assertions of `b14`, `b15` and `b16` that read deleted files (covered by the rule "remove the assertions that read
it"; I did not edit them and re-run), and on finding 1.

Nothing on the list is used by a screen: the build and the specs pass without it, and no template or source outside
it names one of its selectors or i18n keys.

## Findings

### Minor, to fix

1. `src/ui/agent/UNUSED.md` (step 7, `src/ui/agent/README.md`) - the list misses a test that reads the file, so the
   deletion breaks a test nobody is told about. Proof, after the deletion:
   `jest tests/unit/plugins/gen-ui/decaf-naming` ->
   `C21 ... ENOENT: no such file or directory, open '.../src/ui/agent/README.md'`. Expected: pass.
   Fix: add to that entry "its path in `DOCUMENTATION_FILES` of `tests/unit/plugins/gen-ui/decaf-naming.test.ts`".
   Also add that suite to "Proof of each step": its jest pattern does not run it.
2. `plugins/gen-ui/skills/genui/SKILL.md:38` - rule became stricter. The original says the confirmation is at most
   "10 字" (10 characters of Chinese, a short sentence); "10 characters" in English allows about two words.
   Fix: "at most one short line (10 Chinese characters, about 6 words)".
3. `plugins/gen-ui/skills/genui/SKILL.md:215` - ambiguous. Original: "按照 `replacement` 改写结构节点" (rewrite it *as*
   structure nodes, following `replacement`). English "rewrite the structure node as `replacement` says" reads as
   editing a node that already exists. Fix: "rewrite it as structure nodes, following `replacement`".

The rest of the translation keeps the rules and numbers; the 19 fences match the original apart from translated
strings.

### Notes on documents

- `README.md:219`, `.env.template:68`, `PARITY.md:1496` - still say only the core and workspaces plugins are locked;
  `chat` is locked too.
- `PARITY.md:174` - names `DcfHarnessFeedbackDialogComponent`; the class is `DcfHarnessChatFeedbackDialogComponent`.
- `workdocs/ai/specs/features/harness-chat-plugin/checks.md:7` - `Plan:` points at `.specs/features/...`; the plan is
  in `workdocs/ai/specs/features/...`.
- `src/ui/harness/styles/INVENTORY.md` - rows name theme files of parts on the list; `UNUSED.md` does not mention it.

DECISION FLAGGED FOR REVIEW: these document fixes were not applied vs fixing and committing them - the dispatch
allows only this file.

## The whole delivery

- Criteria 1 to 35 each have a check; none found open. Doors 1 to 6 are built as written. Door 3 has two members more
  than the plan (`catalogScope`, `loadFileSettings`), already flagged in batch D.
- Browser storage: the width, favourite and queue keys keep their names, so old and clean storage both work (specs,
  not a browser).
- Existing installation: `chat` is on and locked, no table, no route added or removed, no migration.
- Commits: every subject is `DECAF-895 ...`, no AI attribution, no generated or temporary file.

## What the owner does after the merge

The main checkout has no `node_modules/@decaf-ts/harness-chat` yet, and its `@decaf-ts/for-angular` is a hand-made
link to `angular-lib`, while the lock file names the published 1.7.2.

1. Merge `spec/harness-chat-plugin` into `refactoring`.
2. Stop the running server.
3. `ln -s ../../plugins/chat node_modules/@decaf-ts/harness-chat`
   (instead of `npm install`, which can replace the `for-angular` link; if you do install, check
   `ls -l node_modules/@decaf-ts/for-angular` afterwards).
4. `npm run build`
5. `npm run build:plugins` (after step 4: the chat compiles against `lib/types/shared`).
6. `npm run start` (rewrites the plugin list and the environment file, and clears the Angular cache).
7. Reload the browser. Nothing to migrate.

## Checks of batch E

Each test was also made to fail with a planted fault.

- **C36 proven** for imports and the list of folders and files (tried: a relative import of `agent` from
  `src/ui/harness`; an unlisted file in the folder). It does not check "Imported by" or "Leaves with it" (finding 1).
- **C37 proven** for old tags in the documents it names (tried: an old tag in `AGENTS.md`). `PARITY.md` class names
  and `README.md` are outside it.
- **C38 proven** (tried: a README without its tag).
- **C39 proven** (tried: a syntax error in an e2e file).
- **C40 proven**: only baseline failures.

Tokens (reviewer): not available.

VERDICT E: APPROVED
