# skills-parity proofs

**HEAD**: 35ee4937
**Tree**: dirty - README.md, src/frontend/src/assets/i18n/en.json, src/frontend/src/assets/i18n/pt.json, src/plugins/builtin/base.bundle.ts, src/ui/agent/components/chat-slash-commands/command-menu.spec.ts
**Shell**: /bin/sh
**Result**: 46 pass, 3 fail

| Check | Proof | Result |
| --- | --- | --- |
| C20 | `run unit / ✓ [C20]` | pass |
| C31 | `run unit / ✓ [C31]` | pass |
| C1 | `run unit / ✓ [C1]` | pass |
| C2 | `run unit / ✓ [C2]` | pass |
| C3 | `run unit / ✓ [C3]` | pass |
| C4 | `run unit / ✓ [C4]` | pass |
| C29 | `run unit / ✓ [C29]` | pass |
| C6 | `run integration / ✓ [C6]` | pass |
| C7 | `run unit / ✓ [C7]` | pass |
| C8 | `run unit / ✓ [C8]` | pass |
| C9 | `run unit / ✓ [C9]` | pass |
| C10 | `run integration / ✓ [C10]` | pass |
| C11 | `run unit / ✓ [C11]` | pass |
| C27 | `run unit / ✓ [C27]` | pass |
| C5 | `run integration / ✓ [C5]` | pass |
| C12 | `run integration / ✓ [C12]` | pass |
| C14 | `run integration / ✓ [C14]` | pass |
| C16 | `run fe / ✓ [C16]` | pass |
| C17 | `run fe / ✓ [C17]` | pass |
| C33 | `run fe / ✓ [C33]` | pass |
| C18 | `run fe / ✓ [C18]` | pass |
| C19 | `run fe / ✓ [C19]` | pass |
| C34 | `run fe / ✓ [C34]` | pass |
| C35 | `run fe / ✓ [C35]` | pass |
| C36 | `run fe / ✓ [C36]` | pass |
| C38 | `python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/agent/components/harness-skill-source-preview'); want=s` | pass |
| C39 | `python3 -c "import pathlib,re,sys; t=lambda p: pathlib.Path(p).read_text(); d='src/ui/agent/components/harness` | pass |
| C40 | `(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -oE '(chat-skill-` | pass |
| C21 | `run integration / ✓ [C21]` | pass |
| C22 | `run integration / ✓ [C22]` | pass |
| C30 | `run integration / ✓ [C30]` | pass |
| C32 | `run integration / ✓ [C32]` | pass |
| C23 | `run fe / ✓ [C23]` | pass |
| C37 | `node -e "for(const l of ['en','pt']){const d=require('./src/frontend/src/assets/i18n/'+l+'.json');const g=(p)=` | pass |
| C24 | `run integration / ✓ [C24]` | pass |
| C25 | `run integration / ✓ [C25]` | pass |
| C26 | `run integration / ✓ [C26]` | pass |
| C28 | `run integration / ✓ [C28]` | pass |
| C13 | `run commands / ✓ [C13]` | pass |
| C15 | `run menu / ✓ [C15]` | **no test ran** |
| C41 | `run regression / ✓ escapes HTML markup in a catalog entry name` | pass |
| C41 | `run regression / ✓ publishes a durable replacement catalog once per real catalog change` | pass |
| C41 | `run regression / ✓ STEP 1 - fs_write creates a first-time SKILL.md and the base-bundle observer refreshes the ` | pass |
| C42 | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integra` | **fail** |
| C43 | `walk - run the live scenario of IMPLEMENTER-PROMPT.md in the workspace chat and in Settings / ✓ walked on the ` | **no Walked line** |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | pass |
| Build | `npx eslint src/core/skills src/core/tools/builtin/skill.tool.ts src/shared src/server/controllers/skills.contr` | pass |

## Output

`Run unit` - exit 0

```
PASS tests/unit/core/skills/skill-registry-parity.test.ts
  SkillRegistryService precedence parity
    ✓ [C29] ranks bundled 50, project 100, workflow 150, project-agents 200, custom 300, user 400 and user-agents 500, with first registered winning ties (14 ms)

PASS tests/unit/shared/settings/skill-preferences.test.ts
  skills settings preferences
    ✓ [C20] an absent skills group reads as the defaults (2 ms)
    ✓ [C31] the skills limits accept the boundaries and reject one past them with field messages (1 ms)
    ✓ accepts a complete valid group

Test Suites: 4 passed, 4 total
Tests:       13 passed, 13 total
Snapshots:   0 total
Time:        1.398 s
Ran all test suites matching tests/unit/core/skills/skill-fs-provider-parity.test.ts|tests/unit/core/skills/skill-registry-parity.test.ts|tests/unit/core/skills/skill-catalog-parity.test.ts|tests/unit/shared/settings/skill-preferences.test.ts.
```

`Run integration` - exit 0

```
    ✓ [C24] GET /skills/:name/source returns raw text and cuts a provider-listed 300 KiB file to 256 KiB of valid UTF-8 (152 ms)
    ✓ [C25] source endpoint rejects invalid names with 400 and unknown or excluded names with 404 (293 ms)
    ✓ [C26] foreign Host and Origin requests are refused and GET responses carry no CORS header (21 ms)
    ✓ [C28] GET /skills carries invocation for every skill (140 ms)
    ✓ [C6] the first request is preceded by one initial catalog and later turns or a restart append none (836 ms)
    ✓ [C10] complete discovery with zero model-invocable skills appends no catalog, and removing every skill appends an empty catalog (699 ms)
    ✓ [C12] /review-pr now sends the literal text plus one durable user-role skill_content block that stays on later turns (363 ms)
    ✓ [C14] /nope, an excluded name and a user-invocable false skill each send plain text with no injection (630 ms)
    ✓ [C5] an excluded name is absent from the catalog and GET /skills, the skill tool returns unknown, and /name injects nothing (714 ms)

Test Suites: 1 passed, 1 total
Tests:       13 passed, 13 total
Snapshots:   0 total
Time:        8.705 s
Ran all test suites matching tests/integration/server/skills-parity.test.ts.
```

`Run fe` - exit 0

```
  Example:
  // Specify the `disabled` property at control creation time:
  form = new FormGroup({
    first: new FormControl({value: 'Nancy', disabled: true}, Validators.required),
    last: new FormControl('Drew', Validators.required)
  });

  // Controls can also be enabled/disabled after creation:
  form.get('first')?.enable();
  form.get('last')?.disable();


stderr | src/app/models/SkillPreferencesSettings.spec.ts > SkillPreferencesSettings section > [C23] shows an inline message on the cap row and saves nothing for an invalid cap
WARN Decaf Harness DcfCrudFormComponent.submit - Form is invalid. Please correct the errors and try again. {"catalogDescriptionMaxLength":{"min":true}}
WARN Decaf Harness DcfCrudFormComponent.submit - Form is invalid. Please correct the errors and try again. {"catalogDescriptionMaxLength":{"max":true}}
```

`Run commands` - exit 0

```
    INFO HarnessServerBootstrap - Harness server stopped

      at Proxy.write (node_modules/@decaf-ts/logging/lib/cjs/logging.js:449:9)

(node:1026115) ExperimentalWarning: VM Modules is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
PASS tests/integration/server/skills-host-command.test.ts
  harness server integration: host command wins over a skill of the same name
    ✓ [C13] /goal x with a skill also named goal runs the host command and injects no skill, also on the message route (276 ms)

Test Suites: 1 passed, 1 total
Tests:       1 passed, 1 total
Snapshots:   0 total
Time:        2.557 s
Ran all test suites matching tests/integration/server/skills-host-command.test.ts.
```

`Run menu` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C23 a typed command line is dispatched not sent as a message 32ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C24 an unknown typed command is never downgraded to a prompt 39ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C29 bare feedback opens the dialog and submits 163ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C41 a new conversation lists commands and creates the session on dispatch 45ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C42 a command sent during a turn is dispatched not queued 36ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C43 a finished command shows one transcript row 34ms
 ✓ |harness-client| ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts > HarnessWorkspaceChatComponent command plane > C43 a linked compaction event shows its counts and a linked feedback shows its description 40ms

 Test Files  2 passed (2)
      Tests  31 passed (31)
   Start at  00:33:48
   Duration  4.71s (transform 3.64s, setup 376ms, import 5.45s, tests 1.36s, environment 577ms)


vite-runner memory (8 workers): min: 0.7 GB, avg: 2.3 GB, max: 4.3 GB
```

`Run regression` - exit 0

```
    ✓ renders an escaped catalog block
    ✓ renders skill content with a filesystem base directory
    ✓ renders skill content without a path using the source layer (1 ms)
  SkillTool over a real filesystem skill root
    ✓ lists the catalog when no name is supplied (6 ms)
    ✓ treats null and empty names as a catalog request (2 ms)
    ✓ loads a named skill and returns its instructions (3 ms)
    ✓ rejects a non-kebab-case skill name (2 ms)
    ✓ registers and disposes through the real tool registry (8 ms)

Test Suites: 6 passed, 6 total
Tests:       24 passed, 24 total
Snapshots:   0 total
Time:        3.755 s
Ran all test suites matching tests/unit/core/skills/skill-catalog-publisher.test.ts|tests/unit/core/tools/skill-tool.test.ts|tests/unit/core/tools/skill-registry.test.ts|tests/integration/core/skills.
```

`python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/agent/components/harness-skill-source-preview'); want=s` - exit 0

```
(no output)
```

`python3 -c "import pathlib,re,sys; t=lambda p: pathlib.Path(p).read_text(); d='src/ui/agent/components/harness` - exit 0

```
(no output)
```

`(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -oE '(chat-skill-` - exit 0

```
(no output)
```

`node -e "for(const l of ['en','pt']){const d=require('./src/frontend/src/assets/i18n/'+l+'.json');const g=(p)=` - exit 0

```
(no output)
```

`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integra` - exit 2

```
/bin/sh: 1: Syntax error: "|" unexpected
```
