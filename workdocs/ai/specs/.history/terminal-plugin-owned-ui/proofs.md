# terminal-plugin-owned-ui proofs

**HEAD**: 49b244e
**Tree**: dirty - .gitignore, AGENTS.md, plugins/browser/src/backend/bundle.ts, plugins/browser/src/backend/http/BrowserController.ts, plugins/browser/src/backend/index.ts
**Shell**: /bin/sh
**Result**: 42 pass, 1 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ the plugin source tree is exactly the target tree` | pass |
| C2 | `run unit / ✓ nothing is left in src/ui/terminal and no live file references it` | pass |
| C3 | `run unit / ✓ ui imports only shared, core aliases, Angular and for-angular` | pass |
| C4 | `run unit / ✓ shared imports no Node, Nest, Angular, logging, ui or backend module` | pass |
| C5 | `run unit / ✓ dependencies hold only what shared imports and the rest are optional peers` | pass |
| C6 | `run unit / ✓ every package export maps to a source file the plugin compiles` | pass |
| C7 | `run unit / ✓ the settings model and the environment share the same defaults` | pass |
| C8 | `run unit / ✓ the frontend configs and Tailwind point at the plugin ui entry` | pass |
| C9 | `run list / plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts` | pass |
| C10 | `run list / plugins/terminal/src/ui/transport/terminal-pty.client.spec.ts` | pass |
| C11 | `run list / plugins/terminal/src/ui/helpers/terminal-session.spec.ts` | pass |
| C12 | `run list / plugins/terminal/src/ui/public-api.spec.ts` | pass |
| C13 | `run fe / ✓ plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts C3 opens the PTY session for` | pass |
| C13 | `run fe / ✓ plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts C16 the emulator and toolbar` | pass |
| C14 | `run fe / ✓ plugins/terminal/src/ui/transport/terminal-pty.client.spec.ts maps HTTP failures to HarnessTerminal` | pass |
| C14 | `run fe / ✓ plugins/terminal/src/ui/helpers/terminal-session.spec.ts resets only when sequence, status or exit ` | pass |
| C15 | `run fe / ✓ terminal-panel.registration.spec.ts C1 the terminal card mounts the terminal panel with the emulato` | pass |
| C15 | `run fe / ✓ terminal-panel.registration.spec.ts C2 registers terminal.panel and drops the stub.terminal placeho` | pass |
| C16 | `cd src/frontend && npx ng build harness-client --output-path "$(mktemp -d)"` | pass |
| C17 | `run unit / PASS tests/unit/plugins/terminal/terminal-approval-service.test.ts` | pass |
| C17 | `run unit / PASS tests/unit/plugins/terminal/terminal-questions-service.test.ts` | pass |
| C17 | `run unit / PASS tests/unit/plugins/terminal/terminal-interaction-service.test.ts` | pass |
| C17 | `run unit / PASS tests/unit/plugins/terminal/ask-user-question-tool.test.ts` | pass |
| C18 | `run server / PASS tests/integration/terminal/terminal-pty-contract.test.ts` | pass |
| C18 | `run server / PASS tests/integration/server/terminal-plugin-v2.test.ts` | pass |
| C18 | `run server / PASS tests/integration/server/terminal-plugin-boot.test.ts` | pass |
| C18 | `run server / PASS tests/integration/server/terminal-controller-validation.test.ts` | pass |
| C18 | `run server / PASS tests/integration/server/terminal-approval-timeout.test.ts` | pass |
| C19 | `walk - open a workspace, open the Terminal card, type echo plugin-ui-ok, open Settings > Terminal, compare bot` | pass (Walked) |
| C20 | `run fe / ✓ terminal.component.spec.ts uses the app-wide transport when no input is given` | pass |
| C21 | `run fe / ✓ terminal.component.spec.ts prefers the transport input over the app-wide transport` | pass |
| C21 | `run fe / ✓ terminal.component.spec.ts C3 opens the PTY session for the resolved owner with the bearer token` | pass |
| C22 | `run fe / ✓ terminal.component.spec.ts keeps the transport resolved at open when the input changes` | pass |
| C22 | `run fe / ✓ public-api.spec.ts exports the component, the transport API, the client and the settings models` | pass |
| C23 | `run unit / ✓ the documents describe the plugin-owned terminal ui` | pass |
| C23 | `run unit / ✓ C7 AGENTS module map lists src/ui and every plugins directory` | pass |
| Run fe | `npm run test:frontend` | **fail** - exit 1 |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npx tsc -p plugins/terminal/tsconfig.json --noEmit` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit --rootDir ../..` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.spec.json --noEmit --rootDir ../..` | pass |
| Build | `cd src/frontend && npx tsc -p src/app/plugins/tsconfig.browser-app.json --noEmit --rootDir ../..` | pass |
| Build | `npx eslint plugins/terminal tests/unit/structure tests/unit/plugins` | pass |

## Output

`Run unit` - exit 0

```
    ✓ C3 src/shared rejects node, Nest, Angular and paths leaving the folder (518 ms)
    ✓ C5 src/core rejects sibling folders and harness packages (60 ms)
    ✓ C6 src/plugins rejects server, sdk, acp and cli (32 ms)
    ✓ C7 src/server rejects sdk, acp and cli (21 ms)
    ✓ C8 src/sdk rejects acp and cli (23 ms)
    ✓ C9 src/acp rejects core, server and plugins (19 ms)
    ✓ C10 src/cli rejects plugins and core (22 ms)
    ✓ C11 frontend rejects runtime folders and plugin backends (34 ms)
    ✓ C11b frontend rejects short climbs to runtime folders from real app depths (69 ms)

Test Suites: 13 passed, 13 total
Tests:       91 passed, 91 total
Snapshots:   0 total
Time:        1.491 s
Ran all test suites matching tests/unit/structure|tests/unit/plugins/terminal|tests/unit/plugins/plugin-ui-exports.test.ts|tests/unit/plugins/model-decoration-metadata.test.ts|tests/unit/plugins/with-ai-dependency-edge.test.ts.
```

`Run list` - exit 0

```
  ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts
  ../ui/harness/modal/harness-modal/modal-layer-stack.spec.ts
  ../ui/harness/modal/harness-modal/modal-resize.spec.ts
  ../ui/harness/modal/harness-modal-section/harness-modal-section.component.spec.ts
  ../../plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts
  src/app/components/main/main.component.spec.ts
  src/app/components/shell/root-shell.component.spec.ts
  src/app/components/shell/absolute/absolute.component.spec.ts
  src/app/components/shell/bottom/bottom.component.spec.ts
  src/app/components/shell/footer/footer.component.spec.ts
  src/app/components/shell/main/main.component.spec.ts
  src/app/components/shell/region-menu/region-menu.component.spec.ts
  src/app/components/shell/resize-handle/resize-handle.component.spec.ts
  src/app/components/shell/right/right.component.spec.ts
  src/app/components/shell/top/top.component.spec.ts
```

`Run fe` - exit 1

```

- true
+ false

 ❯ ../ui/harness/modal/harness-modal-section/harness-modal-section.component.spec.ts:58:75
     56|     mediaDark.set(true);
     57|     fixture.detectChanges();
     58|     expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLAS…
       |                                                                           ^
     59|     fixture.componentRef.setInput('enableDarkMode', false);
     60|     fixture.detectChanges();
 ❯ new ZoneAwarePromise ../../node_modules/zone.js/fesm2015/zone.js:2701:25
 ❯ new ZoneAwarePromise ../../node_modules/zone.js/fesm2015/zone.js:2701:25

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯
```

`Run server` - exit 0

```
    ✓ recovers an EPIPE write on exactly one fresh shell and runs the command once (67 ms)
  PersistentBashTool timeout process-group teardown (SAA-3458)
    ✓ tears down the abandoned process group and runs the next command in a fresh session (2240 ms)

PASS tests/integration/server/plugin-ui-module.test.ts
  harness server integration: plugin ./ui module route (SAA-3566)
    ✓ serves the declared ./ui module for an enabled plugin, by manifest id and package name (283 ms)
    ✓ keeps the 200 empty-module contract for a plugin with no ./ui export (110 ms)
    ✓ keeps the empty-module contract while a plugin is disabled and restores the module on re-enable (238 ms)

Test Suites: 10 passed, 10 total
Tests:       22 passed, 22 total
Snapshots:   0 total
Time:        3.919 s
Ran all test suites matching tests/integration/terminal|tests/integration/server/terminal-plugin-v2.test.ts|tests/integration/server/terminal-plugin-boot.test.ts|tests/integration/server/terminal-controller-validation.test.ts|tests/integration/server/terminal-approval-timeout.test.ts|tests/integration/server/plugin-ui-module.test.ts.
```

`cd src/frontend && npx ng build harness-client --output-path "$(mktemp -d)"` - exit 0

```
chunk-GIJ22PRF.js   | -                  | 342.79 kB | 
chunk-LUC2VLC6.js   | -                  | 156.91 kB | 
chunk-HNFQXPNI.js   | index              | 155.94 kB | 
chunk-O4ZJTQDV.js   | SettingsPageModel  | 145.19 kB | 
chunk-6ZYHE4EH.js   | -                  | 121.91 kB | 
chunk-OQDP53X5.js   | ion-datetime-entry |  98.76 kB | 
chunk-B3SQMD63.js   | ion-modal-entry    |  88.86 kB | 
chunk-NYWY3ZKT.js   | ion-select_3-entry |  77.03 kB | 
chunk-2XFQWQZL.js   | -                  |  76.56 kB | 
chunk-VDR3DAZL.js   | ion-app_8-entry    |  68.53 kB | 
...and 107 more lazy chunks files. Use "--verbose" to show all the files.

Application bundle generation complete. [14.000 seconds] - 2026-12-22T01:34:51.279Z

Output location: /tmp/tmp.wBvYH6GvNT
```
