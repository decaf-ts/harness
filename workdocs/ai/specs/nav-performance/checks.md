# Navigation performance checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/core/src plugins/workspaces/src plugins/providers/src plugins/open-in-app/src plugins/remote/src src/frontend/src/app src/backend src/shared`
Run route: `NO_COLOR=1 npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts' 'src/app/components/main/*.spec.ts' 'src/app/services/page-slots*.spec.ts'`
Run warm: `NO_COLOR=1 npm run test:frontend -- 'src/app/start/*.spec.ts' '../../../plugins/core/src/ui/plugin/*.spec.ts'`
Run section: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/workspaces/src/ui/helpers/settings-section.spec.ts' '../../../plugins/providers/src/cli/ui/services/cli.service.spec.ts'`
Run cache: `npx vitest run tests/unit/plugins/core/read-cache.test.ts tests/unit/plugins/core/connection.test.ts --reporter=verbose`
Run server: `npx vitest run tests/integration/server/settings-updates.test.ts tests/integration/server/updates.test.ts --reporter=verbose`
Run parallel: `npx vitest run tests/unit/server/parallel-reads.test.ts tests/unit/server/runner-service.test.ts --reporter=verbose`
Run remote: `npx vitest run tests/integration/server/remote-device-routes.test.ts tests/integration/server/remote-access-change.test.ts --reporter=verbose`
Run splash: `npx playwright test -c desktop/tests/playwright.config.ts browser-splash.spec.ts --reporter=list`
Run shell: `cargo test --manifest-path desktop/src-tauri/Cargo.toml page_ready`
Plan: `workdocs/ai/specs/nav-performance/plan.md`

40 checks in 4 slices · 6 one-way doors · 0 open. The names after `|` are names to write: the test must carry them.

## Checks

### S1 - Settings is one page

**C1** - Four sections opened in sequence create and mount 1 Settings page (AC 1)
Proof: run route | ✓ settings route > four sections keep one page

**C2** - Leaving Settings and returning to another section keeps at most 1 page mounted (AC 2)
Proof: run route | ✓ settings route > leaving and returning keeps one page

**C3** - Back and forward show the section of the address (AC 3)
Proof: run route | ✓ settings route > back and forward follow the address

**C4** - Direct addresses open their section: `/settings`, `/settings/remote`, `/settings/providers#usage`, unknown key (AC 4)
Proof: run route | ✓ settings route > direct addresses

**C5** - A new section starts at the top and a new `#tab` keeps the position (AC 5)
Proof: run route | ✓ settings route > scroll on section and on tab

**C6** - The Settings menu stays across sections and leaves with the page (AC 6)
Proof: run route | ✓ settings route > menu slot across sections

### S2 - independent reads run together

**C7** - The 4 reads of the Workspace section start before any answer (AC 7)
Proof: run section | ✓ workspace section > starts its four reads together

**C8** - Each failure keeps its fallback, and failed workspace settings reject (AC 8)
Proof: run section | ✓ workspace section > keeps the fallback of each read

**C9** - A section with no plugin does not wait for the statuses; one of a plugin that is off is asked nothing (AC 9)
Proof: run route | ✓ SettingsMenuService load > waits for the statuses only for a plugin section

**C10** - Remote state, runner snapshot and CLI profiles start their reads together and answer the same body (AC 10)
Proof: run parallel | ✓ parallel reads > remote state, runner snapshot and cli profiles

### S3 - read cache

**C11** - 5 callers share 1 request, and a caller after a drop starts another (AC 11)
Proof: run cache | ✓ read cache > shares a read in flight

**C12** - A held key answers with 0 requests (AC 12)
Proof: run cache | ✓ read cache > answers a held key with no request

**C13** - `changed()` drops all the keys of its item and no other (AC 13)
Proof: run cache | ✓ read cache > changed drops its item only

**C14** - An answer that lands after a drop is given and not kept (AC 14)
Proof: run cache | ✓ read cache > a late answer is not kept

**C15** - A failed read rejects its callers and is not kept (AC 15)
Proof: run cache | ✓ read cache > a failure is not kept

**C16** - `lost`, `rest(true)` and another bearer token drop everything (AC 16)
Proof: run cache | ✓ read cache > lost, rest and token drop everything

**C17** - With no connection yet the read runs at once, also when the preferences wait on it (AC 17)
Proof: run cache | ✓ read cache > passes through before the connection exists

**C18** - Changing a received object leaves the held value as it was (AC 18)
Proof: run cache | ✓ read cache > callers get their own copy

**C19** - A save, accepted or refused, makes the next read ask the server (AC 19)
Proof: run cache | ✓ read cache > an own write drops its item

**C20** - Each write of the plan's list announces its item (AC 20)
Proof: run server | ✓ settings updates > every write announces its item

**C21** - Reading a CLI twice with nothing changed announces nothing (AC 21)
Proof: run server | ✓ settings updates > reading a cli announces nothing

**C22** - Saving another field does not resolve the work folder again (AC 22)
Proof: run server | ✓ settings updates > work folder follows its own field only

**C23** - A remote page holds only the allowed items and a limited device is refused the other three (AC 23)
Proof: run cache | ✓ read cache > a remote page holds only device items
Proof: run remote | ✓ limited device follows only its settings items

**C24** - Focus drops `Cli` and `OpenInApp` after 30 s and warms them in the background (AC 24)
Proof: run cache | ✓ read cache > focus drops old outside data

**C25** - Refresh of the CLIs asks the server with held values (AC 25)
Proof: run section | ✓ cli service > refresh asks the server again

**C26** - The second visit to General makes 0 requests to the held routes, on the running product (AC 26)
Proof: walk - private instance of the live scenario in `REVIEWER-PROMPT.md`, save `evidence/after-requests.json`

### S4 - warm start behind one splash

**C27** - The splash is drawn with every script of the application blocked (AC 27)
Proof: run splash | ✓ browser splash is drawn before the application

**C28** - The splash leaves when the first route and the warm reads ended (AC 28)
Proof: run warm | ✓ start > leaves after the first route and the warm reads

**C29** - A read that never answers releases the splash at 3000 ms (AC 29)
Proof: run warm | ✓ start > leaves at the time limit

**C30** - A failed read and a failed start remove the splash (AC 30)
Proof: run warm | ✓ start > leaves after a failure

**C31** - With the script missing the splash leaves in 10000 ms at most (AC 30)
Proof: run splash | ✓ browser splash leaves when the script is missing

**C32** - A `background` read does not hold the splash (AC 31)
Proof: run warm | ✓ start > a background read does not hold it

**C33** - A plugin that is off is asked nothing (AC 32)
Proof: run warm | ✓ start > a plugin that is off warms nothing

**C34** - The SSE connection of a hidden page rests only after the warm reads (AC 33)
Proof: run cache | ✓ connection of the page > rests after the warm reads

**C35** - The desktop page draws no splash (AC 34)
Proof: run splash | ✓ browser splash is not drawn in the desktop application

**C36** - The shell waits for `page_ready` or its limit, keeps a hidden start hidden and refuses another window or origin (AC 35, AC 36, AC 37, AC 38)
Proof: run shell | test app::tests::page_ready_rules ... ok

**C37** - On the real shell one splash is seen, then the painted window; without `page_ready` the window shows after the limit (AC 35, AC 36)
Proof: `SMOKE_ONLY=check_page_ready bash desktop/scripts/smoke-linux.sh`

**C38** - The splash is a named status, follows the stored theme and stays still under reduced motion (AC 39)
Proof: run splash | ✓ browser splash name, theme and reduced motion

### Existing behaviour the change touches

**C39** - The updates connection keeps its rules: sharing, type, rest, hello and lost (AC 16)
Proof: run cache | ✓ connection of the page > C03 hidden and seen
Proof: run server | ✓ C33 a hidden page lets go of its SSE stream

**C40** - Plugins and settings layouts keep their structure contract (AC 20)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/persistent-connections.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/remote-policy.test.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| Landing doors (6) | settings route C1 · read contract C12 · update sources C20 · warm contract C33 · desktop command C36 · page global C23 | - |
| direct addresses, AC 4 (4) | `/settings` C4 · `/settings/remote` C4 · `/settings/providers#usage` C4 · unknown key C4 | - |
| reads of the Workspace section (4) | `workspaceSettings` C8 · `aiProviders` C8 · `providerDefault` C8 · applications C8 | - |
| server reads made parallel (3) | remote state C10 · runner snapshot C10 · CLI profiles C10 | - |
| held items (7) | `GeneralSettings` C20 · `WorkspaceSettings` C20 · `Plugins` C20 · `Providers` C20 · `AiProviders` C20 · `Cli` C20 · `OpenInApp` C24 | - |
| writes that announce, AC 20 (11) | general C20 · workspace C20 · PIN C20 · provider created C20 · provider changed C20 · provider removed C20 · default model C20 · plugin on or off C20 · CLI on or off C20 · profile created or renamed C20 · profile removed C20 | - |
| reasons to drop (8) | `changed` C13 · own write C19 · `lost` C16 · `rest` C16 · token C16 · age on focus C24 · Refresh C25 · failed read C15 | - |
| ways the splash leaves (5) | done C28 · limit C29 · failed read C30 · failed start C30 · missing script C31 | - |
| shell outcomes (5) | `page_ready` C36 · limit C36 · hidden start C36 · other window C36 · other origin C36 | - |
| items of a limited device (7) | `GeneralSettings` C23 · `WorkspaceSettings` C23 · `AiProviders` C23 · `Plugins` C23 · `Providers` refused C23 · `Cli` refused C23 · `OpenInApp` refused C23 | - |

## Swept

- validation: C36
- failure modes: C8, C15, C30, C31
- idempotency: C11
- authorization: C23, C36
- concurrency: C11, C14, C19
- data lifecycle: C13, C16, C24
- dependency failure: C17, C29
- state transitions: C12, C16, C34
- observability: n/a - the request counts of C26 are the measure and nothing new is logged

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
