# Implementer, step 0: a plugin says in its constructor how it connects

Do not start while `**Approved**` in `plan.md` is empty: reply `STATUS: BLOCKED - plan not approved`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S0, door 1),
`checks.md` (C1 to C7), `REPORT.md`. Only step 0: do not build door 2, door 3 or anything of Git.

## Skills, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md` and its `references/decorators.md`
2. `workdocs/ai/skills/harness-ui-components/SKILL.md` and its `references/transport.md`
3. `workdocs/ai/skills/harness-settings/SKILL.md`
4. `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing`, in `workdocs/ai/skills/`
5. global `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. Follow `## Regression test`: when `required`, the test comes with the slice, before the code.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run the live scenario on the surface; save `after-*` evidence. Run the affected gates (flow, "Gates"; and every `checks.md` proof on the spec route).
4. Report in `REPORT.md`: what was built, the data shape, deviations, flagged decisions, the scenario's result, `## Tokens`.

For this task the live scenario is `Run entry` of `checks.md` (the real server and the real adapter); the browser is the owner's.

## Slice 1 - the constructor and the own connection

`plugins/core/src/ui/plugin/plugin.ts`: `connection?: ConnectionType` leaves. In its place:

```ts
/** How the updates of a plugin travel; both optional. */
export interface HarnessPluginConnection {
  /** The type, whatever the stored setting says; without it the setting holds. */
  readonly type?: ConnectionType;
  /** A connection that no other plugin uses, for a continuous heavy flow. Default: it shares. */
  readonly own?: boolean;
}

/** What a plugin gives to the constructor of its base; a plugin with nothing special writes none. */
export interface HarnessPluginOptions {
  readonly connection?: HarnessPluginConnection;
}

// in HarnessPlugin
readonly connection: HarnessPluginConnection;

constructor({ connection }: HarnessPluginOptions = {}) {
  this.connection = { own: false, ...connection };
}
```

- `id`, `settings`, `layout`, `panels`, `texts`, `providers` stay as they are.
- `src/shared/updates.ts`: next to `connectionType`, one plain function for the key of a connection: `connectionKey(type, plugin, own)` is the type when it shares, `<type>:<plugin>` when it is its own.
- `connection.service.ts`: `for(connection: HarnessPluginConnection, plugin: string)`; the map of adapters is keyed by that text. Nothing else changes: the adapter is still made by the first `observe`, and it closes itself with its last item.
- `provide.ts`: `inject(DcfHarnessConnectionService).for(plugin.connection, plugin.id)`.
- `shell.ts` exports the two new types.
- `ConnectionAdapter.ts` and `WebSocketDispatcher.ts` do not change, except the comment "one for each page that asks for this type", which now also names a plugin with its own. The server does not change.
- `plugins/files/src/ui/plugin.ts` does not change: Files has nothing special, so it writes no constructor and shares.

Tests:
- `tests/unit/plugins/core/connection.test.ts`, new cases whose titles begin with `C01` and `C02`: the service in an injector of Node, with `plugins/core/src/ui/connection/ConnectionAdapter` replaced by a stub that counts (`vi.mock`). `openTab` of
  `tests/integration/frontend/live-channel.test.ts` shows how to make the injector; `HarnessPreferencesService` is a value with `loaded` and `general()`. C20 and C21, already there, stay.
- `tests/integration/server/updates.test.ts`, new case `C32` inside the `describe.each` of the two types: two adapters of the same type observe one folder, both are told, one leaves, the other is still told; the server saw 2 connections, then 1.
- `plugins/core/src/ui/plugin/plugin.spec.ts`: adjust "needs only its id" with `connection: { own: false }`, and one line for a constructor that gives both. No other front-end test is written.

Commit: `DECAF-895 feat(core): let a plugin say its connection in the constructor`

## Slice 2 - the structure test catches who opens a connection alone

`tests/unit/structure/persistent-connections.test.ts`. Today a new class that extends `DcfHarnessLiveStream` escapes the list, and the comments tell people to write one.

- One closed list with the 11 names there are: `agentic.run`, `browser.install`, `browser.view`, `files.extras`, `genui.engines`, `git.changes`, `notices`, `recovery`, `session`, `terminal`, `workflow.run`. Check them against the code.
  Test "the old live classes only get fewer": the names of the server classes and of the client classes are exactly that list, and the number of client files that declare such a class is its length, so that a class without a readable name does not escape.
- Test "writes its connection only in the constructor": no `plugins/*/src/ui/plugin.ts`, the dummy included, has a property `connection`.
- The failure messages of the client lists, and the comments of `OLD_CLIENT_STREAMS` and `OLD_SERVER_STREAMS`, say what to do instead: `HARNESS_UPDATES.observe` in the screen, a source in `harness-update-sources`; skill `harness-plugin`, `references/updates.md`.
- Never loosen a rule. Prove each new one by breaking it once by hand, and write in `REPORT.md` what you saw.

Commit: `DECAF-895 test(structure): refuse a plugin that opens a connection by itself`

## Slice 3 - whoever makes a plugin decides alone

New `workdocs/ai/skills/harness-plugin/references/updates.md`, at most 90 lines, in this order:

1. The rule in one line: a small notice shares, a continuous heavy flow has its own.
2. The table:

   | What the screen receives by itself | In the plugin class | If you choose wrong |
   | --- | --- | --- |
   | something changed; a status; the progress of a job; the text of a conversation | nothing: no constructor | with `own`, one more connection for each tab: by SSE a browser gives six to a server, for all its tabs, and then pages stay loading |
   | a continuous heavy flow: output of a program, images | `super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } })` | shared, it fills the queue: above 1 MiB not read the connection is cut, and everything that shares it stops and comes back |
   | the answer to a click | no update: an ordinary request | a connection open for nothing |

3. `type`: leave it out, and the setting of the user holds. Give it only when the flow cannot work with the other one, and say why in the comment of the constructor.
4. The constructor in full, with its import (`CONNECTION_TYPE` of `@decaf-ts/harness/shared`).
5. The screen: `inject(HARNESS_UPDATES).observe(name, id, changed)`. `changed` also comes once when the item starts and after each drop, so the screen reads the item there and has no code of reconnection. To change item, observe the new one before leaving the old one. Stop on destroy.
6. The server: the source `{ name, check(id), open(id, changed) }`, registered inside `ctx.effect`; `check` refuses what the caller may not see. Example: `plugins/files/src/backend/updates/FolderUpdateSource.ts`.
7. Never: `WebSocket`, `EventSource`, `readSseStream` or a `fetch` of an event stream in a screen or plugin; an address or a type in a screen; `registerLive`, `LiveStream`, `DcfHarnessLiveStream`, `LIVE_TRANSPORT` or `enableSse` in new code; asking again on a timer what an update can tell.

The others say the same in few words, or point there:

| File | Change |
| --- | --- |
| `workdocs/ai/skills/harness-plugin/SKILL.md` | row of `plugin.ts` in "What joins them" (the constructor); row "Tell a screen that something changed" (short, with the link); row "Live SSE frames" (not for new code); a row in "What to create"; one line in the checklist |
| `workdocs/ai/skills/harness-ui-components/references/transport.md` | a short section: what arrives by itself comes by `HARNESS_UPDATES`, never by the client of the component |
| `workdocs/ai/skills/harness-settings/SKILL.md` | only if it speaks of the connection; today it does not |
| `plugins/dummy/src/ui/plugin.ts`, `plugins/dummy/AGENTS.md` | in the comment of the class: it writes no constructor, so it shares; when to write one, and the link. No code, no second example |
| `plugins/creator/skills/creator/harness-ui-contrib/SKILL.md` | the rule and the constructor in full, in few lines: this skill also reaches people outside the repository, who cannot follow the link |
| `plugins/core/AGENTS.md`, `src/backend/core/AGENTS.md`, root `AGENTS.md` | where they describe `connection/`, `plugin.ts` and the old live classes: the constructor; the old classes take nothing new |
| `src/backend/plugins/AGENTS.md`, `workdocs/plugin-development.md` | `registerLive` and `enableSse`: not for new code, use a source of updates |
| `workdocs/ai/project/instructions.md` | "Live connection": the `override` line gives place to the constructor, now that it landed |
| `PARITY.md` | "Updates of a page" |
| `workdocs/ai/specs/STATE.md` | a new decision with the next free number for door 1; the last part of AD-095 is replaced by it |

Then `git grep -nE "override readonly connection|HarnessPlugin\.connection\?"`: only specs may be left. Other sessions edit some of these files: read each one again just before you edit it.

Commit: `DECAF-895 docs(skills): say who shares a connection and how a plugin asks for its own`

## Rules

- No constructor, option or class that the plan does not name: the owner refuses excess.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI; `git commit -- <own paths>`. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git, so there is nothing to stage.
- Forbidden: push, any install, `rm -rf`, `git stash`, `reset`, `rebase`, `amend`; opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`,
  `src/ui/harness/right-panel`, the shell of the application or `workdocs/ai/specs/features/shell-wrap`.
- NO browser: the owner looks at the screen. No test written just for the front end. One test run at a time; if another session is running tests, wait.
- The repository is public: no private name and no path outside it in a committed file.
- In a doubt, decide, go on and write `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

End: files changed, the result of each proof C1 to C7 and of the `Build` line, what the owner must try (row of step 0 in "Owner validation" of the plan), documented symbols, tokens or `not available`, and `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

- src/shared/updates.ts
- plugins/core/src/ui/plugin/plugin.ts
- plugins/core/src/ui/plugin/provide.ts
- plugins/core/src/ui/plugin/plugin.spec.ts
- plugins/core/src/ui/connection/connection.service.ts
- plugins/core/src/ui/connection/ConnectionAdapter.ts
- plugins/core/src/ui/connection/WebSocketDispatcher.ts
- plugins/core/src/ui/shell.ts
- plugins/core/AGENTS.md
- plugins/dummy/src/ui/plugin.ts
- plugins/dummy/AGENTS.md
- plugins/creator/skills/creator/harness-ui-contrib/SKILL.md
- tests/unit/plugins/core/connection.test.ts
- tests/unit/structure/persistent-connections.test.ts
- tests/integration/server/updates.test.ts
- workdocs/ai/skills/harness-plugin/SKILL.md
- workdocs/ai/skills/harness-plugin/references/updates.md
- workdocs/ai/skills/harness-ui-components/references/transport.md
- workdocs/ai/project/instructions.md
- workdocs/ai/specs/STATE.md
- workdocs/ai/specs/features/connections/REPORT.md
- workdocs/plugin-development.md
- src/backend/plugins/AGENTS.md
- src/backend/core/AGENTS.md
- AGENTS.md
- PARITY.md
