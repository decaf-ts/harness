# onboarding proofs

**HEAD**: 57cac4f4c
**Tree**: dirty - src/frontend/src/environments/environment.ts, .tmp-onboarding-s3-port, .tmp-onboarding-s3-proxypid, workdocs/ai/specs/features/onboarding/IMPLEMENTER-PROMPT-S0.md, workdocs/ai/specs/features/onboarding/IMPLEMENTER-PROMPT-S1.md
**Shell**: /bin/sh
**Result**: 81 pass, 19 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run lib / ✓ draws the projected actions between back and next` | **fail** |
| C2 | `run lib / ✓ keeps the row as it was with nothing projected` | **fail** |
| C3 | `test -L node_modules/@decaf-ts/for-angular && grep -q CRUD_WIZARD_PAGE_CHANGE_HANDLER angular-lib/types/decaf-` | pass |
| C4 | `browser - open /onboarding on a new server, reach the step Plugins, look at the whole window` | **no picture** |
| C5 | `run window / ✓ one page for each panel by order` | pass |
| C6 | `run server / ✓ the window names no plugin and copies no wizard` | pass |
| C7 | `run window / ✓ the step decides whether the page moves` | pass |
| C8 | `run window / ✓ nothing can be changed while a step works` | pass |
| C9 | `run window / ✓ focus and names of the steps` | pass |
| C10 | `run window / ✓ language keeps what was typed` | pass |
| C11 | `run window / ✓ the window is always dark, with no theme selector` | pass |
| C12 | `browser - open the step on a new server, save 10-plugins-1440-dark.running.png` | pass |
| C13 | `run window / ✓ lists what the manifests declare` | pass |
| C14 | `run server / ✓ manifests of the onboarding` | pass |
| C15 | `run server / ✓ a plugin that downloads says so` | pass |
| C16 | `run window / ✓ what the switches start with` | pass |
| C17 | `run window / ✓ a switch is only a choice` | pass |
| C18 | `run window / ✓ turns on only what differs, one at a time` | pass |
| C19 | `browser - hold the answer of the second plugin, save 11-plugins-busy-1440-dark.running.png` | pass |
| C20 | `run window / ✓ a refused plugin holds the page` | pass |
| C21 | `browser - make the server refuse one, save 12-plugins-refused-1440-dark.running.png` | pass |
| C22 | `run server / ✓ ignores an invalid onboarding block` | pass |
| C23 | `run server / ✓ progress of the onboarding` | pass |
| C24 | `browser - touch screen of 390x844, save 10-plugins-390-dark.running.png` | pass |
| C25 | `browser - the default dark state, save 10-plugins-1440-dark.running.png` | pass |
| C26 | `browser - choose English below the card, save 10-plugins-en-1440-dark.running.png` | pass |
| C27 | `run path / ✓ plugins that are off say how they are shown` | pass |
| C28 | `browser - hold the answer of GET /cli, save 01-provider-checking-1440-dark.running.png` | pass |
| C29 | `run provider / ✓ chooses Claude Code when it is ready` | pass |
| C30 | `browser - the program of test signed in, save 02-provider-cli-ready-1440-dark.running.png` | pass |
| C31 | `browser - a PATH with no program, press Copy, save 03-provider-cli-absent-1440-dark.running.png` | pass |
| C32 | `browser - the program of test signed out, save 04-provider-cli-signed-out-1440-dark.running.png` | pass |
| C33 | `run provider / ✓ states of Claude Code` | pass |
| C34 | `run provider / ✓ required fields before any call` | pass |
| C35 | `browser - press Test with no key, save 05-provider-key-empty-1440-dark.running.png` | pass |
| C36 | `run provider / ✓ the test stores nothing` | pass |
| C37 | `browser - a local provider that waits and then lists 214 models, save 06-provider-testing-1440-dark.running.pn` | pass |
| C38 | `run provider / ✓ one text for each reason` | pass |
| C39 | `browser - a local provider that answers 401, save 07-provider-refused-1440-dark.running.png` | pass |
| C40 | `run server / ✓ the listing says why it failed` | pass |
| C40 | `npx vitest run tests/integration/server/remote-device-routes.test.ts` | pass |
| C41 | `run provider / ✓ a change drops the test` | pass |
| C42 | `run provider / ✓ next asks for what is missing` | pass |
| C43 | `run provider / ✓ stores, tests, turns on, sets the default` | pass |
| C44 | `browser - hold the answer of the model, save 09-provider-saving-1440-dark.running.png` | pass |
| C45 | `run path / ✓ the key is stored once and a refused provider is not offered` | **fail** |
| C45 | `run provider / ✓ the key does not outlive the save` | pass |
| C46 | `run provider / ✓ starts from the provider that exists` | pass |
| C47 | `run workspace / ✓ the name follows the folder` | pass |
| C47 | `browser - the three states, save 13-workspace-empty-1440-dark.running.png, 14-workspace-filled-1440-dark.runni` | pass |
| C48 | `run workspace / ✓ creates or skips` | pass |
| C49 | `run workspace / ✓ says why the folder was refused` | pass |
| C49 | `browser - type /etc, save 16-workspace-refused-1440-dark.running.png` | pass |
| C50 | `run workspace / ✓ the approval mode starts right` | pass |
| C51 | `run workspace / ✓ the dialog draws the shared folder browser` | pass |
| C52 | `run first / ✓ when the window opens` | pass |
| C53 | `run window / ✓ where it continues and what it stores` | pass |
| C54 | `run window / ✓ never holds a person who cannot store` | pass |
| C55 | `run window / ✓ done is stored before leaving` | pass |
| C56 | `run first / ✓ the row of settings opens it again` | pass |
| C56 | `browser - press Open in Settings, General, save 17-reopened-1440-dark.running.png` | pass |
| C57 | `run path / ✓ what the three steps store survives a restart` | pass |
| C57 | `walk - the whole path in the browser on the demo server, once with the program of test and once with the local` | pass (Walked) |
| C58 | `run theme / ✓ defaults to dark when nothing is stored, with the system in light` | pass |
| C58 | `run theme / ✓ follows the system when system was stored` | pass |
| C58 | `run theme / ✓ keeps light when light was stored` | pass |
| C58 | `run theme / ✓ stores system and follows it when chosen, and keeps light and dark as chosen` | pass |
| C58 | `run window / ✓ the window is always dark, with no theme selector` | pass |
| C59 | `run window / ✓ the brand is inside the card, above the steps` | pass |
| C60 | `run workspace / ✓ the work folder starts at the stored value` | pass |
| C60 | `browser - open step 3 on a new server, save 18-workspace-work-folder-1440-dark.running.png` | **no picture** |
| C61 | `run workspace / ✓ stores the work folder before creating the workspace` | pass |
| C61 | `run workspace / ✓ says why the work folder was refused` | pass |
| C62 | `run folders / ✓ refuses an invalid work folder with 400 and stores nothing` | pass |
| C62 | `run folders path / ✓ refuses a limited device with 403 and allows a full one` | **fail** |
| C63 | `run folders / ✓ names the work folder in the workspace prompt section` | pass |
| C64 | `run folders / ✓ discovers skills of the work folder in the project layer` | pass |
| C65 | `run folders / ✓ creates the work folder on the first write and not before` | pass |
| C66 | `run folders / ✓ resolves the folder in the order env then choice then default` | pass |
| C67 | `run folders / ✓ chooses a new folder only when it is new or empty and not inside a workspace` | pass |
| C67 | `run folders path / ✓ refuses a limited device with 403 and allows a full one` | **fail** |
| C67 | `run folders path / ✓ reads the home state and refuses a missing credential with 401` | **fail** |
| C67 | `run folders path / ✓ refuses an invalid folder with 400 and stores nothing` | **fail** |
| C67 | `run folders path / ✓ answers 200 and waits for a restart when a valid folder is chosen` | **fail** |
| C68 | `run folders / ✓ copies the content keeping modes and verifies it before using the new folder` | pass |
| C69 | `run folders / ✓ keeps the old folder when the copy fails or is interrupted` | pass |
| C69 | `run folders path / ✓ the server killed in the middle of the copy keeps the old folder` | **fail** |
| C70 | `run folders / ✓ reports the state of the global folder` | pass |
| C71 | `browser - open step 3 with the row closed, open, refused, read-only by the environment variable and waiting fo` | **no picture** |
| C72 | `browser - open Settings, General in light and dark with the row closed, open and read-only, save 23-settings-g` | **no picture** |
| C73 | `run home row / ✓ draws the global folder row closed and open` | **fail** |
| C73 | `run home row / ✓ shows the read-only state set by the environment variable` | **fail** |
| C73 | `run home row / ✓ says that a saved change waits for a restart` | **fail** |
| C73 | `run home row / ✓ shows the reason of a refused folder and of a failed copy` | **fail** |
| C73 | `grep -q "door 2" workdocs/ai/reports/onboarding-lines-folders.md` | pass |
| Run lib | `(cd "$(DECAF_LIB_SYNC_RESOLVE_ONLY=1 bash bin/lib-sync.sh)" && NO_COLOR=1 npm run test:fast -- --include='**/c` | **fail** - exit 1 |
| Run path | `npx vitest run tests/integration/server/onboarding.test.ts --reporter=verbose` | **fail** - exit 1 |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `npx eslint plugins/core plugins/providers plugins/workspaces src/backend/plugins src/frontend/src/app` | pass |

## Output

`Run lib` - exit 1

```
DECAF_FOR_ANGULAR_DIR is not set and <repository>/.env.local has no valid path; set DECAF_FOR_ANGULAR_DIR or run on a terminal to store it in .env.local.
npm error Missing script: "test:fast"
npm error
npm error Did you mean one of these?
npm error   npm run test:unit # run the "test:unit" package script
npm error   npm run test:all # run the "test:all" package script
npm error   npm run test:dist # run the "test:dist" package script
npm error
npm error To see a list of scripts, run:
npm error   npm run
npm error A complete log of this run can be found in: ~/.npm/_logs/2026-12-28T00_04_06_754Z-debug-0.log
```

`Run window` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:79:4:
      79 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:80:4:
      80 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`Run server` - exit 0

```
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test credential handling > [C36-send] refuses the referenced key "sk-invalid key" on test and on listing without a request 0ms
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test credential handling > [C36-send] refuses the referenced key "sk-a\nb" on test and on listing without a request 0ms
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test listing reasons > C40 the listing says why it failed: status 401 0ms
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test listing reasons > C40 the listing says why it failed: status 403 0ms
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test listing reasons > C40 the listing says why it failed: status 500 0ms
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test listing reasons > C40 the listing says why it failed: no answer in time 1005ms
 ✓ |main| plugins/providers/tests/unit/connection-test.test.ts > connection-test listing reasons > C40 the listing says why it failed: address not reached, and with a user refused 1ms

 Test Files  4 passed (4)
      Tests  89 passed (89)
   Start at  21:04:38
   Duration  2.41s (transform 375ms, setup 37ms, import 1.34s, tests 2.17s, environment 0ms)

stderr | tests/unit/plugins/core/general-settings.test.ts > GeneralSettingsService > copies the old groups once, and an invalid old value does not hold the others
WARN [2026-12-28T00:04:38.678Z] GeneralSettingsService.ensure - Skipped an invalid old setting {"field":"fontSize"}
```

`Run path` - exit 1

```
       |                      ^
    106|       await this.inFileOrder(tableName, async () => {
    107|         await this.files.writeRecord(tableName, id, record);
 ❯ Repository.create node_modules/@decaf-ts/core/src/repository/Repository.ts:485:13
 ❯ Object.apply node_modules/@decaf-ts/db-decorators/src/repository/wrappers.ts:120:41
 ❯ AdapterBoundModelService.create node_modules/@decaf-ts/core/src/services/ModelService.ts:94:20
 ❯ WorkspaceRegistry.loadSnapshot src/backend/core/workspace/WorkspaceRegistry.ts:1584:13
 ❯ WorkspaceRegistry.buildPersistence src/backend/core/workspace/WorkspaceRegistry.ts:1548:5
 ❯ WorkspaceRegistry.initialize src/backend/core/workspace/WorkspaceRegistry.ts:287:5
 ❯ Object.register src/backend/plugins/builtin/base.bundle.ts:1160:5
 ❯ registerBundle src/backend/server/bootstrap.ts:2927:3

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯
Serialized Error: { code: 409 }
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
```

`Run provider` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:79:4:
      79 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:80:4:
      80 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`Run workspace` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:79:4:
      79 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:80:4:
      80 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`Run first` - exit 0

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

`Run theme` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:79:4:
      79 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:80:4:
      80 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`Run folders` - exit 0

```
INFO SkillRegistryService.load - Loaded skill "plan-work" {"source":"project","provider":"filesystem"}

 ✓ |main| tests/unit/core/workspace/work-folder.test.ts > the work folder of a workspace > names the work folder in the workspace prompt section 15ms
 ✓ |main| tests/unit/core/workspace/work-folder.test.ts > the work folder of a workspace > discovers skills of the work folder in the project layer 58ms
 ✓ |main| tests/unit/core/workspace/work-folder.test.ts > the work folder of a workspace > creates the work folder on the first write and not before 3ms
 ✓ |main| tests/unit/core/workspace/work-folder.test.ts > the work folder of a workspace > resolves the workspace roots and their skill roots without repeats 1ms
 ✓ |main| tests/unit/core/workspace/work-folder.test.ts > the work folder of a workspace > normalises a stored value and falls back to the default for an invalid one 0ms

 Test Files  3 passed (3)
      Tests  28 passed (28)
   Start at  21:07:11
   Duration  760ms (transform 358ms, setup 29ms, import 1.30s, tests 144ms, environment 0ms)

stderr | tests/unit/plugins/workspaces/workspace-settings.test.ts > WorkspaceSettingsService > copies the old group once, and an invalid old value does not hold the others
WARN [2026-12-28T00:07:12.112Z] WorkspaceSettingsService.ensure - Skipped an invalid old setting {"field":"workFolder"}
```

`test -L node_modules/@decaf-ts/for-angular && grep -q CRUD_WIZARD_PAGE_CHANGE_HANDLER angular-lib/types/decaf-` - exit 0

```
(no output)
```

`npx vitest run tests/integration/server/remote-device-routes.test.ts` - exit 0

```
RUN  v4.1.12 <repository>


 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  21:07:12
   Duration  8.32s (transform 1.13s, setup 13ms, import 724ms, tests 7.49s, environment 0ms)
```

`run folders path / ✓ refuses a limited device with 403 and allows a full one` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run folders path / ✓ reads the home state and refuses a missing credential with 401` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run folders path / ✓ refuses an invalid folder with 400 and stores nothing` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run folders path / ✓ answers 200 and waits for a restart when a valid folder is chosen` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run folders path / ✓ the server killed in the middle of the copy keeps the old folder` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run home row / ✓ draws the global folder row closed and open` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run home row / ✓ shows the read-only state set by the environment variable` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run home row / ✓ says that a saved change waits for a restart` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`run home row / ✓ shows the reason of a refused folder and of a failed copy` - exit 127

```
/bin/sh: 1: run: not found
/bin/sh: 1: ✓: not found
```

`grep -q "door 2" workdocs/ai/reports/onboarding-lines-folders.md` - exit 0

```
(no output)
```
