# Terminal plugin owns its UI

**Approved**: 2026-12-21 - user: "Pronto, usa aí as regras dos subagents para um worktree separada para fazer isso. Eu vou mandar já outra tarefa em paralelo. Quero celeridade, velho. Quero celeridade." (team mode: plan review waived; verification is the team reviewer's; the owner later replaced the worktree with this branch in the checkout)

## Problem

The terminal is one capability split in two packages. Its backend, contracts and models live in
`plugins/terminal`, its Angular component, PTY client and session fold live in `src/ui/terminal`
behind an alias that only `src/frontend` knows (`@harness/terminal`), and
`plugins/terminal/src/ui` only re-exports models. Every terminal change touches two places, the
PTY frame types exist twice (`plugins/terminal/src/backend/pty/types.ts` and
`src/ui/terminal/terminal-session.ts`), and another Angular app cannot take the terminal and plug
its own backend except through an undocumented input. Evidence:
`workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` sections 1.2 and 3.

When this ships the terminal lives whole in `plugins/terminal` with the agreed
`shared/` + `backend/` + `ui/` tree, the app imports it as `@decaf-ts/harness-terminal/ui`, a
consumer can replace the transport for one terminal or for the whole app, and a user of the harness
sees no difference.

## Skills

- `harness-ui-components` (`workdocs/ai/skills`): plugin tree, allowed imports, wiring, naming.
- `harness-plugin` (`workdocs/ai/skills`): plugin layout, `package.json` exports, build.
- `decaf-angular-component` (`workdocs/ai/skills`): component contract kept while moving (theme, README, spec).
- `decaf-angular-testing` (`workdocs/ai/skills`): the moved specs and the new precedence specs.
- `decaf-angular-styling` (`workdocs/ai/skills`): Tailwind source scan of the new folder.
- `skt-code-documenter` (global): doc comments of the new and moved symbols.

## Target tree

`plugins/terminal/src/` holds exactly these files at the end (analysis section 3.1, completed with
the files that already exist there):

```
index.ts
shared/index.ts
shared/contracts.ts                       bundle contracts + PTY frames + TerminalPtyTransport
shared/errors.ts
shared/interactions.ts
shared/constants/index.ts
shared/constants/tables.ts
shared/constants/defaults.ts              TERMINAL_DEFAULTS
shared/models/TerminalInteraction.ts
shared/models/TerminalSettings.ts
backend/index.ts
backend/bundle.ts
backend/config.ts                         TerminalEnvironment, moved out of shared/
backend/http/TerminalController.ts
backend/pty/index.ts
backend/pty/types.ts                      spawn request and runtime seam only
backend/pty/TerminalPtyService.ts
backend/services/TerminalApprovalService.ts
backend/services/TerminalInteractionService.ts
backend/services/TerminalQuestionsService.ts
backend/services/TerminalSurfaceService.ts
backend/tools/ask-user-question.tool.ts
backend/tools/types.ts
ui/public-api.ts                          the ./ui entry
ui/public-api.spec.ts
ui/ng-package.json
ui/README.md
ui/components/terminal/terminal.component.ts
ui/components/terminal/terminal.component.html
ui/components/terminal/terminal.component.scss
ui/components/terminal/terminal.component.spec.ts
ui/components/terminal/theme.ts
ui/components/terminal/README.md
ui/transport/terminal-pty.transport.ts    TERMINAL_PTY_TRANSPORT + provideTerminalPtyTransport
ui/transport/terminal-pty.client.ts       default HTTP client
ui/transport/terminal-pty.client.spec.ts
ui/helpers/terminal-session.ts
ui/helpers/terminal-session.spec.ts
ui/testing/xterm.stub.ts
```

Removed: `src/ui/terminal/**`, `plugins/terminal/src/ui/index.ts`, and the root shims
`plugins/terminal/src/{bundle,config,contracts,errors,interactions}.ts`,
`plugins/terminal/src/{http,models,services,tools}/**`.

## Shape

This reuses the existing component, client, session fold, specs and theme unchanged in behaviour
(files move with `git mv`) and the provider pattern of `provideDecafModelTransactionHandler`. The
only new rule, the transport precedence, runs in `TerminalComponent` and is reached by the frontend
Vitest runner; the structure rules run in `tests/unit/structure`.

1. `terminal-panel.registration` (exists) imports `TerminalComponent` from `@decaf-ts/harness-terminal/ui` and registers `terminal.panel` with the same id, order and host inputs
2. `TerminalComponent` (exists) resolves its transport once when it opens: the `transport` input, then `TERMINAL_PTY_TRANSPORT` (door 1), then `TerminalPtyClient`
3. `TerminalPtyClient` (exists) calls the `/terminal/pty/sessions` routes with the owner and the bearer token
4. `TerminalController` (exists) answers with the frames declared once in `shared/contracts.ts`
5. out: `TerminalComponent` (exists) folds each frame and resets the emulator, as today

```mermaid
sequenceDiagram
    participant R as terminal-panel.registration
    participant T as TerminalComponent
    participant K as TERMINAL_PTY_TRANSPORT
    participant P as TerminalPtyClient
    participant C as TerminalController
    R->>T: 1. mount with sessionId, apiBaseUrl, apiToken
    T->>K: 2. no transport input, ask the app-wide token
    K-->>T: 2. an instance, or null
    T->>P: 3. null, so open through the default client
    P->>C: 3. POST /terminal/pty/sessions
    C-->>P: 4. snapshot frame
    P-->>T: 5. frame folded, emulator reset
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | PTY frame types are declared once in `shared/contracts.ts`; `backend/pty/types.ts` keeps only the spawn request and the runtime seam |
| settings model | `TerminalSettings` default values come from `TERMINAL_DEFAULTS` in `shared/constants/defaults.ts`, not from the server environment object; `backend/config.ts` accumulates the same constant |
| package | `@decaf-ts/harness-terminal` exports `./bundle` from `backend/bundle` and `./ui` from the `shared` build until the ng-packagr build exists; `src/ui` leaves the plugin `tsc` build; dependencies split by layer |
| app build | `tsconfig` paths and includes, `angular.json` test include, `tailwind.css` source, `esbuild.config.mjs` peer resolution |
| stored data | nothing to migrate |
| readers | the Workspace right panel and Settings read the same component and model |

Data: none - no stored entity is read or written differently.

## Surface

None - no HTTP route is added or changed. The TypeScript surface of the `ui` entry is door 1.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Public transport API of `@decaf-ts/harness-terminal/ui` | `transport = input<TerminalPtyTransport \| undefined>(undefined)`; `TERMINAL_PTY_TRANSPORT = new InjectionToken<TerminalPtyTransport>("TERMINAL_PTY_TRANSPORT")`; `provideTerminalPtyTransport<T extends TerminalPtyTransport>(clazz: Type<T>): EnvironmentProviders` returning `makeEnvironmentProviders([{ provide: TERMINAL_PTY_TRANSPORT, useClass: clazz }])` | the token holding the class, as `DECAF_MODEL_TRANSACTION_HANDLER` does: that handler is built with its host directive, a transport has no host, and a class the component builds itself cannot inject `HttpClient` or a token service |
| 2. Package subpaths of `@decaf-ts/harness-terminal` | `./bundle` -> `lib/{esm,cjs,types}/backend/bundle.*`; `./ui` -> `lib/{esm,cjs,types}/shared/index.*` until the ng-packagr follow-up | compiling `src/ui` with the plugin `tsc`: it fails on `rootDir` through `@decaf-ts/harness/shared` and would publish an Angular component whose `templateUrl` is not packaged |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The plugin has the agreed tree (P1)

The terminal package holds `shared/`, `backend/` and `ui/` and nothing else.

**Acceptance Criteria**

1. The `plugins/terminal/src` folder SHALL contain exactly the 39 files of `## Target tree`
2. The repository SHALL contain no `src/ui/terminal` folder and no reference to `@harness/terminal` or `ui/terminal` outside `workdocs/ai/{analisys,artifacts,reports,specs}`
3. The `ui/` layer SHALL import only its own files, `../shared`, `@decaf-ts/harness/shared`, `@harness/*`, `@angular/*`, `@ngx-translate/core` and `@decaf-ts/for-angular*`
   - `../backend/x` → violation; `@decaf-ts/harness-files/ui` → violation; a path into `src/frontend` → violation
4. The `shared/` layer SHALL import no `node:*`, `@nestjs/*`, `@angular/*`, `@decaf-ts/logging`, `../ui` or `../backend` module
5. The plugin `package.json` SHALL list in `dependencies` only packages that `shared/` imports, and every package used only by `backend/` or `ui/`, plus `@xterm/xterm` and `@xterm/addon-fit`, as an optional peer
6. The plugin `exports` SHALL have every `lib` target map to an existing source file that the plugin `tsconfig.json` compiles
   - `./bundle` → `src/backend/bundle.ts`; `./ui` → `src/shared/index.ts`
7. WHEN `TerminalSettings` is created with no data THEN the system SHALL give the values of `TERMINAL_DEFAULTS`: questions, approval and surface enabled, both timeouts `300000`
8. WHILE no `TERMINAL__*` variable is set the `TerminalEnvironment.terminal` object SHALL hold the same `TERMINAL_DEFAULTS` values, and a set variable SHALL still override it
   - `TERMINAL__APPROVAL__TIMEOUT_MS=80` → an unanswered approval is denied after 80 ms

### S2: The app consumes the plugin entry and behaves as before (P1)

The Workspace terminal works from `@decaf-ts/harness-terminal/ui`.

**Acceptance Criteria**

9. The frontend SHALL resolve `@decaf-ts/harness-terminal/ui` to `plugins/terminal/src/ui/public-api.ts` in the app, spec and build TypeScript configs, and `tailwind.css` SHALL scan `plugins/terminal/src/ui`
10. WHEN the frontend test runner lists its tests with no filter THEN the output SHALL name the four specs of `plugins/terminal/src/ui`
11. The 26 tests of the three moved spec files SHALL pass unchanged except for import paths
12. WHEN a user opens the Terminal card THEN the system SHALL mount `ngx-decaf-terminal` with the emulator, registered as `terminal.panel`, order 30, host inputs `sessionId`, `apiBaseUrl`, `apiToken`
13. The Angular application build SHALL finish with exit code 0
14. The `/terminal/interactions` and `/terminal/pty` server behaviour SHALL stay as the existing unit and integration suites describe it
15. WHEN a user types `echo plugin-ui-ok` in the running app terminal THEN the screen SHALL show `plugin-ui-ok`, and the Terminal section of Settings SHALL show the same fields and values as before the move

### S3: The transport can be replaced (P1)

Another Angular app plugs its own PTY backend.

**Acceptance Criteria**

16. WHERE `provideTerminalPtyTransport(Class)` is provided, WHEN the terminal opens with no `transport` input THEN the system SHALL open the session through the instance of that class and send no HTTP request
17. WHERE both exist, WHEN the terminal opens THEN the system SHALL use the `transport` input and never call the app-wide one
18. WHEN neither exists THEN the system SHALL use `TerminalPtyClient` with `apiBaseUrl` and `apiToken`
19. IF the `transport` input changes after the terminal opened THEN the system SHALL keep the transport resolved at open
20. The `ui` entry SHALL export `TerminalComponent`, `TERMINAL_PTY_TRANSPORT`, `provideTerminalPtyTransport`, `TerminalPtyClient`, `HarnessTerminalHttpError`, `HarnessTerminalClientError`, the types `TerminalPtyClientOptions`, `TerminalPtyTransport` and the PTY frames, and every name `ui/index.ts` exports today

### S4: The documents say where the terminal lives (P1)

No live document sends the next person to the old place.

**Acceptance Criteria**

21. The `AGENTS.md`, `PARITY.md`, `workdocs/ai/skills/harness-ui-components/SKILL.md`, `workdocs/ai/skills/harness-plugin/SKILL.md` and `plugins/terminal/{AGENTS.md,README.md}` files SHALL describe the terminal UI in `plugins/terminal/src/ui` and the `@decaf-ts/harness-terminal/ui` import

## Out of scope

| Excluded | Why |
| --- | --- |
| ng-packagr build of `plugins/terminal/src/ui` | `TICKET-22-12-2026-01`, follow-up shown to the owner; `ng-packagr` is not installed here |
| Streaming or `subscribe` in the transport | owner: not in this pilot |
| `DcfHarness*` rename of existing classes | `TICKET-21-12-2026-21` |
| Closing a session whose open is still in flight when the tab closes | `BUG-21-12-2026-24`, behaviour must not change here |
| The other `src/ui` specs that no runner discovers | `TICKET-20-12-2026-04` |
| `plugins/browser/**` | parallel task |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Where the xterm packages are declared | optional peers of the plugin, and still `dependencies` of the root package | npm does not install optional peers, so removing them from the root loses the terminal on a clean install; the root is the app that supplies the peer, and spec C18 asserts it | n |
| Token value | an instance through `useClass`, so a transport can use DI | analysis section 3.4 consumer 3 shows this exact provider | n |
| `./ui` package subpath until ng-packagr | served from the `shared` build | keeps every name and the served `/plugins/:id/ui/index.js` module that exist today; the app reaches the component through TypeScript paths | n |
| `TerminalSettings` no longer mirrors `TERMINAL__*` overrides in Node | defaults constant | `shared/` cannot import `backend/config.ts`; the only reader is the browser, where no override exists | n |
| Type shim `terminal-ui.d.ts` as in `browser` | none, map the source directly | the registration spec needs the real class; the three typechecks pass with the source mapping | n |
| `ui` entry file name | `public-api.ts` | analysis section 3.1; the skill accepts both names | n |

**Open questions:** none - all resolved or logged above.

## Sources

- `workdocs/ai/artifacts/HANDOFF-21-12-2026-06-terminal-plugin-owned-ui-pilot.md` - task source
- `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` sections 3.1, 3.2, 3.5 - target tree, allowed imports, required changes
- Owner agreement on the transport, relayed by the orchestrator - input, injectable, precedence and helper
- `evidence/BASELINE.md`, `evidence/SPIKE.md` - measured by the planner
