# PROPOSALS — gen-ui in the workspace chat (BUG-21-12-2026-02 + BUG-21-12-2026-01)

Input: [REPRO.md](REPRO.md) (confirmed at runtime). Causes C1-C4 are taken as given; this file
does not re-investigate them and does not pick a proposal.

## C1 — same fix in every proposal

`src/ui/agent/components/chat-message/chat-message.component.ts` (imports, lines 25-32) switches
`@decaf-ts/for-angular/gen-ui` to the `@harness/gen-ui` alias, per the AGENTS.md rule that
`src/ui/gen-ui` is the only copy of the gen-ui components. The two doc texts that still name the
library entry are corrected in the same change: `src/ui/agent/public-api.ts:2` and
`src/ui/agent/components/chat-reference-text/reference-tokens.ts:78`. This is what makes C2-C4
reachable at all: the live renderer must be the `src/ui/gen-ui` one before its config, context and
provenance changes have any effect. P3 adds a guard against the class of C1 on top; the import
change itself is identical.

Note common to all proposals: the server rejects an empty `sessionId` with 400
(`plugins/gen-ui/src/backend/services/GenuiActionService.ts:168`), so C2 and C3 must both be fixed
before a click can succeed. Fixing only one leaves the action failing.

---

## P1 — minimal and local (smallest change at the point of the symptom)

### C2 (action posts to the web origin)

- Add `/genui` to `SERVER_RELATIVE_ROOTS` in
  `src/frontend/src/app/services/harness-api-base.interceptor.ts`. The existing interceptor then
  rewrites `/genui/actions` to the API base and attaches the bearer token, the same way it already
  does for `/files`.
- `assetBaseUrl` (`/genui/assets`) is NOT fixed by this: `GenuiAssetLoaderService` loads it as a
  `<script src>`, which never passes through `HttpClient`. Engine-backed blocks (map and other
  asset engines) keep loading from the web origin.

### C3 (empty `sessionId`)

- Bind `[sessionId]` on `ngx-decaf-chat-message` in both hosts:
  `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html` (~line 47,
  from `chat.sessionId`) and `src/ui/agent/components/agent-chat/agent-chat.component.html`
  (~line 103, from the component's session id, which is its `sessionId` input or the chat
  service's id). The `.ts` files need at most a public accessor if the template cannot reach
  `chat`.

### C4 (one click shows status under every block)

- Add `providers: [GenuiActionService]` to `GenuiBlockComponent`
  (`src/ui/gen-ui/components/genui-block/genui-block.component.ts`). Each block then owns one
  service instance; its relay writes to its own `provenance` signal, and the
  `ngx-decaf-genui-action-provenance` inside that block injects the same instance. No id
  filtering is needed, so the shared `blockId`/`specId` of blocks in one fence part stops
  mattering for provenance.

### Footprint

- Files: 4 (+1 for C1 imports, +2 doc texts) = 7, of which 3 are C1. At most 2 `.ts` additions if
  a host needs an accessor.
- Blast radius: the interceptor affects every `HttpClient` call whose URL starts with `/genui`
  (only the gen-ui relay today). The block-level provider affects every gen-ui block in the app:
  each gets a private relay/provenance instead of the root one.

### Pros

- Smallest diff; each change sits where the symptom shows.
- Reuses existing mechanisms (the interceptor's root list, Angular element-injector scoping).
- C4 fix needs no change to fence ids, context or the provenance component.

### Cons

- Asset loading (`assetBaseUrl`) stays on the web origin: engine-backed blocks remain broken
  outside a same-origin deployment.
- Every future chat host must remember the `[sessionId]` binding; a third host repeats C3.
- The library default `/genui/actions` stays a same-origin assumption that only this app's
  interceptor corrects; another consumer of `src/ui/gen-ui` hits C2 again.
- Provenance dies with the block instance (re-render, virtual scroll, session switch). The root
  signal also did not survive a reload, so this is a narrow regression at most.
- Blocks of one fence part still share `blockId`/`specId`, so their persisted interaction state key
  (`sessionId:blockId:specId` in `genui-block.component.ts`) still collides. Out of the reported
  symptoms, but left in place.

### Risk

Low. Each change is local and testable with one spec. The main risk is the asset gap being
mistaken for fixed.

---

## P2 — at the boundary (fix where the data or the call enters the system)

### C2 (action posts to the web origin)

- Provide `GENUI_CONFIG` in `src/frontend/src/app/app.config.ts` through the existing
  `provideGenui(...)`, with `actionUrl` and `assetBaseUrl` built from `resolveHarnessApiBase()`
  (`src/frontend/src/app/services/harness-api.client.ts` ~line 755), the same value already given
  to `HARNESS_UI_API_BASE`. The config enters the system at bootstrap, so both URLs are absolute
  from the start: the relay (via `HttpClient`) and the asset script tag both target the API.
- The interceptor already attaches the bearer token to any absolute URL under the API base
  (`targetsHarnessApi`), so the relay keeps authentication without any interceptor change.

### C3 (empty `sessionId`)

- The session id enters the chat through `AgentChatService` (`src/ui/agent/services/AgentChatService.ts`,
  `get sessionId`). In `chat-message.component.ts`, make `genuiContext` fall back to an optionally
  injected `AgentChatService`'s `sessionId` when the `sessionId` input is empty. Every chat host
  that already provides the service gets the right id with no template change.
- Add a guard in `src/ui/gen-ui/genui-action.service.ts` `relay`: an empty `sessionId` marks
  provenance `failed` with a clear reason and sends no request. This is the client side of the
  call boundary, mirroring the server's own validation.

### C4 (one click shows status under every block)

- Fix block identity where it is produced: `src/ui/gen-ui/components/genui-fence/genui-fence.component.html`
  (and its `.ts` if a helper is cleaner) passes a per-segment context, e.g. `specId` suffixed with
  the segment index, so two blocks of one fence part get distinct ids.
- `GenuiActionProvenanceComponent` (`src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.ts`)
  takes the owning block's context as an input (bound from `genui-block.component.html` line 28)
  and shows the provenance only when `blockId` and `specId` match. The root signal stays, now
  keyed by identity.

### Footprint

- Files: `app.config.ts`, `chat-message.component.ts`, `genui-action.service.ts`,
  `genui-fence.component.html` (+ `.ts` optional), `genui-action-provenance.component.ts`,
  `genui-block.component.html` = 6-7, plus the 3 C1 files (chat-message overlaps), so 8-9 total.
- Blast radius: app-wide gen-ui config (every block, relay and engine asset); every
  `ngx-decaf-chat-message` under an `AgentChatService`; every fence with more than one block
  (new `specId` values change the persisted-state key, so state saved before the change is not
  restored for those blocks).

### Pros

- Fixes `assetBaseUrl` too, which P1 cannot.
- Hosts need no per-template binding: the third chat host is covered.
- Per-segment ids also fix the shared persisted-state key, not only provenance.
- The client guard turns a silent 400 into a visible, explained failure.

### Cons

- `chat-message` gains an optional dependency on `AgentChatService`; a host without the service
  (or with several sessions on one service) still needs the explicit binding.
- `AgentChatService.sessionId` is a getter, not a signal: the template re-reads it on change
  detection, but a computed context built from it would not update reactively.
- Changing `specId` for multi-block fences invalidates previously persisted block state for them.
- Script tags cannot carry the bearer token. If the API protects `/genui/assets` with auth, engine
  assets still fail until the server exempts that route or a query token is used.

### Risk

Medium. Config and identity changes touch every gen-ui block. Needs specs for the config provider,
the fallback, the guard, and fence identity, plus a runtime re-run of REPRO.md steps 6-7.

---

## P3 — structural (removes the whole class of failure)

### C1 class (stale library entry imported)

- Add a `no-restricted-imports` pattern in `eslint.config.js` that forbids
  `@decaf-ts/for-angular/gen-ui`, `.../agent`, `.../slots` and `.../harness-ui` everywhere in this
  repository, with a message pointing at the `@harness/*` aliases. Cover it in
  `tests/unit/structure/import-boundaries.test.ts`. The AGENTS.md rule becomes enforced, so a
  future copy-paste from the library fails lint instead of rendering the stale build.

### C2 class (same-origin URL assumptions in `src/ui`)

- Remove the same-origin defaults: `DEFAULT_GENUI_CONFIG` in `src/ui/gen-ui/genui.config.ts`
  derives `actionUrl`/`assetBaseUrl` from `HARNESS_UI_API_BASE` (already provided in
  `app.config.ts`) in the `GENUI_CONFIG` factory, so any host that provides the API base gets
  correct absolute URLs without remembering gen-ui. No relative default remains to resolve against
  the web origin.

### C3 class (identity passed by hand through templates)

- Make the session the source of the gen-ui context instead of a template input: a session
  context token (provided by the chat host next to `AgentChatService`) that `chat-message` and
  `genui-block` read. `GenuiRenderContext.sessionId` becomes required and non-empty at the type
  boundary (one factory builds it; the empty `EMPTY_GENUI_CONTEXT` path refuses to relay). A
  missing binding can then no longer produce `sessionId: ""`.

### C4 class (global mutable UI state shared across instances)

- Replace the single root `provenance` signal with per-action records keyed by
  `sessionId:blockId:specId` (a map signal or a per-block scoped instance), and make block
  identity unique by construction: the fence assigns each segment its own id, and the block
  context factory from the C3 step is the only producer. Provenance, persisted state and relay
  then share one identity model, so no consumer can read another block's status.

### Footprint

- Files: `eslint.config.js`, `tests/unit/structure/import-boundaries.test.ts`,
  `src/ui/gen-ui/genui.config.ts`, `src/ui/gen-ui/render-context.ts`,
  `src/ui/gen-ui/genui-action.service.ts`, `genui-action-provenance.component.ts`,
  `genui-block.component.ts/.html`, `genui-fence.component.ts/.html`,
  `chat-message.component.ts/.html`, both chat host `.ts` files (provide the session token), plus
  the C1 files: about 14-16, plus spec updates beside each Angular file.
- Blast radius: every gen-ui consumer and every chat host in the app; the public `@harness/gen-ui`
  API (`GenuiRenderContext`, `GenuiActionService.provenance` shape, config factory); lint over the
  whole repository.

### Pros

- Each failure class becomes impossible or a lint/type error, not a runtime surprise.
- Any future chat host or gen-ui consumer is correct by default.
- One identity model covers relay, provenance and persisted state.

### Cons

- Largest change; public API shape changes for `src/ui/gen-ui` (any external or plugin consumer
  of `GenuiRenderContext` or `provenance` must follow).
- `genui.config.ts` gains a dependency on `HARNESS_UI_API_BASE` from `src/ui/harness`, coupling
  the gen-ui area to the harness area (today it is standalone); a token in `src/ui/gen-ui` set by
  the app avoids that coupling at the cost of one more provider.
- Same script-tag auth limit as P2 for `/genui/assets`.
- More specs to rewrite; persisted block state keys change.

### Risk

High relative to the bug: many files and a public API change in the area the bug lives in. Best
done as its own ticket after a P1 or P2 fix restores the user-visible behaviour.

---

## Side by side

| | P1 minimal | P2 boundary | P3 structural |
|:--|:--|:--|:--|
| Files (approx.) | 7 | 8-9 | 14-16 + specs |
| Fixes `assetBaseUrl` | no | yes | yes |
| Third chat host safe | no | yes, if it provides `AgentChatService` | yes |
| Shared fence ids fixed | no (not needed for provenance) | yes | yes |
| Prevents C1 recurrence | no | no | yes (lint) |
| Risk | low | medium | high |
