# commands-parity proofs

**HEAD**: 980b64eb
**Tree**: dirty - workdocs/ai/specs/features/hooks-parity/checks.md, workdocs/ai/specs/features/hooks-parity/plan.md, api.pid, workdocs/ai/specs/features/commands-parity/evidence/after-chip-390-dark.png, workdocs/ai/specs/features/commands-parity/evidence/after-chip-390-light.png
**Shell**: /bin/sh
**Result**: 59 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ C1 parseCommand keeps the separator and lowercases the name` | pass |
| C1 | `run integration / ✓ C1 a command line runs the handler without a model turn` | pass |
| C2 | `run unit / ✓ C2 parseCommand rejects non-command lines` | pass |
| C2 | `run integration / ✓ C2 an invalid line returns 400 and appends nothing` | pass |
| C3 | `run integration / ✓ C3 an unknown command returns 404 and appends nothing` | pass |
| C3 | `run unit / ✓ C3 a disabled plugin gives 403 and a missing handler 409 on a line` | pass |
| C4 | `run unit / ✓ C4 command run and done pair by commandId and a throw settles as error` | pass |
| C5 | `run unit / ✓ C5 recordInput false omits rawInput` | pass |
| C6 | `run unit / ✓ C6 sourceEventSeq is kept only for an existing domain event` | pass |
| C7 | `run unit / ✓ C7 undeclared attachments settle as error before the handler` | pass |
| C8 | `run integration / ✓ C8 the session catalogue lists effective descriptors sorted by name` | pass |
| C9 | `run unit / ✓ C9 aliases resolve by definitionId and exact names win` | pass |
| C10 | `run unit / ✓ C10 legacy handler results are wrapped as success` | pass |
| C10 | `run integration / ✓ C10 the legacy commandId body still dispatches dummy.echo` | pass |
| C20 | `run unit / ✓ C20 the command projection folds one row and links sourceEventSeq` | pass |
| C34 | `run integration / ✓ C34 command bounds reject 8001 chars and 11 attachments` | pass |
| C37 | `run unit / ✓ C37 handler timeouts settle as error at the declared bound` | pass |
| C39 | `run legacy / ✓ SCENARIO 6 - dispatches dummy.echo` | pass |
| C39 | `run legacy / ✓ SCENARIO 7 - hides and rejects dummy.echo` | pass |
| C39 | `run legacy / ✓ SCENARIO 14 - redacts a thrown CommandError` | pass |
| C25 | `run unit / ✓ C25 goal grammar maps each input to its GoalService call` | pass |
| C26 | `run unit / ✓ C26 goal attachments become one user followup only on create or edit` | pass |
| C27 | `run unit / ✓ C27 compact reports savings and returns the dsh usage and unavailable texts` | pass |
| C28 | `run unit / ✓ C28 feedback records the literal trimmed remark` | pass |
| C30 | `run unit / ✓ C30 plan toggles and sets plan mode` | pass |
| C31 | `run unit / ✓ C31 permission applies a preset and rejects unknown ids` | pass |
| C32 | `run unit / ✓ C32 model selects a known id and rejects unknown ids` | pass |
| C35 | `run unit / ✓ C35 secrets are redacted from command input and result` | pass |
| C38 | `run unit / ✓ C38 command and feedback events never reach the model request` | pass |
| C33 | `run integration / ✓ C33 export returns a zip with the session subagents and attachments` | pass |
| C36 | `run integration / ✓ C36 export enforces the cap and confines entry names` | pass |
| C40 | `run integration / ✓ C40 the feedback route returns 201 400 and 404` | pass |
| C45 | `python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py api` | pass |
| C11 | `run fe / ✓ C11 slash at start and the plus button open the same menu` | pass |
| C12 | `run fe / ✓ C12 empty query shows the Add and Commands sections in dsh order` | pass |
| C13 | `run fe / ✓ C13 fuzzy subsequence matching ranks prefixes first` | pass |
| C14 | `run fe / ✓ C14 menu keys move accept and close with aria-activedescendant` | pass |
| C16 | `run fe / ✓ C16 popup select filters and opens on the current value` | pass |
| C17 | `run fe / ✓ C17 File opens the picker and Plan toggles plan mode` | pass |
| C18 | `run fe / ✓ C18 leadingInput rows claim the draft and Send dispatches` | pass |
| C19 | `run fe / ✓ C19 execute rows dispatch immediately` | pass |
| C21 | `run fe / ✓ C21 an error keeps the draft claim and attachments` | pass |
| C22 | `run fe / ✓ C22 undeclared attachments are refused before dispatch` | pass |
| C23 | `run fe / ✓ C23 a typed command line is dispatched not sent as a message` | pass |
| C24 | `run fe / ✓ C24 an unknown typed command is never downgraded to a prompt` | pass |
| C29 | `run fe / ✓ C29 bare feedback opens the dialog and submits` | pass |
| C41 | `run fe / ✓ C41 a new conversation lists commands and creates the session on dispatch` | pass |
| C42 | `run fe / ✓ C42 a command sent during a turn is dispatched not queued` | pass |
| C43 | `run fe / ✓ C43 a finished command shows one transcript row` | pass |
| C44 | `run fe / ✓ C44 export downloads the archive` | pass |
| C15 | `walk - open the workspace chat, type /, compare the accessibility tree and a light and dark screenshot against` | pass (Walked) |
| C46 | `python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py client` | pass |
| C47 | `(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -oE '(chat-slash-` | pass |
| C48 | `cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --ts-config ../../workdocs/ai/specs/fea` | pass |
| C49 | `walk - run the scenario in the workspace chat, light and dark, wide and 390 px` | pass (Walked) |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit` | pass |
| Build | `npx eslint --no-error-on-unmatched-pattern src/shared/commands src/shared/session/projections.ts src/core/sess` | pass |

## Output

`Run unit` - exit 0

```
    ✓ C7 undeclared attachments settle as error before the handler
    ✓ C10 legacy handler results are wrapped as success (2 ms)
    ✓ C37 handler timeouts settle as error at the declared bound (51 ms)

PASS tests/unit/shared/commands/parse-command.test.ts
  shared command parsing
    ✓ C1 parseCommand keeps the separator and lowercases the name (2 ms)
    ✓ C2 parseCommand rejects non-command lines
    ✓ C9 aliases resolve by definitionId and exact names win (1 ms)

Test Suites: 4 passed, 4 total
Tests:       38 passed, 38 total
Snapshots:   0 total
Time:        1.102 s
Ran all test suites matching tests/unit/shared/commands/parse-command.test.ts|tests/unit/server/command-dispatcher-service.test.ts|tests/unit/core/session/command-projection.test.ts|tests/unit/plugins/builtin/commands-bundle.test.ts.
```

`Run integration` - exit 0

```

PASS tests/integration/server/session-export.test.ts
  session export route (Nest e2e)
    ✓ C33 export returns a zip with the session subagents and attachments (84 ms)
    ✓ C36 export enforces the cap and confines entry names (35 ms)

PASS tests/integration/server/session-feedback.test.ts
  session feedback route (Nest e2e)
    ✓ C40 the feedback route returns 201 400 and 404 (66 ms)

Test Suites: 3 passed, 3 total
Tests:       9 passed, 9 total
Snapshots:   0 total
Time:        9.227 s
Ran all test suites matching tests/integration/server/session-commands.test.ts|tests/integration/server/session-export.test.ts|tests/integration/server/session-feedback.test.ts.
```

`Run legacy` - exit 0

```
    ✓ SCENARIO 7 - hides and rejects dummy.echo while the dummy plugin is disabled, then restores it on enable (343 ms)

PASS tests/unit/plugins/profiles.test.ts
  built-in bundle and profile resolution
    ✓ resolves every built-in bundle by name (1 ms)
    ✓ throws PluginLoadError for an unknown bundle (1 ms)
    ✓ resolves a known profile
    ✓ defaults unknown or missing profiles to the web profile
    ✓ detects whether a profile mounts the web surface (1 ms)

Test Suites: 2 passed, 2 total
Tests:       21 passed, 21 total
Snapshots:   0 total
Time:        5.718 s
Ran all test suites matching tests/integration/server/task-routing-commands.test.ts|tests/unit/plugins/profiles.test.ts.
```

`Run fe` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C41 a new conversation lists commands and creates the session on dispatch 42ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C42 a command sent during a turn is dispatched not queued 37ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C43 a finished command shows one transcript row 34ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C43 a linked compaction event shows its counts and a linked feedback shows its description 41ms

 Test Files  10 passed (10)
      Tests  128 passed (128)
   Start at  01:05:26
   Duration  5.24s (transform 9.36s, setup 1.75s, import 21.06s, tests 4.47s, environment 3.14s)


vite-runner memory (8 workers): min: 0.6 GB, avg: 2.7 GB, max: 6.3 GB
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
```

`python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py api` - exit 0

```
(no output)
```

`python3 workdocs/ai/specs/features/commands-parity/evidence/structure.py client` - exit 0

```
(no output)
```

`(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -oE '(chat-slash-` - exit 0

```
(no output)
```

`cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --ts-config ../../workdocs/ai/specs/fea` - exit 0

```
(no output)
```
