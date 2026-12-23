# claude-cli-provider proofs

**HEAD**: 56d3a6a3
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-E.md, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-F.md, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-G.md, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-H.md
**Shell**: /bin/sh
**Result**: 72 pass, 0 fail, 3 open

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run server / ✓ C1 finds the program and its login` | pass |
| C2 | `run server / ✓ C2 refuses a command that cannot run` | pass |
| C3 | `run server / ✓ C3 starts off and isolated, and keeps what is saved` | pass |
| C4 | `run server / ✓ C4 keeps a secret variable in the encrypted store` | pass |
| C5 | `run cli / ✓ C5 cleans the environment of the program` | pass |
| C6 | `run server / ✓ C6 off means no process and no model` | pass |
| C7 | `run server / ✓ C7 offers every model the first time` | pass |
| C8 | `run cli / ✓ C8 a new fetch keeps order and switches` | pass |
| C9 | `run server / ✓ C9 hides a model that is off` | pass |
| C10 | `run cli / ✓ C10 offers the levels of each model` | pass |
| C11 | `run cli / ✓ C11 a failed fetch changes nothing` | pass |
| C12 | `run cli / ✓ C12 reads the windows of the plan` | pass |
| C13 | `run server / ✓ C13 asks the program without a message` | pass |
| C14 | `run cli / ✓ C14 reuses the quota for five minutes` | pass |
| C15 | `run cli / ✓ C15 gives the last quota when the program fails` | pass |
| C16 | `run cli / ✓ C16 a login without a plan has no quota` | pass |
| C17 | `run cli / ✓ C17 leaves an expired login to the next conversation` | pass |
| C18 | `walk - with the owner's login, open GET /cli/claude/usage and the /usage screen of the program, and compare` | open: the owner walks it |
| C19 | `run cli / ✓ C19 streams the answer and its tokens` | pass |
| C20 | `run cli / ✓ C20 resumes with only the new message` | pass |
| C21 | `run cli / ✓ C21 rebuilds a lost session once` | pass |
| C22 | `run cli / ✓ C22 asks for a write outside the workspace` | pass |
| C23 | `run cli / ✓ C23 asks for every command` | pass |
| C24 | `run cli / ✓ C24 denies when nobody can answer` | pass |
| C25 | `run cli / ✓ C25 asks for a tool that is not known to only read` | pass |
| C70 | `run cli / ✓ C70 full access never asks` | pass |
| C26 | `run cli / ✓ C26 never writes the data of the harness` | pass |
| C27 | `run cli / ✓ C27 isolated takes nothing from Claude Code` | pass |
| C28 | `run cli / ✓ C28 not isolated uses the settings of Claude Code` | pass |
| C71 | `run cli / ✓ C71 shares the settings of the computer without its login` | pass |
| C29 | `run cli / ✓ C29 leaves out the prompt and tools of the harness` | pass |
| C69 | `run cli / ✓ C69 tells the program what it did not see` | pass |
| C30 | `run cli / ✓ C30 needs a workspace` | pass |
| C31 | `run cli / ✓ C31 a request without a session has no tools` | pass |
| C32 | `run server / ✓ C32 a stop ends the whole process group` | pass |
| C33 | `run server / ✓ C33 answers two messages with one process` | pass |
| C34 | `run cli / ✓ C34 falls back to one process for the message` | pass |
| C35 | `run cli / ✓ C35 never repeats after output` | pass |
| C36 | `run core / ✓ C36 stops the chain at a marked error` | pass |
| C37 | `run cli / ✓ C37 ends an idle process and resumes` | pass |
| C38 | `run server / ✓ C38 ends the process with its owner` | pass |
| C39 | `run cli / ✓ C39 uses the new choice in the next message` | pass |
| C40 | `run cli / ✓ C40 keeps five processes at most` | pass |
| C41 | `walk - with the owner's login, send two messages in one conversation, look at the processes, ask for a file ou` | open: the owner walks it |
| C42 | `run cli / ✓ C42 the terminal profile uses the login where it is` | pass |
| C43 | `run server / ✓ C43 creates the folder of a profile` | pass |
| C44 | `run server / ✓ C44 refuses a bad or repeated name` | pass |
| C45 | `run server / ✓ C45 shows the account of a profile` | pass |
| C46 | `run cli / ✓ C46 refuses a repeated login` | pass |
| C47 | `run cli / ✓ C47 a conversation keeps its profile` | pass |
| C48 | `run cli / ✓ C48 never runs on another login` | pass |
| C49 | `run server / ✓ C49 removes a profile that is free` | pass |
| C72 | `run cli / ✓ C72 moves the conversation of a removed profile` | pass |
| C50 | `run server / ✓ C50 keeps a login token in the encrypted store` | pass |
| C51 | `run ui / ✓ C51 adds its tab and keeps the first` | pass |
| C52 | `run ui / ✓ C52 draws the list and the selected program` | pass |
| C53 | `run ui / ✓ C53 every field says what it is for` | pass |
| C54 | `run ui / ✓ C54 saves on change and offers a retry` | pass |
| C55 | `run ui / ✓ C55 says what is missing and how to fix it` | pass |
| C56 | `run ui / ✓ C56 the models behave as the ones by key` | pass |
| C57 | `run ui / ✓ C57 reuses the parts that exist` | pass |
| C58 | `walk - open Settings, Provedores, CLIs; go through every control with Tab, Space and Enter; repeat in dark and` | open: the owner walks it |
| C59 | `run server / ✓ C59 lists the program with the accounts` | pass |
| C60 | `run server / ✓ C60 refuses a caller without the token` | pass |
| C61 | `run server / ✓ C61 answers 404 for what does not exist` | pass |
| C62 | `run server / ✓ C62 answers 409 when the program cannot be asked` | pass |
| C63 | `run server / ✓ C63 renames a profile and makes it the default` | pass |
| C64 | `run cli / ✓ C64 another program needs only its driver` | pass |
| C65 | `run cli / ✓ C65 always runs the installed program` | pass |
| C66 | `run cli / ✓ C66 two calls at once start one process` | pass |
| C67 | `run cli / ✓ C67 logs the life of a process without its content` | pass |
| C68 | `run cli / ✓ C68 asks for every write in read-only` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/providers run typecheck` | pass |
| Build | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 / grep 'error TS' / grep -vc TS6059)" = ` | pass |

C56 and C57 were run again on 2026-12-23 over the merge `ea1384c8`, with the specs as committed after it: `Test Files  17 passed (17)`,
`Tests  131 passed (131)` (specs of providers, usage and the core settings). The other rows are of the run at the head above.

## Output

`Run server` - exit 0

```
    ✓ C1 finds the program and its login (5333 ms)
    ✓ C2 refuses a command that cannot run (3430 ms)
    ✓ C3 starts off and isolated, and keeps what is saved (5475 ms)
    ✓ C4 keeps a secret variable in the encrypted store (6056 ms)
    ✓ C6 off means no process and no model: the CLI (3752 ms)
    ✓ C6 off means no process and no model: the plugin (3112 ms)
    ✓ C6 off means no process and no model: the server (2956 ms)
    ✓ C60 refuses a caller without the token (2810 ms)
    ✓ C61 answers 404 for what does not exist (3215 ms)

Test Suites: 6 passed, 6 total
Tests:       31 passed, 31 total
Snapshots:   0 total
Time:        36.949 s
Ran all test suites matching tests/integration/server/cli-provider.
```

`Run cli` - exit 0

```
    ✓ C40 keeps five processes at most (512 ms)
    ✓ C66 two calls at once start one process (68 ms)
    ✓ C46 refuses a repeated login (154 ms)
    ✓ C47 a conversation keeps its profile (263 ms)
    ✓ C48 never runs on another login (152 ms)
    ✓ C72 moves the conversation of a removed profile (270 ms)
    ✓ C67 logs the life of a process without its content: the fallback (56 ms)
    ✓ does not replace a process that stays when the way is live, except to rebuild a lost session (153 ms)
    ✓ asks the quota through the process of a conversation (95 ms)

Test Suites: 9 passed, 9 total
Tests:       108 passed, 108 total
Snapshots:   0 total
Time:        4.834 s
Ran all test suites matching tests/unit/cli.
```

`Run core` - exit 0

```
      at Proxy.warn (node_modules/@decaf-ts/logging/lib/cjs/logging.js:610:14)
      at LlmRoutingService.recordFallback (src/backend/core/ai/routing/LlmRoutingService.ts:441:9)
      at LlmRoutingService.executeWithFallback (src/backend/core/ai/routing/LlmRoutingService.ts:395:9)
      at run (tests/unit/core/ai/routing-no-fallback.test.ts:33:20)
      at Object.<anonymous> (tests/unit/core/ai/routing-no-fallback.test.ts:49:22)

PASS tests/unit/core/ai/routing-no-fallback.test.ts
  LlmRoutingService and an error that must not be tried elsewhere
    ✓ C36 stops the chain at a marked error (26 ms)

Test Suites: 1 passed, 1 total
Tests:       1 passed, 1 total
Snapshots:   0 total
Time:        0.738 s
Ran all test suites matching tests/unit/core/ai/routing-no-fallback.test.ts.
```

`Run ui` - exit 0

```

  It looks like you're using the disabled attribute with a reactive form directive. If you set disabled to true
  when you set up this control in your component class, the disabled attribute will actually be set in the DOM for
  you. We recommend using this approach to avoid 'changed after checked' errors.

  Example:
  // Specify the `disabled` property at control creation time:
  form = new FormGroup({
    first: new FormControl({value: 'Nancy', disabled: true}, Validators.required),
    last: new FormControl('Drew', Validators.required)
  });

  // Controls can also be enabled/disabled after creation:
  form.get('first')?.enable();
  form.get('last')?.disable();
```
