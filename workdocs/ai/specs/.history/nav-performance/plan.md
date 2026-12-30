# Navigation performance: one Settings page, parallel reads, read cache, warm start

**Approved**: 2026-12-30 - user: "faz o router strategy, esse do paralelizar (ja olharia outros pontos que precisam), o cache e aquecimento do boot (isso vai exigir um splash screen no browser, pra nao dar gargalo de entrada la) (como no app desktop temos o spash do tauri, presumo nao precise nele)" (team mode: plan review waived; verification is the team reviewer's)

**Scope cut (owner, 2026-12-30):** slices S3 (read cache) and S4 (warm start behind one splash) were cut by the owner and are not built. A partial S3 stays in `git stash`; all of S4 is dropped. Only S1 (one Settings page) and S2 (independent reads run together) were delivered; the S3 and S4 criteria stay below as the record of the original spec.

**Light design (owner, 2026-12-30):** S3 and S4 were reopened in a lighter form with **no server change**: no update sources and no announcements. `ReadCache` (`plugins/core/src/ui/connection/ReadCache.ts`, no Angular) is held in memory and exposed by `connection.service.ts` as `HARNESS_UPDATES.read(name, key, load)` / `drop(name)` and the root `HARNESS_READS` token. Reads in flight of one key share one request; a failed read is not kept; a read dropped while in flight is not kept; callers get a copy; a changed bearer token drops everything. The page drops an item when its own save/action ends (also on failure), on Refresh of the CLIs, and when the screen turns a plugin on or off (the plugin list and the items of that plugin). Held and warmed holding the splash: general settings, workspace settings, provider default and the plugin list. Held and warmed in the background (never holding the splash): the CLI list and status and the open-in-app applications. Not held and not warmed: `/providers` and `/ai/providers`; never conversation, files, git, terminal or secrets. Plugins name their warm reads in `HarnessPlugin.warm()` (empty by default, none for a plugin that is off); the start owner `src/frontend/src/app/start/start.service.ts` runs them after the first ended route and releases the static splash of `index.html` when the non-background reads settle, at most 3000 ms after the first route, never blocked by a failure (10000 ms fail-safe). The desktop page draws no splash (`HARNESS_DESKTOP` hides it before first paint); its shell keeps the main window hidden and the Tauri splash up until `page_ready` or its 10 s limit, and a hidden start stays hidden. Items that depended on `changed()`, `lost()` or `rest()` are dropped, as are the server announcements of S3a (C20–C24) and C34; the remaining S3/S4 checks apply to this lighter form.

## Problem

Each Settings section opened keeps another whole page mounted: the DOM grows from 1430 to 3261 and 3632 elements as sections are visited, with the earlier pages hidden and still alive. Each visit also reads the same data again: opening General makes 19 requests, `general-settings` five times and `workspace-settings` twice, and several of them wait for one another without needing to. Whoever uses Settings pays with a slow change of section, most of all in the desktop application. The numbers are in `workdocs/ai/reports/REPORT-30-12-2026-dmc-performance.md`.

When this ships, Settings is one page whose content changes, data already read is shown without asking the server again, and the first entry happens behind one splash while that data is read.

## Shape

This reuses the default `IonicRouteStrategy`, the updates entry (`observe()`, `UpdateSourceService`), the decaf event bus and the Tauri splash; nothing of them is duplicated. The rules that change an outcome (what is held, what is dropped, when the splash leaves) run in classes without a template, reached by Vitest: `ReadCache` in Node, the start owner in the Angular runner, the window rules in Rust tests.

1. person opens `/settings/<key>` -> `AppRoutes` (exists) - one parent route `settings` holds the page, its children only match the address (door 1)
2. `SettingsMenuService` (exists) - reads the section from the address and asks its values
3. a client such as `HarnessApiClient` (exists) - asks `HarnessUpdates.read(name, key, load)` (door 2) instead of the network
4. `ConnectionAdapter` (exists) - `ReadCache` (new) inside it answers a held value, joins a read in flight or runs `load`
5. `UpdateSourceService` (exists) - says `changed` for the item (door 3); `ReadCache` drops what it held for it
6. `HarnessPlugin.warm()` (door 4) - at start each plugin that is on names its reads; the start owner (new) runs them
7. out: the browser splash leaves the page, or `page_ready` (door 5) makes the desktop shell show the main window and close its splash

```mermaid
flowchart TD
    P[person] -->|1| R[AppRoutes]
    R -->|2| S[SettingsMenuService]
    S -->|3| C[HarnessApiClient]
    C -->|"3 HarnessUpdates.read(name, key, load)"| A[ConnectionAdapter]
    A -->|4 ReadCache: held or shared| S
    A -->|4 ReadCache: nothing held| N[(server)]
    U[UpdateSourceService] -->|5 changed| A
    W[HarnessPlugin.warm] -->|6| A
    W -->|7 browser: done or limit| B((splash leaves))
    W -->|7 desktop: page_ready or limit| T((shell shows the window))
```

**What `ReadCache` holds.** Values in memory, by item name and then by key (the route). A value is kept only when all of this is true: the item had its first `changed()`, the read began after that, nothing dropped the item during the read, and the read succeeded. Everything else is a plain request. A drop raises the version of the item, so a late answer is given to who asked and is not kept.

| It drops | When |
| --- | --- |
| one item | `changed()` of it, or an own write of it ended (also a failed one) |
| every item | WebSocket `lost()`, SSE `rest(true)`, a different bearer token |
| `Cli` and `OpenInApp` | the window is focused or seen again and the value is older than 30 s, or Refresh is pressed |

**Which routes are held.** Only these; conversation, files, git and terminal never.

| Item | Routes | Who announces it |
| --- | --- | --- |
| `GeneralSettings` | `/general-settings` | `GeneralSettingsService.save` - missing today |
| `WorkspaceSettings` | `/workspace-settings` | `WorkspaceSettingsService.save` for every field and `setPin` - today only when `workFolder` changes |
| `Plugins` | `/plugins` | the `plugin.catalog` channel - exists |
| `Providers` | `/providers`, `/providers/default` | `provider/catalog-changed` and `provider/default-changed` - exist |
| `AiProviders` | `/ai/providers` | `LlmSelector`, on each change of its providers - missing today |
| `Cli` | `/cli`, `/cli/:id` | `CliService` and `CliProfiles`, only on a real difference - missing today |
| `OpenInApp` | `/open-in-app/apps` | nobody can: programs are installed outside the harness; age, focus and Refresh |

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `workspace/settings` meant "the work folder changed", now means "these `fields` were saved" - `src/backend/plugins/builtin/base.bundle.ts:844` branches on it and must filter by `workFolder` |
| stored data | nothing to migrate |
| readers | `settings-section.ts`, preferences, notices, Providers, CLIs, open-in-app, the agents and git screens and the composer read through the held values |

Data: none - nothing stored is touched; the held values live in the memory of the page.

```mermaid
stateDiagram-v2
    [*] --> Unwatched
    Unwatched --> Watched : first changed()
    Watched --> Held : a read that began while watched succeeds
    Held --> Watched : changed(), own write, age
    Held --> Unwatched : lost, rest, token
    Watched --> Unwatched : lost, rest, token
```

## Surface

None - nothing consumed outside: no HTTP route is added and none changes its answer.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Settings route | `{ path: "settings", loadComponent: DcfPageComponent, data: { fullscreen: true, card: "blank", route: "/settings" }, children: [{ path: "", pathMatch: "full" }, { path: ":plugin" }] }` with the default `IonicRouteStrategy` | a strategy derived from `IonicRouteStrategy`: Ionic keys the view by its first address, so leaving Settings and returning to another section mounts another page (3 mounted in the prototype) |
| 2. Read contract | `HarnessUpdates.read<T>(name: string, key: string, load: () => Promise<T>): Promise<T>` and `HarnessUpdates.drop(name: string): void` | a cache in each client or an HTTP interceptor: neither sees `changed`, `lost` and `rest`, and the plain `fetch` clients bypass an interceptor |
| 3. Update sources | names of the table above, one item `all` each, built by `changeSource(name, subscribe)` of `src/shared/updates.ts`; `GeneralSettings`, `WorkspaceSettings`, `AiProviders` and `Plugins` join `DEVICE_UPDATE_SOURCES` | one source for everything: any save would drop every held value, and a limited device would be told about data it may not read |
| 4. Warm contract | `HarnessPlugin.warm(): readonly WarmRead[]`, `WarmRead = { load: () => Promise<unknown>; background?: boolean }`, empty by default, run inside the injector of the plugin | a list in the core: the core would name its plugins, and would ask routes of a plugin that is off |
| 5. Desktop command | `page_ready()` in `build.rs`, `lib.rs` and `capabilities/main.json` (`allow-page-ready`), accepted from window `main` at the app origin only | closing the splash on page load: the load event comes before Angular started and before anything was read |
| 6. Page global | `globalThis.HARNESS_REMOTE = true`, written by `injectRemoteApi` for the remote entry only | asking the server for the access: one more request at start, and wrong again after the person changes it |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Settings is one page (P1)

Moving between sections, or leaving and coming back, never mounts a second Settings page.

**Acceptance Criteria**

1. WHEN the person opens `/settings`, `/settings/general`, `/settings/providers` and `/settings/agents` in sequence THEN the system SHALL have exactly 1 Settings page created and mounted
2. WHEN the person leaves Settings for another page and opens a different section THEN the system SHALL have at most 1 Settings page mounted
   - agents, then `/work`, then `/settings/git` → 1; the derived strategy gives 2 here
3. WHEN the person goes back or forward in the browser THEN the system SHALL show the section of the address, with `/settings/<key>` in the address bar
4. WHEN an address is opened directly THEN the system SHALL show its section
   - `/settings` → the first section of the menu; `/settings/remote` → Remote; `/settings/providers#usage` → the Usage section, as today; an unknown key → the not found state
5. WHEN the section changes THEN the system SHALL put the content at the top, and SHALL keep the position when only the `#tab` changes
6. WHILE any section is open the system SHALL keep the Settings menu in the sidebar, and WHEN the person leaves Settings THEN the system SHALL remove it

### S2: independent reads run together (P1)

No request waits for another whose answer it does not use.

**Acceptance Criteria**

7. WHEN the Workspace section loads THEN the system SHALL start `workspaceSettings`, `aiProviders`, `providerDefault` and the applications read before any of them answers
8. IF `aiProviders`, `providerDefault` or the applications read fails THEN the system SHALL open the section with the same fallback as today, and IF `workspaceSettings` fails THEN the section SHALL show its error
9. WHEN a section with no `plugin` loads THEN the system SHALL start its values without waiting for the plugin statuses, and WHERE the section belongs to a plugin the system SHALL still wait for the statuses, so that a plugin that is off is asked nothing
10. WHEN the server answers the remote state, the runner snapshot or the CLI profiles THEN it SHALL start their independent reads together and answer the same body as today

### S3: read cache of the shared connection (P1)

What was read is shown again without a request, and never after it changed.

**Acceptance Criteria**

11. WHILE a read of a key is in flight the system SHALL give the same request to every caller of that key
    - 5 simultaneous callers → 1 request; a caller after a drop → a new request
12. WHILE an item is watched and nothing changed it, WHEN a held key is read THEN the system SHALL answer with 0 requests
13. WHEN `changed()` arrives for an item THEN the system SHALL drop every key of that item and no other item
14. IF the item is dropped while a read is in flight THEN the system SHALL answer the callers of that read and SHALL NOT keep the value
15. IF a read fails THEN the system SHALL reject its callers and keep nothing
16. WHEN the connection is lost, rests while the page is hidden, or the bearer token differs THEN the system SHALL drop every held value
17. WHILE the shared connection does not exist yet the system SHALL run the read directly, with no wait
    - the preferences read their settings before the connection knows its type → no deadlock
18. WHEN a caller changes the object it received THEN the system SHALL keep the held value as the server sent it
19. WHEN the page saves an item, with success or not, THEN the next read of that item SHALL ask the server
20. WHEN a write ends on the server THEN the system SHALL announce its item to every page
    - general settings saved; a workspace setting other than `workFolder` saved; PIN set; provider created, changed, removed; default model changed; plugin turned on or off; CLI turned on or off; CLI profile created, renamed or removed
21. WHEN a CLI is read and nothing about it changed THEN the system SHALL announce nothing
22. WHEN `workFolder` is not among the saved fields THEN the system SHALL NOT resolve the work folder again
23. WHERE the page is served by the remote entry the system SHALL hold only the items of `DEVICE_UPDATE_SOURCES`, and a limited device SHALL be refused `Providers`, `Cli` and `OpenInApp`
24. WHEN the window is focused or seen again THEN the system SHALL drop `Cli` and `OpenInApp` values older than 30 s and warm them in the background
25. WHEN the person presses Refresh in the CLIs section THEN the system SHALL ask the server even with held values
26. WHEN General is opened a second time with nothing changed THEN the system SHALL make 0 requests to the routes of the table above

### S4: warm start behind one splash (P1)

The first entry shows one splash, and the first sections opened are already read.

**Acceptance Criteria**

27. WHEN the page is opened in a browser THEN the system SHALL draw the splash from `index.html`, before any script of the application
28. WHEN the first route ended and every warm read that is not `background` settled THEN the system SHALL remove the splash
29. IF the warm reads do not settle in 3000 ms after the first route ended THEN the system SHALL remove the splash and let them go on
30. IF a warm read fails, the application fails to start or its script does not load THEN the system SHALL remove the splash, in 10000 ms at most
31. WHILE a `background` read runs the system SHALL NOT hold the splash; the CLIs and the applications are `background`
32. WHILE a plugin is off the system SHALL run none of its warm reads
33. WHILE the page warms the system SHALL NOT let the SSE connection rest, hidden window included, and WHEN it ends in a hidden page the connection SHALL rest as today
34. WHERE the page is the desktop application the system SHALL draw no splash of its own
35. WHEN the desktop server is ready THEN the shell SHALL keep its splash and the main window hidden until `page_ready`, then show the window and close the splash
36. IF `page_ready` does not arrive in 10 s after the page began to load THEN the shell SHALL show the main window and close the splash
37. WHEN the application starts hidden in the tray THEN `page_ready` SHALL NOT show the main window
38. IF `page_ready` comes from another window or another origin THEN the shell SHALL refuse it
39. WHILE the splash is drawn the system SHALL expose it as a status named "Decaf Harness", follow the stored theme, and SHALL NOT animate under `prefers-reduced-motion`

## Out of scope

| Excluded | Why |
| --- | --- |
| page transition animation | excluded by the request |
| package size and start time of the server | owner: "tamanho do pacote e boot nao sao problemas" |
| CLI `list` then `get` in `cli.service.ts` | `get` needs the ids of `list`; the held values remove the repeated cost |
| ordered writes, home folder start, session, tool and git paths | their order is a rule, not an accident |
| `savedPin` and `pinRow` | they migrate the PIN; order matters |
| a cache kept on disk or in browser storage | memory only, by the request |
| a cache on the server | the page already holds the values; a second owner of the same decision |
| conversation, files, git and terminal data | excluded by the request |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| "router strategy" names the goal | reach one page with a parent route and the default strategy | the prototype proves the literal strategy still mounts up to 3 pages | n |
| the Tauri splash is enough | it is, only if it waits for the page | `app.rs:1141-1148` closes it when the server is ready, before the page is painted | n |
| a value may be old while an SSE stream is down | accept, until decaf reconnects and each item is told again | retry is 1 s to 10 s; by SSE the page is not told that the stream fell | n |
| another harness process on the same home saves settings | the page shows it after its next drop | today the page also keeps what it read when it opened | n |
| time limits | 3000 ms page, 10000 ms fail-safe and shell, 30 s age | never block the entry; constants beside `UPDATES_LIMITS` | n |
| look of the browser splash | the logo, name and spinner of `desktop/splash` | one look for the same moment; no new text to translate | n |
| `/plugins` changes only with the catalogue | hold it | the catalogue channel is what the screen already follows; if a test shows a field that changes without it, take `Plugins` out of the table | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Skills for this work

- `workdocs/ai/skills/harness-plugin` and `references/updates.md`, `references/decorators.md` - sources, `HarnessPlugin`, connection
- `workdocs/ai/skills/harness-ui-components` - what a plugin owns, transport of a client
- `workdocs/ai/skills/harness-settings` - the settings page and its sections
- `workdocs/ai/skills/harness-ui` - shared components and their guides
- `workdocs/ai/skills/decaf-angular` then `decaf-angular-pages` - route and page model
- `workdocs/ai/skills/decaf-angular-providers` - providers and initializers of the application
- `workdocs/ai/skills/decaf-angular-styling` and `decaf-code-smells` - the splash and any class
- `workdocs/ai/skills/decaf-angular-testing` - every `*.spec.ts`
- `workdocs/ai/skills/harness-consumer` - its guide must tell how another application takes the splash and the warm reads
- global `spec-lean` (`references/build.md`), `angular`, `vitest`, `typescript`, `accessibility-audit`

## Sources

- owner's request of 2026-12-30, quoted in the Approved line - binding - the four parts
- `workdocs/ai/reports/REPORT-30-12-2026-dmc-performance.md` - binding - the measured baseline
- `workdocs/ai/artifacts/TICKET-30-12-2026-01-cache-cli-and-provider-data-and-warm-it.md` - binding - CLI and provider data; closed by this spec
- `evidence/PROPOSALS.md` and `evidence/route-prototype.md` - binding - the shapes compared and the prototype
