# AGENTS.md — `@decaf-ts/harness`

Client-server AI harness built on decaf-ts: a `for-nest` backend, a
`for-angular` frontend, and a framework-free, back-end-only core runtime.
Both sides share only `src/shared`.
Modeled functionally on the DeepSeek harness, implemented with decaf services,
decorated models, and injectable registries. The vendored `upstream/deepseek`
tree is a reference-only snapshot that is never modified and may be deleted by
the user after delivery (see Upstream reference): no runtime, build, or source
dependency may point at it.

## Project docs

`workdocs/ai/project/instructions.md` holds project-level conventions and
decisions (commit rules, scope boundaries). Read it before any non-trivial
work when it exists; the file is optional — its absence means there is
nothing extra to load.

`DESIGN.md` (symlink to `workdocs/ai/design/DESIGN.md`) is the application
design; update it with every token or menu change.

## Binding decisions

1. Client-server: `for-nest` backend + `for-angular` frontend. Electron is a
   later carrier; nothing in the architecture blocks it.
2. LLM seam is a `ClientBasedService` (`BaseLlmService`), not a decaf adapter.
   Core holds no vendor service, address, model or key name. The adapters belong
   to `@decaf-ts/harness-providers` (on by default): `ChatCompletionsLlmService`
   (protocol `openai-completions`) serves any provider id, and each provider of
   `openai-responses`, `anthropic-messages` or `google-generative-ai` gets its own
   over the AI SDK. `MockLlmService` (`mock`) is the offline one. A provider exists because the
   user registered it (one `CustomProvider` row with its protocol, address, key
   reference and models) or turned on a CLI of this computer (`CliProvider` row, no
   address or key), or the operator set `HARNESS__LLM__PROVIDER`,
   `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL`; a vendor key variable
   alone lists nothing and is never sent. The environment key goes only to the
   environment address, and a saved key never to a host it was not typed for. A
   message runs on the provider and model it names, which the session stores.
3. Persistence: `SessionEvent` log through decaf `ModelService`; fs adapter by
   default, RAM for unit tests, CouchDB switchable by config. A plugin with settings
   has **one** settings model (`@table`); a new option is a field of it. The optional
   account and its login sessions are `@table` models too (`Account`, `AccountSession`),
   and the sign-in forms are decorated models of the core plugin. Every start
   ensures one `harness_projects` row with id `default` (`ProjectService.ensureDefault`):
   the Default project, an ordinary project with no folder (`DEFAULT` or `DEFAULT-2`...
   as its key); folders with no project stay without one. Rules:
   skill `harness-settings`; storage in `harness-plugin`, `references/persistence.md`.
4. Plugins are npm packages with a `decaf.plugin` manifest, loaded by
   `PluginLoaderService` on top of `integrations-loader`; profile/bundle/patch
   layering is preserved.
5. Default UI targets the DeepSeek `dsh web` surface: session sidebar,
   conversation/chat, composer, tool/reasoning rendering, settings drawer.
6. Config uses `Environment.accumulate` nested `__` groups; immutable at runtime.
7. Screens live in the plugin that owns them (`plugins/<id>/src/ui`); chat components live in
   `plugins/chat/src/ui`; a generic layout component belongs to the `for-angular` library and is
   consumed as a published component.
8. Every harness service uses core `@service(...)`; `@injectable`/`@inject` are
   reserved for non-service values. Every public/protected service method takes
   trailing contextual args and resolves `{ log, ctx }` via `logCtx(...)`.
9. Primary keys are `@pk()` alone. `@column()` only where validation or
   persistence semantics are stacked; otherwise use `@prop()`. The fs-adapter
   round-trip test is the arbiter.
10. No dependency on `upstream/deepseek`; theme and assets are copied in.
11. `AGENTS.md` files record the current architecture only — no changelog.
12. The client transport implements for-angular `AgentChatTransport` and keeps
    the UI message/stream vocabulary AI-SDK-compatible; SSE frames stay internal.
13. Everything is tested through `@decaf-ts/utils/tests` reporting helpers; real
    adapters are preferred over mocks.
14. `upstream/deepseek` is a vendored, reference-only snapshot: never modified
    by any agent, build, or tooling. `PARITY.md` records the upstream→decaf
    transformation map and is kept updated on every harness change (see
    Upstream reference).
15. The approval mode of a session is server state (`PermissionPresetService`):
    `agent`/`edits`/`auto`/`full` map to the presets `ask`, `workspace-write`,
    `auto` and `danger-full-access`, re-applied before every tool call. A web
    conversation starts in `edits` (`HARNESS__SANDBOX__MODE` sets another
    default, which alone never skips a command prompt). A child session is never
    wider than its parent, and a schedule a session wrote never reaches a wider
    conversation; widening takes the same check as a human approval, or an
    approval when the model asks. Starting an agent whose mode is wider than the default
    takes it too, once a credential or the PIN is configured. With no credential configured, a server
    listening on this computer only takes Allow, Deny or a widening as it is,
    so a local process can also send it (the owner's choice); any other bind
    refuses. An optional PIN (Settings > General, off by default, only its
    hash kept, in the secret vault) is then asked. A configured
    credential stays required. In a confined mode no tool or sandboxed
    command writes the persistence root or the harness home, also when it
    sits inside the workspace; the folder of the session
    (`.harness/sessions/<id>`) stays writable. Without a usable sandbox runner
    a confined command stays refused; `shell` and `job_create` may ask
    (`sandbox_permissions`, `justification`) to run that one call wider. That always prompts, in every
    mode and guard mode, never passes to a later call, never takes a child above
    its parent, and says when the call runs without isolation. The same holds for
    `fs_write`, `fs_edit` or `str_replace` on a path that a link takes out of the
    workspace: the prompt shows the link and the real place, and Allow covers that
    place for that call. The persistence root, the harness home and the system
    and secret places of `workspace/paths.ts` behind a link are refused, not asked.
    An admitted remote device (`plugins/remote`, `src/backend/server/remote/`) comes in through the
    entry listener on `127.0.0.1` and counts as signed in at the guards. Its access is the
    `RemoteSettings.access` field, `full` (default) or `limited`, owned by
    `RemoteAccessService` (`harness-remote-access`): the remote plugin reads it once where settings
    load or save, the visitor admitted at the door carries it, and every guard asks that owner.
    Under `full` the device is the person at the computer: every route, update topic, live stream,
    WebSocket, terminal, approval and mode (including `full`, with the same PIN/credential question
    as the computer) answers as on the computer, settings, plugins, providers and remote control
    included; a conversation it opens has no `deviceOrigin` mark or lower ceiling; local-only rules
    see the local peer; the phone page lists devices and offers Leave. Under `limited` the S1 rules
    stay whole: the default-deny list `src/shared/remote/device-routes.ts` (terminal routes and jobs
    only while "Terminal on devices" is on), the mode ceiling from the configured catalog,
    `deviceOrigin` from limited requests and lineage, approvals of non-ordinary tools or past the
    ceiling waiting for the person at the computer (`via: "device"`, device name), and the
    configured credential and PIN questions. A change of the choice holds at once for open
    connections too. The entry itself is unchanged: nothing without an admitted device gets in,
    and admission, codes, limits, revocation, expiry and the address shown stay as they are.
    A paused or archived project starts nothing: `ProjectService.stopped` is the one answer every
    start asks, and `ProjectActionsService` pauses (with or without stopping what runs) and
    resumes it; a pause leaves the work that runs to its review and a task stopped by the pause
    starts again on resume.
    Signing in from the page: `GET /auth/session` answers `token` (whether the server has a token,
    never its value) with `admitted`, `account`, `session` and `limited` (whether the caller is an
    admitted remote device with limited access). The login screen lives in the
    application (`src/frontend/src/app/pages/login`, route `/login`): it draws the password form and,
    only when `token` is true, "Sign in with a token" opening the shared modal with the token form;
    both decorated forms, their handlers and the root `DcfHarnessAuthService` live in the core
    plugin (`@decaf-ts/harness-core/ui/shell`), so they draw with every plugin off. A typed token
    is checked with `GET /auth/session` before it is kept; a wrong token is told in the modal and
    not saved. An admitted caller opening `/login` directly is sent to the requested address and
    the login screen is not drawn. `signInGuard` covers every route but `login` (and redirect-only
    entries) and is attached once by `signInGuardedRoutes` in `app.config.ts`; the session answer is asked once,
    cached, re-asked on `401` (`harnessAuthInterceptor`) or a dropped updates connection, waits at
    most 5 s (`AUTH_SESSION_TIMEOUT_MS`), and no answer or a network error never sends the person
    to login while `503` opens `/login?reason=unreadable`. `returnTo` accepts only a path starting
    with one `/` without `\`, else Home; login and sign-out use a full page load. Settings > General
    has an Account block (`plugins/core/src/ui/components/account`, first tab, above the `sessionDays`
    field): with no account it creates one (user name, password and confirmation), with an account it
    shows the user name, changes the password (current, new and confirmation) and signs out; a
    mismatch or an out-of-bounds value marks its field and sends nothing; a limited device is told
    the account is managed on the computer and the server refuses its writes.
    `GeneralSettings.sessionDays` ("Stay signed in (days)", empty = installation default, 0 = no
    limit) stores the session lifetime; the core bundle registers `AccountService.useSessionDays`
    with the reader of that row, a shorter value prunes older sessions and applies to open ones on
    their next check. Credentials are
    carried in one place: the `fetch` wrapper installed in `main.ts` only when the API origin
    differs from the page origin, `withCredentials` in the API base interceptor, and the page's
    loopback name in `resolveHarnessApiBase` when both sides are loopback. `bin/patch-env.mjs`
    writes `apiToken: ''` whatever the environment holds, and the versioned `environment.ts` keeps
    it empty. The desktop shell sends the cookie of its main webview when it saves close-to-tray
    (`save_close_to_tray` in `desktop/src-tauri/src/app.rs`).

16. First-run onboarding: the route `/onboarding` (no menu, no header) draws the core window
    (`plugins/core/src/ui/components/onboarding`), which mounts the library `ngx-decaf-crud-wizard`
    changed only by `theme`, `locale` (`onboarding.wizard`), `handlers.pageChange` and the projected
    `[wizardActions]`. One page per panel of the slot `onboarding.step`, ordered by the panel's
    `order`: providers 10, `core.onboarding` (the plugins step) 20, `core.onboarding-settings`
    (the general settings) 25, `workspaces.onboarding` (the first workspace, skippable) 30,
    `core.account` (the account step, always skippable and never required, creating the account
    unless one exists) 40; `core` is
    the only plugin that names a slot (it owns the window). A step's `hooks` (`OnboardingStepHooks`)
    run in the injector of its plugin: `complete()` is the gate of Next, `action()` and `status()`
    draw the extra button and the status line, `leave()` gives the address after finishing the last
    step, `closed()` runs when the window is left without finishing. Skip (a step with
    `props.skippable`) on a middle step shows the next one without running the step's `complete()`
    and stores progress as Next does; on the last step it stores `done` like Finish and leaves.
    Finishing and Skip on the last step leave for the address of `leave()` of the last non-skipped
    step, else Home; the wizard's submit button reads "Finish"/"Concluir". A plugin says how the plugin step lists it in `decaf.plugin.onboarding` of its
    manifest (`{ order, optional, selected, title, description }`, both languages): no `optional` is
    information only, no `selected` is not ticked, absent is not listed; an invalid block is ignored
    with one warning. Progress is `GeneralSettings.onboarding`: `""` never opened, `"done"` finished,
    else the id of the panel to continue at (`/^[a-z][a-z0-9.-]{0,63}$/`).
    The guard of Home (`onboarding.guard.ts`) asks `DcfHarnessOnboardingService.homeEntry`: as soon as the
    general settings answer, `done` first, with a time limit that leads Home, `done` opens Home and asks
    for no provider; a step id opens the window; an empty value asks `HARNESS_PROVIDERS_API.aiProviders()`
    once per page load and opens the window when none is listed, while a step with `props.required` is
    registered; if a first run (nothing stored, no provider) answers after that time limit, while the person
    is still on untouched Home and in the same page load, the guard still opens the window (`lateFirstRun`,
    never for `done` or a stored value); nothing unreadable or failed opens it. The window calls `begin()` when it opens: a first
    run continues at the stored step and stores the id of the step shown before any step acts (each next
    id when Next shows its page; Back stores nothing; a refused write gives Home, marks the service
    blocked so it does not lead back, and a 403 never holds the person), and a reopened window (opened
    after the end, or from the row "First-run setup" of Settings > General) starts at step 1, keeps
    `done` and stores nothing. Finishing stores `done` before leaving for the address of `leave()` of
    the last non-skipped step (else Home); a refused `done` (not 403) keeps the page with its text and the next press tries only what
    is missing. Each opening has a number that closes the last one and drops its late answers; leaving
    replaces the window in history and the route coming back starts it anew. The window is always dark,
    with no theme selector; the application default theme is dark (`DEFAULT_THEME_MODE` of
    `ThemeModeService`, passed to `provideDecafDarkMode`, dark first paint in `index.html`), holds when
    the system changes while the app runs, while a stored light, dark or `system` choice (stored
    explicitly) keeps its scheme; `color-scheme` follows the palette class on the root. The brand is the
    same in every step (one line only by window size under 880 px) and the column is centred in
    the window at any size, in every step. Step services are held by
    `OnboardingStepScope` of their plugin injector and disposed when the plugin is off.

17. Teams and orchestration: `TaskFlowService` decides the next step of a task, in one queue per
    task and one choosing queue (`next()` reads, counts, claims and starts no model); a task runs
    on its agent through `AgenticRunService` in a conversation of its own (`Session.taskId`), and
    a conversation of a team (`Session.orchestration`) is the lead's. An agent ends its work with
    the last line `STATUS: DONE`, `STATUS: BLOCKED - <reason>` or `STATUS: QUESTION - <reason>` (a
    reviewer: `VERDICT: APPROVE` / `VERDICT: CHANGES - <reason>`). The lead is woken once when
    every awaited task ended, with one line for each. The folder, branch and merge of a code task
    are the `TaskDelivery` seam of the core, given by the git plugin with `useDelivery`; the core
    never names git. The team tools (`task_*`), the rules, phases and instructions of a team and
    the task list of a conversation live in core; the board and orchestration page are the board
    plugin, default on; a private task list of a conversation is rows of the kind `list` in
    `harness_tasks`. A main task with `delivery: pull-request` stays `in_review` with
    `Task.pullRequest` until merged; the program reads it every `pullRequestSeconds` and
    finishes at the merge; `followPullRequests` and `pullRequestSeconds` are the two agents
    settings. A talk (kind `talk`, `TaskFlowService.talk`) is a request of one conversation to an agent, off every
    board, graph and count, run in the work conversation of the pair, ended with a reason and never waiting for a person;
    stop, archive, delete of who asked or a rewind cancels its talks silent; cancelling a card cancels the talks below it.
    An agent whose `AgentProfile.askCode` allows it (absent: on when it leads others in a team, else off) asks for code with `task_code` from its main conversation or a talk; `TaskFlowService.askCode` makes a Teams code card (subtask of the open card above or main task); who asked rests and is woken once; Stop quiets its open cards until the person writes again; deleting the asking conversation leaves the card running.
    A room is a conversation with `Session.room` (`members`, `lead?`) and no model of its own, opened with `POST /rooms` and changed with `PATCH /rooms/:id`; a message in it is stored by `TaskFlowService.sayInRoom` and opens one talk per agent named with `@agent:` (the lead or first member when none named); `task/room.ts` reads the room lines after the agent's last read, `deliverInRoom` writes the answer turn into the room log and calls the agents named, `closeRoom` ends the open answer on stop, abort, archive, delete and rewind; a limited device cannot add agents or ask for code; `findRewindBoundary` accepts a room message between turns, cutting at the last completed `turn/end` before it. On the screen a room is grouped under `agents`, made with `HarnessUiApi.createRoom`/`updateRoom`, drawn with `modelSeat: "none"` and `emptyText`, each agent answer carries `author` read from `source.kind === "agent"`, and a refused room message keeps its text in the composer.
    A chain starts at a message of the person (`TaskFlowService.chainOf`) and ends at its five limits (`AgentsSettings.chainDepth`, `chainRequests`, `chainTurns`, `chainTotal`, `chainFailures`): `task/chain.ts` holds the pure `countChain` and `chainStop`, and one queue per chain refuses the next `talk`, `askCode` or `plan` with the literal text; a goal round waits while `TaskFlowService.waitsForAgents` sees a talk or card that can still move by itself.
    A main conversation is `Session.agentMain` (one for each agent and workspace, listed in the section "Agents" of the side menu); `SessionsApiService.openAgentConversation` finds or makes it, each person message follows the published revision (else the draft) while the approval mode stays. A pause is `AgentProfile.paused` (`{ reason, since }`), written only by a person through `POST /agents/:id/pause` and `/resume`: it holds every start of the program (a ready task waits with `on: "paused"`, a review, a wake and a call wait, a goal, schedule or webhook message stays without a model, a workflow or Start answers `409`), the present turn ends, the person's own message is answered, and resume starts each waiting thing once.
    An agent asks another with `task_talk` (`mode` `talk` default, or `consult` with `answerOnly`, which reads and asks nobody) from its main conversation, a lead conversation, a team task or a talk; the call of an agent in an ordinary conversation stays kind `consult` with `subagent_*`. One work conversation serves each pair "conversation that asks, agent that answers" and way of asking, reused while free; whom an agent may ask is the setting `talk` (`under` default, `team`, `any`), never itself or one waiting for its answer, and `@agent:<call name>` in a main or lead conversation adds that agent.
    The pull request of a task reaches the board: each card carries `pullRequestNow` (the state, checks,
    conflict and decision of the last reading, stamped by `withApprovalWaiting`) and the drawer reads
    `GET /tasks/:id/pull-request` (`TaskFlowService.pullRequestView`, 20 newest kept rows and `unsentTotal`),
    then orders with `POST /tasks/:id/pull-request/check`, `/send` and `/finish` (person only, refused to a
    limited device and while an agent holds the task); `Board` is the update source.

## Upstream reference

`harness/upstream/deepseek` is the vendored copy of the upstream DeepSeek
harness — the parity reference this port was built from. It is reference-only:
no agent, build step, or tooling may change anything under `upstream/`, the
harness must run with upstream absent, and the user deletes it after delivery
at their discretion.

When this working copy has no `upstream/` (the user may delete it), the
reference snapshot lives in the sibling `saaskit/harness/upstream` checkout of
the development workspace. Read it when a parity question needs the upstream
source; the same rule applies there: reference only, never modified, and nothing
in `src/` may import from it.

- [PARITY.md](PARITY.md) records the exact upstream→decaf transformation map:
  every ported upstream module/package and its decaf replacement, what was
  dropped, and what was added and why.
- **Maintenance rule:** `PARITY.md` must be kept updated on every change to
  the decaf harness. When the upstream deepseek version is updated, the parity
  doc is what lets an LLM quickly and cheaply identify exactly what/where must
  change to maintain parity.
- Upstream stays at its own pinned git checkout: `git -C upstream/deepseek
  status --porcelain` must return empty (zero modifications), and no file
  under `src/` may reference `upstream/deepseek` (grep acceptance check).

## Project Instructions

This file is imported below, so it loads with this file at session start —
reading it is not optional and does not depend on the agent remembering to open
it:

@./workdocs/ai/project/instructions.md

`instructions.md` holds human-authored calibration (scope boundaries,
vocabulary, decisions, gotchas, conventions). Follow the protocols, boundaries
and conventions defined there. `CONTEXT.md` (same folder) holds the
shared-language reference.

If the import above resolves to nothing, say so before proceeding on general
knowledge. Durable project decisions go in `instructions.md` under Decisions.

## Local skills

Project-local skills live in `workdocs/ai/skills/<name>/SKILL.md`, next to the
global skills (`<global-ai>/skills/`). Invoke them via the `Skill` tool; on
"Unknown skill", read the `SKILL.md` at that path. **Project-local skills are
mandatory:** always invoke the matching one before touching its area; its rules
override the global skills where they differ. The whole skill table is under
[Frontend](#frontend-srcfrontend-rebuild-in-progress).

### Documentation leaves with the component (mandatory, every time)

A component created or changed updates its `README.md` and the skill that names it in the same change; with no skill for it,
add it to the closest one or create one. Work without this is not done, delegated work included: put it in the prompt. An
internal fix that changes nothing for who uses it needs neither.

### Creating or changing a plugin (mandatory, every time)

Holds for a plugin, component, layout, model, panel or handler, new or existing, however small the change, and for delegated
work: put these three steps in the prompt.

1. **Before writing any file**, load the skill: `harness-plugin` always; `harness-ui-components` too for a component, screen
   or panel; `harness-settings` too for a settings page or settings model. Then read
   `workdocs/ai/skills/harness-plugin/references/decorators.md`: which decorators each file takes.
2. **While writing**, never break the contract. Where it does not fit, stop and ask the owner. Never loosen a rule of the
   test, nor add to its table of pending work, to make it pass.
3. **When done**, run the structure test. It takes seconds, and the work is not done until it passes; the report says the result.

```bash
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts
```

## Skills setup (creator plugin)

The harness core bundles no creator skills and has **no `@decaf-ts/with-ai`
dependency edge**. Creator skills ship as the optional
`@decaf-ts/harness-creator` plugin, discovered and enabled through the same
plugin loader as every other capability. The former `harness-creator-full`
package is retired; this single package replaces both profiles.

- **`@decaf-ts/harness-creator`** (public): the five first-party creator skills
  and the creator theme, plus an optional gated decaf-ts skill subset.
  `@decaf-ts/with-ai` is the only with-ai edge and appears in `devDependencies`
  and as an optional `peerDependencies` entry: it is build-time only. Runtime
  decryption uses `@decaf-ts/crypto`.
  Its console scaffolds a plugin in the structure of `plugins/dummy` (server side, settings, tool; no screen, as
  screens are compiled with the application) and compiles it itself.

  | Skill | Use |
  |:--|:--|
  | `harness-ui-contrib` | a screen of a plugin written in the repository: `HarnessPlugin`, `@panel`, slots, texts |
  | `harness-provider` | `@llmProvider` recipe, models/settings, key sourcing |
  | `harness-theme` | scoped plugin stylesheets and token rules |
  | `harness-plugin-publish` | build, test, install, enable, update, remove, publish |
  | `creator-mode` | request -> plugin -> install -> enable -> verify, and what works inside and outside the repository |

- **Build:** `npm run build:plugins` builds `harness-plugin-sdk` and then every
  package under `plugins/`, `@decaf-ts/harness-creator` (into its package
  `dist/`) included.
- **Enable:** add the package name to `plugins.enabled` (`PLUGINS__ENABLED__N`)
  with the plugin package discoverable under a configured `plugins.roots`,
  `process.cwd()/node_modules`, or `~/.decaf-harness/plugins`.
  `@decaf-ts/harness-genui`, `@decaf-ts/harness-open-in-app`,
  `@decaf-ts/harness-files`, `@decaf-ts/harness-git`, `@decaf-ts/harness-core`, `@decaf-ts/harness-commands`, `@decaf-ts/harness-skills`,
  `@decaf-ts/harness-providers`, `@decaf-ts/harness-workspaces`, `@decaf-ts/harness-usage`, `@decaf-ts/harness-chat`, `@decaf-ts/harness-side-panel`, `@decaf-ts/harness-agents`, `@decaf-ts/harness-board`, `@decaf-ts/harness-projects`, `@decaf-ts/harness-studio-workflows` and `@decaf-ts/harness-prompt-studio` are default plugins
  (`DEFAULT_ENABLED_PLUGINS`): enabled on every boot unless `PLUGINS__DISABLED__N` disables them, and an
  explicit `enabledPlugins` boot option replaces the whole allowlist. The plugins of `LOCKED_PLUGINS`
  (`@decaf-ts/harness-core`, `@decaf-ts/harness-workspaces`, `@decaf-ts/harness-chat`, `@decaf-ts/harness-side-panel`, `@decaf-ts/harness-agents`) can never be turned off or removed: neither
  those options, the patch overlay, the routes nor the `harness_plugins` tool reach them. The
  creator bundle always registers the five first-party `SKILL.md` roots at
  rank 50 and, when the gated decaf subset is available, the decaf provider at
  rank 60 through `ctx.skills.registerProvider`.
- **Degradation:** creator absent -> no creator skills and no boot error;
  creator enabled -> the five first-party skills; decaf subset absent or locked
  -> five-skill set with one informational line, never a boot failure.
- **No core artifacts:** there is no `harness/skills` tree, no
  `npm run harness:skills` script, and no `tools/vendor`/`tools/skills` copy in
  the harness. The pinned with-ai npm-package tarball (an ordinary gzipped
  package whose private `dist/content/**` payload is `.enc`-encrypted, not an
  encrypted archive) and its installer live entirely inside
  `plugins/creator/tools/`. Build output goes to `plugins/creator/content/decaf`;
  the legacy installer is package-local and reads the password from
  `plugins/creator/.with-ai`, `ENCRYPTION_KEY`, or `CRYPTO__ENCRYPTION_KEY`.
- **Private skills materialization:** run
  `npm --workspace @decaf-ts/harness-creator run materialize`; it uses the
  private build input to produce the encrypted `content/decaf` payload, and
  `materialize:verify` checks the decrypted skill count. Plaintext is never
  committed.

## Module map

```
src/
  backend/     everything that runs in Node; no front-end file imports it
    core/        framework-free runtime of the server, CLI, SDK and plugin back ends
      events/    EventBus (five dispatch modes), live observables
      registry/  HarnessRegistry capability locator
      updates/   the sources of updates (`harness-update-sources`): who follows which item, one watch for all pages; an update says changed or carries one piece (`changed(data)`)
      home/      one owner of the global folder of the harness (`HARNESS__HOME` > stored choice in the OS config folder > `HARNESS__DEFAULT_HOME` or `~/.decaf-harness`; `HARNESS__DEFAULT_HOME` only changes the default and never makes the folder read-only; the record folder is the default folder's name without a leading dot, `decaf-harness-dev` beside `decaf-harness`): `locations.ts` owns the location and the protected places (config folder, folder in use, pending and earlier folders); `harnessHome.ts` resolves it at start under one lock beside `home.json` with a live-server lease, copies and verifies the content at the next start into a staging folder named in the record (stream SHA-256, links rewritten into the target, sockets/FIFOs skipped), records ready before the switch, keeps the old folder on any failure, stops on an unusable record or missing folder, allows going back to an earlier folder keeping its old content beside it, and exposes `GET`/`PUT /harness-home` (approval check as a widening)
      account/   the optional account and its login sessions (`AccountService`, `harness-account`): `Account` (`harness_accounts`) and `AccountSession` (`harness_account_sessions`, key `sha256(token)`) through decaf persistence, scrypt passwords, per-address attempt limits, session expiry (`HARNESS__AUTH__SESSION_DAYS` until the stored `GeneralSettings.sessionDays` replaces it through `useSessionDays`, registered by the core bundle), renewal and pruning; marks no request itself, the server's account gate does
      session/   append-only SessionLogService, State Map (stateMap.ts),
                 projection publication (projectionRegistry.ts), provider-owned
                 SessionDataService (sessionData.ts), forks, compaction, titles,
                 query, checkpoints, feedback record; the Session/SessionEvent models live in shared
      llm/       BaseLlmService, Mock, provider selection and the `@decaf-ts/harness/llm` contract (`public.ts`); no vendor code
      tools/     tool contract, registry, guarded pipeline, built-ins
      task/      the task engine (`TaskService`, `TaskFlowService`, `TaskDelivery`, checks, budget, review, history): board cards, the orchestration of a team and the tasks of a conversation
                 (`talk.ts` whom an agent may ask and who may ask for code, `chain.ts` the limits of a chain, `room.ts` the room lines an agent has not read and the answer turn, `agentActivity.ts` what an agent does now)
      prompt/    system prompt and tool-schema assembly
      agent/     Agent model + turn/step loop; AgentRulesService (`harness-agent-rules`) is the one owner of which rules hold (built-in `ask-user` rule and the user's rules pushed by the agents plugin), read by the `harness:agent-rules` prompt section
      skills/    skill registry, filesystem provider, catalog publisher and /name invocation
      schedule/  persisted schedules that survive a restart; one scheduler per data root (lease file)
      project/   the projects and their folders (`ProjectService`); a folder is of one project (`projectOf`, `holds`, main `workspaceId` plus `workspaceIds`); a project holds `pinned`, a pause (`pausedAt`, `stoppedTaskIds`), an archive (`archivedAt`), `defaults` and `billingCode`; `stopped` is the one answer on whether work may start there (a paused or archived project starts nothing), enforced through `projectAdmission` before any turn without a task, and by the task flow, agentic runs, workflows and messages; `ensureDefault()` runs at server start and creates an ordinary empty `default` project named `Default` when none has that id (renamed or archived ones are kept), treating no folder as part of it
      changes/   `ChangeLogService` (`harness_changes`): who (`person` or `device:<label>`), when and which fields of a project or budget changed; records on create, update, pause, resume, archive and restore (each project of a bulk action too) and dispatches `change/recorded`
      cost/      `CostService` (`harness-cost`): one `CostRow` per model call (`harness_cost_rows`, saved at once and kept bounded in memory) with the try of a task (`attempt`) and the cache money saved; `all` reads every stored and in-process row once each, `groups`/`days`/`page` read by local day; `spentIn` adds the calls of the present local month or day by currency for the limits; the report of `/ai/cost` (names, conversations, agents, statement, next-call estimate) is `CostReportService` in the server
      config.ts  owns the environment shape and the harness home/persistence path rules; `resolveHarnessHome()` returns the folder resolved at start by `core/home`
    plugins/     plugin manifest types (v2), loader v2 entry scan, built-in bundles, contribution catalog
    server/      for-nest module, controllers, SSE bridge (the session stream route and the bridge behind it; the page follows a conversation through the `Session` item of the updates entry), the one entry for what arrives by itself (the updates entry; the old live channel is gone)
                 (`auth/` is the account door: `account-gate.ts` resolves the session cookie once and marks the request headers with `withSignedIn` (never for a remote-entry request) so every guard reads that mark and asks `accountExists()`; `cookies.ts` reads and writes `harness_session_<cookieKey>`; `auth.controller.ts` mounts `/auth/session`, `/auth/login`, `/auth/logout`, `/auth/account` and `/auth/account/password`; a signed-in session is a human approval credential under the door rule)
                 (`remote/` is the remote entry listener `harness-remote-entry`, the visitor the guards read and the default-deny device-route policy; `client.ts` owns the page, the `/api` prefix and the page globals both entries call)
                 (`local/` is `LocalPage`, the desktop app's listener on `127.0.0.1` over the first free port of 17480 to 17489, serving the built page and handing `/api` to the application of the same process)
                 (`updates/`, `/updates`: a screen is told when an item changed, or receives one piece of it, by SSE or WebSocket as the
                 `connection` general setting says; a plugin gives its own type or connection to the constructor of `HarnessPlugin`; the page side is
                 `plugins/core/src/ui/connection`; `UpdatesDoor` is the one upgrade door of `/updates`, with the Host and Origin rules, the Node
                 check and `503` while stopping), command dispatcher, feedback and SessionExportService, bootstrap; `GET /changes` reads the recorded changes by subject and page, `POST /projects/:id/{pause,resume,archive,restore}` runs the project actions (`ProjectActionsService`); `GET /projects/overview`, `GET /projects/tasks` and `GET /projects/:id/overview` are added up by `ProjectOverviewService`
    acp/         ACP JSON-RPC server/client over the SDK runtime
    sdk/         SDK JSON-RPC protocol, server runtime and client
    cli/         `harness` command line (`bin.ts` is the executable entry); `account set` (`commands/account.ts`) creates the account or replaces its password through `AccountService`, reading the password from a terminal or standard input
  shared/      pure contracts shared by core, server, plugins and frontend:
               HarnessError hierarchy, Session/SessionEvent models,
               event-type registry, token/stats projections, @llmProvider
               decoration, command descriptors/parser and built-in command ids; no node:*, @nestjs/* or @angular/*
src/frontend/  for-angular app (Angular CLI project under src/):
               src/app shell, pages, transport, runtime, plugin contribution plane
src/ui/        what belongs to no plugin, consumed through its remaining @harness/* aliases:
  stories/     Storybook mock application and shared story data
  testing/     test support and fixtures for the screen specs
plugins/       harness-internal plugin packages (npm workspaces, allowlist-gated)
  audit/       append-only activity trail from core events, read controllers, page and rail badge
  board/       the board page (bar filters label, agent, source and text plus the On the board/Put away switch kept in the address; card labels, server-counted subtasks, elapsed and imported time, Divide, Show more by page and put-away; column head and its `...` menu: rename, move left/right, hide, all columns), its new-task window (labels and subtask) and the orchestration views (`/orchestration/:workspaceId`), reading the task store through the task engine, plus the local board source, and the settings section `/settings/board` (group AI and agents) where the columns are created, edited, hidden, moved, reset or deleted, with its shared form `BoardColumnForm` in `@decaf-ts/harness-board/shared`; default plugin
  board-github/ GitHub board source for the board page
  board-gitlab/ GitLab board source for the board page
  board-jira/  Jira board source for the board page
  board-linear/ Linear board source for the board page
  board-zendesk/ Zendesk board source for the board page
  browser/     agent browser tools, live screencast panel, site permissions and the browser settings section; the view and install progress are
               the updates items `BrowserView` (`[viewId, sessionId]`) and `BrowserInstall` (`all`), with a WebSocket connection of the plugin's own
  chat/        the chat plugin, on and locked: the chat component `ngx-decaf-harness-chat` with its parts, services and tokens (`plugins/chat/src/ui`, `@decaf-ts/harness-chat/ui`, `.../ui/shell`), the `shared` contracts (`@decaf-ts/harness-chat/shared`) and an empty server bundle
  commands/    custom slash commands: the command files of the user and of each workspace, their switches, the import from other agents, the `/custom-commands` routes and the settings layout (`plugins/commands/src/ui`, `@decaf-ts/harness-commands/ui`); the dispatcher and the built-in commands stay in core
  core/        general and theme settings: the one `GeneralSettings` model, its route and the settings page with the tabs Generals and Theme, plus the settings card, item, form, section and tabs (`plugins/core/src/ui/components/settings`, `@decaf-ts/harness-core/ui`), the account sign-in forms `AccountSignInForm` and `AccountTokenForm` with their handlers and the root `DcfHarnessAuthService` / `HARNESS_AUTH_APP` / `HARNESS_AUTH_RECHECK` (exported by the light `@decaf-ts/harness-core/ui/shell`), the one Markdown reader (`ngx-decaf-harness-markdown`, `plugins/core/src/ui/components/markdown`, `@decaf-ts/harness-core/ui/markdown`), the one menu (`ngx-decaf-harness-menu`, `plugins/core/src/ui/components/menu`, `@decaf-ts/harness-core/ui`), the code block and the inline text diff the chat, git and gen-ui draw (`components/code-block`, `components/artifact-diff`, `@decaf-ts/harness-core/ui`), the shared notices service that keeps the tab's single notice stream open while visible and holds the plugin statuses and settings sections (`DcfHarnessNoticesService`, `plugins/core/src/ui/services/notices.service.ts`; stale-read and slow-turn-off guards, bounded notice join, statuses resynced once the stream is open), the base class of a plugin in the browser, `HarnessPlugin` (`plugins/core/src/ui/plugin`, `@decaf-ts/harness-core/ui/shell`, with `provideHarnessPlugins(plugins, inPage)` and `ngx-decaf-harness-plugin-host`) and the slot contract: `HarnessLayoutModel`, `HarnessPageModel`, `@uislot`, the slot registry (`plugins/core/src/ui/slots`) and its outlet `ngx-decaf-harness-slot-outlet`, all in `@decaf-ts/harness-core/ui/slots`; what many plugins take besides settings is in `@decaf-ts/harness-core/ui/common` (`plugins/core/src/ui/common.ts`: API types, attachments, mentions, lazy loading and active plugins, preferences, theme services, workspace contracts, modal, `ngx-decaf-harness-resize-handle`, theme mode, artifact diff and code block), the undrawn components live in `plugins/core/src/ui/undrawn` (shell, rail, breadcrumb, command palette, path input, scoped credentials and integrations; no route or slot draws them yet), `components/run-graph-mini/` (`ngx-decaf-harness-run-graph-mini`) is the small map of the workflow canvas, and the token stylesheets (`variables.css`, `tokens.css`) live in `plugins/core/src/ui/styles`. `components/home-row/` (`ngx-decaf-harness-home-row`) is the global folder row of the onboarding step and Settings > General; `components/folder-field/` (`ngx-decaf-harness-folder-field`) is the shared folder field wrapping the library `ngx-decaf-folder-input` (folder tree and the computer chooser behind the local-only host pick routes), `components/decisions/` (`ngx-decaf-harness-decisions`) is the shared decision card of the board drawer's open question, and `components/onboarding-settings/` is the core general-settings step (`core.onboarding-settings`, order 25)
  usage/       what the AI calls cost and what is left at each provider: the Usage page (`/usage` with the tabs Overview, Conversations, Agents, Budgets and Statement) and the same screens in the Usage settings section, the `usageWidget` contributions, the Account group of the session info box and the view Usage of the orchestration page, the toast of a budget alert and `/usage/accounts` with one reader by host, on by default; the limits, alerts and `/ai/*` stay in core
  creator/     merged creator skill plugin: five first-party skills, theme, optional gated decaf subset
  dummy/       reference only, never installed (`decaf.plugin.reference`): the smallest complete plugin, to copy: a route, a tab of the right panel, a command and settings
  evals/       eval-plane screens for suites, runs, results and prompt evaluation
  extensions-marketplace/ curated catalog of installable first-party plugins and Extensions page
  files/       dsh-at-file capability port: bounded workspace path search, @path references, workspace tree/search/content/save/mutations/upload/extras/quotes/preview routes, the plugin-owned workspace files tab UI (tree, editor, viewers, Files settings fields, extras list) in `plugins/files/src/ui` (`@decaf-ts/harness-files/ui`), and the sandboxed document frame for Word, PowerPoint, spreadsheets and rich PDF
  gen-ui/      dsh-genui capability port: decaf-ui fence, guard pipeline, render_ui/validate tools, action loop, skill
  git/         git capability: status, branches, worktrees, diffs, commit-message suggestions, preview address and the git_worktree tool, plus the plugin-owned screens: branch selector with its dialogs, Changes tab with its Git and Session sides and diff preview (`plugins/git`, `@decaf-ts/harness-git`); it gives the task flow its `TaskDelivery` seam (`GitTaskDeliveryService`, `harness-git-task-delivery`, `useDelivery`): the worktree folder of a code task under `worktreesPath` from `GitBranchService.addWorktree`, the `.worktreeinclude` copy, snapshots and changes (the patch capped at 64 KiB), commits of what the agent left (work on another branch brought to the task branch), the merge up the tree and the close without losses, and reads and updates a pull request by number (`pullRequestState`, `pullRequestLog` of a failed job, `updatePullRequest` pushing corrections without force, `bring` fetching and merging a branch, `close` accepting own commits already pushed)
  hooks/       Claude Code and Codex command hooks: lifecycle bridges, sandboxed runner, project-file trust store and the Hooks settings section
  inbox/       core-event attention items, read/mark-read controllers, page and rail badge
  memory/      dsh-mnemon capability port: layered working/project/cross-session memory, provider registry, View/Route/Action receipts, prompt assembly, memory-backed skills
  modlens/     @liustack/modlens capability port: modlens_read_image vision bridge, provider failover, SSRF-guarded remote images, agent-CLI isolation, skill
  office/      standalone backend-only Office document tools: sandboxed render/convert/recalculate, absent-safe
  open-in-app/   open-in-app: discovers installed editors, terminals and file managers, serves their icons and launches them in a workspace folder, and owns its split button of the Workspace top bar (`plugins/open-in-app/src/ui`, `@decaf-ts/harness-open-in-app/ui`); another thing from the host surface open-in-app (`src/backend/server/host/open-in-app/`)
  projects/    projects page (`/projects`, `projectsGuard`, `/projects/:projectId`) with its project settings, workspace picker, integrations bindings panel, card selection with bulk Pause/Resume/Archive (it repeats the single-project routes one after the other, names what failed and leaves the rest done) and the `harness-projects-<YYYY-MM>.csv` export, the task graph canvas and the view Graph of the orchestration page (`orchestration.view`) with the window "Plan again". Not there: people as members with roles, deleting a project for good, and a theme for each project
  remote/      remote control of this computer from another device: `RemoteSettings`, `RemoteDevice`,
               the entry listener, the Tailscale way and the Cloudflare tunnel (named or temporary; off by default)
  prompt-studio/ Prompt Studio backend: seven closed tables (`harness_prompt_studio_*`), the `prompt-studio` routes, `harness-prompt-studio` and `harness-prompt-studio-runs` services (compose, versions, provider run, queue, cost, restart recovery) and the `PromptStudio` update source
  providers/   the user's AI providers: `CustomProvider` rows with their models, the adapters of the four API formats, model listing and test, the CLIs installed on this computer (`claude-cli` and `codex-cli`; `src/cli`, `/cli` routes, the tab CLIs; `claude` runs over its agent SDK and `codex` through `codex app-server` over stdio (JSON lines); one list of CLI ids and names in `src/shared/clis.ts`; mode table via `permission.ts` (`read-only`/`ask`: `read-only` with `untrusted`; `edits`: profile `harness` with `untrusted`; `auto`: profile `harness` with `on-request`; `full`: `danger-full-access` with `untrusted`) with approvals, questions and activity lines; a Claude CLI conversation receives the team tools `task_*` and the `skill` of phases as `mcp__harness_team__*`, the name `harness_team` reserved, and a reviewer is decided by `TaskFlowService.reviewDenial`; a new CLI is a driver folder and a line in `src/shared/clis.ts` and `backend/drivers.ts`; with the computer login the global `AGENTS.md` and `rules/*.rules` cannot be left out), the default provider step of the first-run onboarding window (`providers.onboarding`, `src/ui/components/onboarding`), and the settings layout (`plugins/providers/src/ui`, `@decaf-ts/harness-providers/ui`)
  rewind/      session rewind/retract backend: fork at the completed turn before a retracted message and archive the source
  runners/     AI agent runner screen and runner contributions
  sandbox-bwrap/ Bubblewrap OS sandbox runner: fail-closed Linux confinement of shell and subprocess argv
  session-auto-resume/ interrupted-turn recovery, resume/ask/off policy, crash-loop protection and recovery endpoints
  side-panel/  the side panel, on and locked: tabs, launcher and split panes (`plugins/side-panel/src/ui`, `@decaf-ts/harness-side-panel/ui`, `.../ui/shell`, `.../ui/registry`), the page registered by the Workspace, and its three settings (`closedTabs`, `openInNewConversation`, `closeWithLastTab`) at `/side-panel/settings`
  skills/      Settings > Skills: the preferences form, the global skills folder with import, preview and delete, and its client (`plugins/skills/src/ui`, `@decaf-ts/harness-skills/ui`); the registry, the folder routes and the stored preferences stay in core
  slack/       Slack notifications: one settings model with the app key in the vault, the routes `/slack/settings` and the notices service that tells a channel when a card or a workflow waits for the person, ends, fails or has something to say; default off
  agents/      agents plugin, on and locked: the `/agents` routes (profiles, versions, publish, restore, test bench, tool roster, rules) and `AgentsSettings` (limits of team runs and the test bench, team defaults, the lead, worker and reviewer instructions, and the question-card switch) in the tabs Agents, Teams, Rules, Instructions and Limits at `/agents/settings`; its `AgentRule` rows (`harness_agent_rules`, built-in `ask-user` rule first) feed the core rules owner, and each agent stores its rule choice in its record and versions; the agent record, versions, hierarchy and run engine stay in core
  studio-workflows/ Studio Workflows screen: single mixed-block workflow canvas, mounted at `/studio/workflows` and `/studio/workflows/:workflowId` (page `src/frontend/src/app/pages/workflows/WorkflowsPage.ts`, guard `workflows.guard.ts`), default plugin with a side-menu item
  terminal/    dsh-tui capability port: user questions, approvals, web surface, PTY sessions and the terminal panel UI (`plugins/terminal/src/ui`, `@decaf-ts/harness-terminal/ui`); the live events are the
               updates item `Terminal` (item: page client id), with a WebSocket connection of the plugin's own; needs Node `^22.21.0 || >=24.9.0` (`shouldUpgradeCallback`)
  voice/       microphone dictation for the chat composer, default off: capture in the browser (the server opens no microphone), settings row, `/voice` routes (install and repair answer only to the machine), local engines downloaded into `externals`, the light model of `@decaf-ts/for-os` (optional dependency, one import), the composer microphone seat (`plugins/voice/src/ui`, `@decaf-ts/harness-voice/ui`) and the desktop orb page (`plugins/voice/src/desktop/orb.html`, served as `/desktop/orb.html`) plus the tray panel (`plugins/voice/src/ui/components/panel/`)
  webhook/     signed GitHub webhook ingress: raw-body signature verification, session-creating rules and the webhooks tab of the Git settings page
  workflow/    dsh-pstack capability port: skills, models, roles, subagents, presets, readonly, poteto
  workspaces/  workspaces page and files inspector contributions, the Workspace binding of the chat (`ngx-decaf-harness-workspaces-chat`), the side menu of the Workspace (`components/{actions,sidebar,folder,filter,pinned,conversations,row,archive-dialog,list}`, `services/session-list.store.ts`; the actions light entry `@decaf-ts/harness-workspaces/ui/menu`), the rest of the Workspace page (`services/workspace.service.ts` `WorkspaceService` and `leave-workspace.guard.ts`, the branch and worktree registries, `helpers/{workspace-*-state,workspace-activity-model,workspace-session-model,model-choice,harness-session-transcript,conversation-menu,session-list-theme,settings-section}`, `components/{bottom,harness-new-workspace-dialog,harness-workspace-approval-selector,harness-workspace-topbar,harness-workspace-topbar-host,harness-workspaces-list}` with the workspace card, and the undrawn `undrawn/{harness-workspaces-page,harness-workspace-session}`; `@decaf-ts/harness-workspaces/ui/shell` is the light entry with the services and helpers and no component, `@decaf-ts/harness-workspaces/ui` the rest), the session info box of the top bar (slots `workspace.info.group` and `workspace.info.environment`) and the workspace settings: the one `WorkspaceSettings` model, its route and its group of the settings page. `components/onboarding/` is the first-workspace onboarding step (`workspaces.onboarding`, slot `onboarding.step`, order 30, skippable) whose rules live in `services/onboarding.service.ts` (extends the core `OnboardingStepState`); it draws the core folder field (`ngx-decaf-harness-folder-field`, `plugins/core/src/ui/components/folder-field/`) and its folder tree and computer chooser. The work folder field of the core general-settings step stores `WorkspaceSettings.workFolder` (default `workdocs/ai`); treating it as one owner: `src/backend/core/workspace/workFolder.ts` resolves it for the `harness:workspace` prompt section (`Work folder: <workspace>/<workFolder> (relative to the workspace root: ...; read and write project documents, plans and specs there; created when you first write to it)`) and for the `project` skill layer of the server workspace root and its nearest `.git` project root (`<workspace>/<workFolder>/skills`, the same scope and trust as `.harness/skills`; other registered workspaces are not scanned); the folder is created only on the first write of the AI. The side menu has the section "Agents" between Pinned and Orchestrations: main conversations and rooms, five rows and Show more, talk to an agent and New room, each row with the agent state.
desktop/       Linux desktop app: `runtime.json` (pinned Node, npm `ci` arguments and Bubblewrap),
               `scripts/pack.mjs` (pack, one-way door 4), `scripts/check-clean-start.mjs` (clean start
               under Bubblewrap), `scripts/smoke-linux.sh`, `scripts/smoke-microphone.sh` (Xvfb checks),
               `server/{start.mjs,account.mjs,package-lock.json}` (start also writes the `voice` line; `account.mjs` runs `account set` against the app data folder `<XDG_DATA_HOME or ~/.local/share>/decaf-harness/db`), `isolation/`
               (AppArmor rule and package scripts), `splash/` (opening window), `src-tauri/` (Tauri 2
               shell with the `orb`, `panel` and tray windows; reads `GeneralSettings.videoAcceleration`
               from the stored row before the first webview, always sets `WEBKIT_DISABLE_DMABUF_RENDERER=1`,
               sets `WEBKIT_DISABLE_COMPOSITING_MODE=1` only when off (each left alone when the person
               set it), and drops its own values before every relaunch so a change applies after the
               restart; `restart_app_at` saves the in-app path/query and
               restarts the app at that page), `tests/`
tests/         unit and integration suites (tests/unit, tests/integration);
               Angular unit specs are *.spec.ts beside their source in src/frontend/src,
               src/ui and plugins/*/src/ui
workdocs/      evidence, reports, screenshot comparisons (not published)
```

## Conventions

- Persistence calls go through the decaf `ModelService`/`Repository` stack; no
  direct adapter access outside the persistence owner.
- A TypeScript source file has at most 1500 lines (`eslint.max-lines.js`, run by `npm run lint`; tests and stories are out). The files of
  its `LONG_FILES` list are older than the rule: the list only shrinks, so take a file out when it is split and add none.
- All failures are `BaseError` subclasses from `src/shared/errors.ts`; never throw
  raw `Error` and never `console.*`.
- Durable session events are append-only: the log never updates or deletes an
  event row, but for a conversation the user deletes for good
  (`SessionDeletionService`), which goes whole. Live notifications ride the
  EventBus; the server republishes `session/*` and `agent/*` over SSE.
- Session state and projections are registered folds over that log. `append`
  drives registered states and publishes projection changes before the
  `session/event` dispatch; see `src/backend/core/session/stateMap.ts`,
  `projectionRegistry.ts`, and `sessionData.ts`, and the invariants in
  `src/backend/core/AGENTS.md`.
- Test tree: `tests/unit` / `tests/integration` for TypeScript suites with
  `.test.ts` suffixes; Angular unit specs are `*.spec.ts` beside the tested file
  under `src/frontend/src/`, `src/ui/` and `plugins/*/src/ui/`, frontend integration tests live in
  `tests/integration/frontend/`. Only Angular code gets a spec beside it: any
  other script or module under `src/`, `bin/` or `plugins/` is tested from `tests/`
  with a `.test.ts` — never by a `*.spec.ts` placed next to it.

## Frontend (`src/frontend`, rebuild in progress)

`src/frontend` is the new Angular client, a consumer of `@decaf-ts/for-angular`
(the sibling `decaf/for-angular` library checkout of the development workspace,
read-only from here; its `AGENTS.md` and skills are the source these rules come
from).

**Project-local skills are mandatory.** Before any frontend edit, invoke (or, on
"Unknown skill", read `workdocs/ai/skills/<name>/SKILL.md`) every matching skill,
and pass the same list to any delegated agent:

| Skill | Use it to |
|:--|:--|
| `harness-ui-components` | Make any component, screen or panel: what to reuse, wrap or create; the plugin that owns it, names, folder, style, menus, dialogs, transport |
| `harness-ui` | Shared harness UI components: choose one, read its README guide and bind only the inputs and outputs it declares (`INDEX.md`, `api.json`, `scripts/check.mjs`) |
| `harness-plugin` | Any plugin: one model shared by server and screen, decaf persistence, porting a feature, UI contributions (`@panel`/`@page`) and their slots |
| `harness-consumer` | Use the plugins in an Angular app: turn a plugin on, put a plugin component on a page, add its route and menu entry, or wire another Angular app (`app.config`, tokens, styles, tsconfig) |
| `harness-settings` | Settings page of a plugin: model form or layout, `HarnessPlugin` contract, settings model, saving, components |
| `harness-git` | Git plugin screens: each component, kit tooltips on icon buttons, diff line marking, open changed file in a modal, flat Changes list |
| `decaf-angular` | Entry point for any screen, component, form, model or route with the library: read it first, it sends to the others |
| `decaf-angular-styling` | Any visual change: Tailwind 4, tokens, dark mode |
| `decaf-angular-component` | Component structure: mandatory `theme.ts` class map, `@Dynamic`, naming |
| `decaf-angular-pages` | Pages, routes, menu; build page content with library components, never native elements |
| `decaf-angular-renderer` | Rendering models or dynamic components through `ngx-decaf-renderer` |
| `decaf-angular-overrides` | Change a default of the library without editing it |
| `decaf-angular-providers` | Library providers of the application |
| `decaf-angular-route-access` | `@uiguard`, `*visibleWhen`, access rules |
| `decaf-angular-testing` | Any `*.spec.ts` |
| `decaf-code-smells` | Before adding a class string or a wrapper element, and in every UI review |

A feature with data and a screen loads `harness-plugin` **and** `harness-ui-components`; a settings page also loads `harness-settings`.
The `decaf-*` skills are exact copies of the library repository: never edit them here, copy
the folder again when the library changes. What is specific to this repository goes in the
`harness-*` skills, which win here where they differ.

Global skills: `frontend-design`, `angular`, `accessibility-audit`.

Hard rules (from the library contract):

- **Styling is OOCSS + utility-first.** Every visual rule is a Tailwind
  utility, in the component's `theme.ts` class map or in the template. Never add
  BEM or semantic class names (`block__element--modifier`, `card-title`,
  `is-active`) as styling hooks. Tests select by role, `data-testid` or data
  attribute.
- Colours only from the Tailwind tokens (`gray-*`, `primary-*`, ...) with the
  `dark:` pair in the same class string; dark mode is the `.dcf-palette-dark`
  class, never `prefers-color-scheme`; no hex/rgb literals.
- Styles via `styleUrl` only: no `styles:` metadata, no `style` attributes.
- **Class and selector prefix is `dcf-`, never `dsw-`.** Our classes, hooks and
  `class` props on decorated models (`@uimodel(..., { class: "dcf-..." })`) use
  `dcf-`. The `dsw-` prefix belongs to the old DeepSeek port and must not be
  used in new code.
- **Library components first.** Use `@decaf-ts/for-angular` components before
  any native element or hand-built markup; a missing capability is a
  workaround plus a ticket, not a fork.
- **Split view.** The Workspace page draws one or two conversation panes through `DcfHarnessWorkspacesPanesComponent` (`plugins/workspaces/src/ui/components/panes`). The address carries `split` and `splitWorkspace`; `DcfHarnessPanesService` owns focus, address and rest, and the focused pane owns the outside readers. The same panes serve the orchestration page (`/orchestration/<workspaceId>`).
- **Settings is one page.** `AppRoutes` declares one parent `settings` route that draws `DcfPageComponent` with the `SettingsPage` model and two children that only match the address (`""` and `:plugin`), under the default `IonicRouteStrategy`. Every section and every return to Settings reuses that one page; `SettingsMenuService` reads the section from the address, puts the content at the top when the section changes (not on a `#tab` change) and starts a section's reads without waiting for plugin statuses unless the section belongs to a plugin. A separate route such as the old `settings/:plugin` must not return.
- **Held reads and warm start.** The page holds only the reads of `READ_ITEM` (`src/shared/updates.ts`) in `ReadCache` (`plugins/core/src/ui/connection/ReadCache.ts`, no Angular), exposed as `HARNESS_UPDATES.read(name, key, load)` / `drop(name)` and the root `HARNESS_READS` token: only general settings, workspace settings, provider default, plugin list, CLI list/status and open-in-app applications; never `/providers`, `/ai/providers`, conversation, files, git, terminal or a secret. The page drops an item on its own save or action (`finally`), on CLI Refresh and when a plugin is turned on or off; there are no server announcements for held reads. A plugin names warm reads in `HarnessPlugin.warm()` (empty by default, none while it is off); `DcfHarnessStartService` (`src/frontend/src/app/start/start.service.ts`) runs them after the first ended route and releases the static splash of `index.html` when the foreground reads settle (3000 ms limit, 10000 ms fail-safe). The desktop page draws no splash (`HARNESS_DESKTOP` hides it) and sends `page_ready` to the shell, which shows the window and closes the Tauri splash once per start, at most 10 s after the page began to load, keeping a hidden start hidden.
- **Independent reads start together.** Server and section reads that do not depend on each other run in one `Promise.all`: remote state, runner snapshot, CLI profiles and the Workspace settings section (`workspaceSettings`, `aiProviders`, `providerDefault`, installed applications); each keeps its own fallback.
- **A plugin owns its UI.** A new component of a plugin's capability lives in
  `plugins/<id>/src/ui/components/<name>/` and is imported as
  `@decaf-ts/harness-<id>/ui`; `ui/` imports `../shared`, never `../backend`.
  What the shell needs at start comes from the plugin's light
  `ui/shell` entry; `src/frontend` reaches panel components only through a dynamic `import()` of `/ui`.
  A component many plugins use lives in `plugins/core/src/ui/components/`. `src/ui` holds only
  what belongs to no plugin: the frozen `agent/` screen, `stories/` and `testing/`.
  `src/frontend` is only the app shell: routes, registrations, boot wiring, i18n. A screen
  belongs to the plugin that owns its capability; `src/frontend` never holds one
  (skill `harness-ui-components`).
- **Shared harness components live in the core plugin (`plugins/core/src/ui`), not in
  `@decaf-ts/for-angular`.** What every plugin takes besides settings is imported from
  `@decaf-ts/harness-core/ui/common`; a component a screen draws through the full core UI
  comes from `@decaf-ts/harness-core/ui`; the light entries `@decaf-ts/harness-core/ui/slots`,
  `/menu`, `/markdown` and `/shell` import nothing of the core outside their folders.
  `ui/common` imports no settings component, and undrawn components (no route or slot draws
  them yet) live under `plugins/core/src/ui/undrawn` (shell,
  rail, breadcrumb, command palette, path input; the scoped credentials and integrations live
  there too and the projects settings pages draw them).
  `src/ui/stories` and `src/ui/testing` hold Storybook and test support only. They are
  imported through their own `tsconfig` aliases (`@harness/stories/*` and
  `@harness/testing/*`). The workspace files tab and the moved
  `@path` widgets are plugin UI in `plugins/files/src/ui`, imported as
  `@decaf-ts/harness-files/ui`.
  Never import from `@decaf-ts/for-angular/harness-ui`, `.../gen-ui`, `.../slots`, `.../agent`
  or `.../files`:
  those library entries resolve through the `node_modules` symlink to the old
  `angular-lib` build and are stale. Look for a ready component in `plugins/*/src/ui`,
  change it where it is; a change made only in the library has to be rebuilt and copied
  back by hand, which is the work this rule avoids. Other library entries (for example
  the `terminal` emulator) stay in `@decaf-ts/for-angular` until the owner moves them.
  The terminal panel is not a core component: it lives in `plugins/terminal/src/ui`,
  imported as `@decaf-ts/harness-terminal/ui`.
- **One class per plugin.** `plugins/<id>/src/ui/plugin.ts` exports a class that extends `HarnessPlugin`; `bin/plugin-list.mjs`
  writes the list the application uses (`src/frontend/src/app/plugins/plugins.generated.ts`, never edited by hand). The plugins
  of that list work this way, and the dummy, which is a reference and not in it; the other plugins still register one by one. A plugin that draws
  the panels of others declares its slots (`registerPanelSlots`): the workspaces plugin owns those of the Workspace page, the providers plugin the tabs of its settings.
- **Decorators per kind of file** of a plugin (model, layout, panel, component, handler):
  `workdocs/ai/skills/harness-plugin/references/decorators.md`.
- New frontend components extend or compose library components; a library
  template copied into the app is re-synced by hand and must say so in its JSDoc.

## Module boundaries

`npm run lint` enforces one `no-restricted-imports` block per folder
(`eslint.config.js`, covered by `tests/unit/structure/import-boundaries.test.ts`):

| Folder | May import |
|:--|:--|
| `src/shared/` | external packages only — no `node:*`, `@nestjs/*`, `@angular/*`, no relative path leaving the folder |
| `src/backend/core/` | `src/shared`, external packages (no other `src/` folder, no `@decaf-ts/harness-*`) |
| `src/backend/plugins/` | `src/backend/core`, `src/shared` |
| `src/backend/server/` | `src/backend/plugins`, `src/backend/core`, `src/shared` |
| `src/backend/sdk/` | `src/backend/server`, `src/backend/plugins`, `src/backend/core`, `src/shared` |
| `src/backend/acp/` | `src/backend/sdk`, `src/shared` |
| `src/backend/cli/` | `src/backend/server`, `src/backend/sdk`, `src/backend/acp`, `src/shared` |
| `src/frontend/src/` | `@decaf-ts/harness/shared`, `<plugin>/shared`, `<plugin>/ui`, `@decaf-ts/harness-plugin-sdk` |
| `plugins/<id>/src/shared/` | framework-free contracts only: no `node:*`, NestJS or Angular, and nothing of `ui/` or `backend/` (`plugin-rules.ts`) |
| `plugins/<id>/src/ui/` | plugin `shared/` and `ui/` entries, `@decaf-ts/harness/shared`, core plugin entries and external packages; never its own or another plugin's backend (`plugin-rules.ts`) |
| `src/ui/stories/`, `src/ui/testing/` | `@decaf-ts/harness-chat/shared`, `@decaf-ts/harness-chat/ui/shell` and external packages, never a backend folder |

The package root (`src/index.ts`) exports `./shared` (including `llmProvider`)
plus the plugin context types; the public shared subpath is
`@decaf-ts/harness/shared`.

## Decaf packages with a pending release

npm does not have everything this repository needs yet. Three `@decaf-ts` packages come from a local build of their own
checkout; every other one is used exactly as published (compared with npm on 2026-12-29). Each of the three has the same
version number on npm and locally, so the version does not tell them apart.

| Package | npm | Build from | What npm lacks | Bring it here |
|:--|:--|:--|:--|:--|
| `@decaf-ts/for-angular` | 1.7.2 | branch `DECAF-26_newForAngular` | the whole new library: Ionic 9, the shell, the entries `terminal`, `barcode`, `charts`, `kanban` | `npm run lib:sync` (into `angular-lib/`, linked from `node_modules`) |
| `@decaf-ts/for-nest` | 1.2.0 | `master` (from `27c48c5`) | `invokeRuntimeController`, `buildModelController`, `controllerFilter`; without them the server neither compiles nor starts | by hand, below: it has no sync script |
| `@decaf-ts/integrations` | 1.8.1 | branch `fix/egress-embedded-ipv4` | the egress fix for private IPv4 inside IPv6 and for `fec0::/10`; without it the harness runs, less protected | `npm run integrations:sync` |

- `npm install` and `npm ci` put the npm copies back: bring the three again after each of them. The two scripts ask for the
  path of the checkout once and keep it in `.env.local`.
- `lib:sync` stops the server on port 4210; restart the server after `for-nest` or `integrations`.
- `for-nest`, in its checkout: `npm ci`, `npm run build:prod`, `npm pack`. Then here:
  `tar -xzf <the .tgz> -C node_modules/@decaf-ts/for-nest --strip-components=1`.
- Keep `legacy-peer-deps=true` in `.npmrc`: the published `for-angular` accepts only Ionic 8.
- Not needed yet: the WebSocket branches of `for-nest` (`DECAF-895-websocket-events`) and `for-http`
  (`DECAF-895-http-request-config`). The harness uses its own WebSocket side and the published `for-http`.
- When a package is released, raise its version in `package.json` and take its row out of this table.

## Commands

- Repository scripts that boot the harness (`npm start`, `start:creator`,
  `mmpm`, `cli`) set `HARNESS__DEFAULT_HOME` from `bin/dev-home.cjs`
  (`HARNESS__DEFAULT_HOME` when set, else `<home>/.decaf-harness-dev`; an
  env-file value wins) so the folder stays editable on the screen; an explicit
  `HARNESS__HOME` from the person or env file still wins and locks it; the
  installed `bin/harness.cjs` and the server launcher `bin/server.cjs` keep
  `~/.decaf-harness`
- `npm run build` / `npm run build:prod`
- `npm run build:plugins` — builds `harness-plugin-sdk` and every `plugins/*`
  package; required before booting with a plugin allowlisted (`npm start` builds
  what is missing or older than its source by itself; `--no-build` skips that)
- `npm run build:client` — builds the production client into `build/client/browser`
  (used by the remote entry; ignored by git)
- `npm run test:unit` / `npm run test:integration` — Node tests run on Vitest
  from the root `vitest.config.ts`; a plugin package runs its `tests/` through
  the root configuration with `npm test` (or `test:unit`, `test:integration`,
  `test:all`) and keeps no package configuration of its own
- `npm run test:frontend` — Angular specs through `bin/vite-runner.mjs`
  (pass paths to run a subset)
- `npm run parity:transcript` / `npm run parity:contract` / `npm run parity:ui`
  / `npm run parity:all` — per-plugin parity + demo gates (SAA-2210 phase 8);
  `PARITY.md` §4.2 documents the evidence layout, negative proof and CI wiring
- `npm run lint`
- `npm run clean` — `bin/clean.mjs` removes the logs and temporary folders this
  repository generates from one list (`light`: logs, Playwright, test/coverage
  output, desktop intermediates and `desktop/pack`, root temp fixtures, old
  system-temp test folders of this user; `heavy`: `desktop/src-tauri/target`
  with finished installers moved to `desktop/`, `desktop/.cache`, Angular
  caches). `-- --light` removes only the light group, `-- --dry-run` lists
  sizes; never removes installers at `desktop/*.deb`, `node_modules`,
  `angular-lib`, `lib`, `dist`, `workdocs/**`, `graphify-out`, `.codegraph`,
  worktrees, env files, harness homes or any versioned file. A successful
  `desktop:deb` runs the light clean of `desktop/`; a failed one leaves all.
- `npm run hooks:install` — run once per clone; sets `core.hooksPath` to
  `.githooks`, whose `pre-push` hook runs `bin/pre-push-clean.mjs`, which calls
  the light clean of `bin/clean.mjs` with a 10 s limit. It never blocks a push,
  never takes long, and never touches `workdocs/**`, `dist`, `node_modules` or
  a versioned file.
- `npx tsc -p tsconfig.json --noEmit` typechecks the library/server program;
  the separately built Angular client is excluded there and is typechecked with
  `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`.
