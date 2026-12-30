# WebSocket for Decaf observer events

For approval by the library maintainer and harness owner. Keep SSE as the default.
Use one observer contract. The upgrade changes framing and delivery mechanics.
The harness keeps its sources, access rules and screen API. All signatures below are proposals.

## Server contract

| Part | for-nest SSE today | Harness WebSocket today | Proposed for-nest WebSocket |
| --- | --- | --- | --- |
| Enable | DecafModule checks observerOptions.enableObserverEvents in src/module.ts. Direct forFlavours also works. | Bootstrap attaches UpdatesDoor for the web surface. | Same forFlavours, optional upgrade provider. Broadcast remains default. |
| Path | GET /events or observerApiPath. GET /:model streams raw arguments. | Upgrade GET /updates only. Harness SSE suppresses the model route. | Upgrade at the mounted root. Keep model GET on SSE. |
| Auth | authenticate wraps both controllers with @Auth() and AuthInterceptor. | Host and Origin before upgrade. First message token unless admitted visitor. | Authenticate the HTTP request that authorizes the upgrade. Check the upgrade separately. |
| Identity | resolveRequesterFingerprint prefers user + x-correlation-id, user, correlation id, then connection fallback. | Random ws: UUID per socket. | Carry the resolved fingerprint from HTTP. Require a stable correlation id for browser subscriptions. |
| Topics | POST subscribe { topics } replaces the set. POST unsubscribe removes it. | First { token?, topics }, then whole lists. | Same POSTs and accepted list for both carriers. No socket commands. |
| Matching | eventTopicFor builds model.action[.id]. Bare model and wildcards use matchesTopic. | name.*.encodedId with optional trailing .*. | Same matcher. Preserve encoded dots and stars. |
| Validation | sanitizeTopics deduplicates, trims and limits to 512 characters and eight segments. | Up to 256 topics. UpdateSubscriptions preserves accepted long paths. | Keep defaults. Let the application registry validate long IDs on both carriers. |
| Message | normalizeEventResponse yields [model, operation, id, serializedPayload]. | [name, "update", id] or fourth field { data: piece }. | JSON of the normalized tuple. Preserve the wrapper as application payload. |
| Heartbeat | Root emits heartbeat every 15 s. | Ping every 15 s, terminate after two missed beats unless still writing. | Same heartbeat semantics, native ping/pong for liveness. |
| Takeover | Subscription claim evicts the previous stream. Broadcast permits concurrent streams. | Fresh keys avoid takeover. | One registry across carriers. Only the current claim can remove topics. |
| Errors | HTTP rejection or SSE error. | 403 on failed origin policy, 503 stopping, 1008 bad input, 4401 bad token. | HTTP rejection before upgrade, protocol close on stream failure. |
| Close | Unobserve, release and remove only if current. | Stop timers, settle sends, unobserve, release and remove. | Same cleanup with claim guard. Reject late writes and cancel pending admissions. |

## Browser contract

| Part | for-http SSE today | Harness WebSocket today | Proposed for-http WebSocket |
| --- | --- | --- | --- |
| Enable | HttpAdapter creates HttpDispatcher. events defaults true, eventsSubscription opts in. | ConnectionAdapter substitutes a Dispatch via cast. | Same dispatcher and flags. Select carrier in HttpConfig. |
| Address | protocol, host, eventsListenerPath, cid query for scoped sessions. | ws or wss at the same listener path. | Derive ws/wss after URL rewriting. No credentials in URLs. |
| Credentials | eventHeaderResolver and credentials include. Correlation header on scoped requests. | Token read for first frame on each attempt. | Refresh headers on each HTTP authorization. Browser upgrade uses a one-use grant. |
| Topics | Sorted observer topics, signature deduplication, forced sync after reconnect. | Coalesced lists sent on open and changes. | Reuse syncSubscriptions and session generation checks. |
| Delivery | ServerEventConnector caches by URL, parses payloads and fans out EventHandlers. | Direct JSON to updateObservers. | Shared parser and handlers. Isolate cache by carrier and listening session. |
| Heartbeat | Control messages stay outside observer delivery. | Browser handles pong. | Keep control traffic out of observers. |
| Reconnect | eventsReconnect defaults to 1–30 s exponential backoff with jitter. | 1–10 s doubling until a message arrives. | Use configured 1–10 s in harness. Reset after verified acceptance, including idle streams. |
| Failure | onError, failed waiters and background retry. | lost on close or missing initial change after 5 s. | Notify on unexpected loss. Keep per-item timeout. Browser upgrade status may be opaque. |
| Close | Last listener closes, cancels retry and clears cache. Dispatcher attempts unsubscribe. | Detach socket synchronously and cancel retry. | Invalidate generation before awaiting cleanup. Ignore stale callbacks and late POSTs. |

## Browser authorization and reconnect

A browser WebSocket cannot set Authorization or x-correlation-id. Reuse the authenticated
subscribe POST for initial admission and each retry. Request an optional grant in the body.
Return it alongside accepted topics. Ordinary topic changes need no grant.
For broadcast, the same controller handles grant-only requests without creating subscriptions.
Use a short-lived random single-use grant in Sec-WebSocket-Protocol, alongside a fixed protocol.
Select only the fixed protocol. Send 101 only after admission. Redact the entire offer from logs. Never send the bearer there.
Bind the grant to route, origin, authenticated identity, correlation and any admitted device.
Recheck device admission at upgrade. Consume atomically before observing. Reject replay or mismatch.
Fail closed on rejected POST. Require shared grant and registry state or affinity across replicas.
Proxy support for the protocol header and affinity is unverified. Test through the remote entry.
A reconnect can race the old close. Reserve the accepted list with the grant and restore it
atomically with takeover. Invalidate pending grants on unsubscribe or newer admission.
Serialize POSTs per session and update pending lists on topic changes.
Resync the latest list after opening. Keep one correlation per listening session across retries.
A new session gets a new id. Test rapid navigation and concurrent tabs with distinct credentials.

## Public surface and ownership

**One-way doors** are the exported options, grant exchange, event framing and takeover semantics.
Approve these before publishing. Keep carrier classes internal and add JSDoc to changed exports.
Use existing package barrels, module registration and test conventions.

**for-nest** · src/types.ts and src/events-module/
- Keep `DecafStreamModule.forFlavours(flavours: string[], path?: string, options?: ObserverEventsOptions): DynamicModule`.
- Add `ObserverEventsOptions.websocket?: boolean` and `ObserverEventsOptions.stream?: ObserverStreamOptions`.
- Export `ObserverStreamOptions` with these optional members for both carriers
  - `admit?: (request: IncomingMessage) => boolean | Promise<boolean>`
  - `acceptTopics?: (request: IncomingMessage, topics: string[]) => Promise<string[]>`
  - `onClaim?: (request: IncomingMessage, fingerprint: string) => void`
  - `limits?: { topics?: number; messageBytes?: number; behindBytes?: number; stalledMs?: number; sendingGraceMs?: number }`
- Extend SubscriptionPayload with `grant?: boolean` and the response with `grant?: string`.
- EventsSubscriptionController.ts applies authorization and topic validation. Keep registry injection.
- Extract common observation and guarded teardown from EventsController.ts into EventsStream.ts.
- EventsWebSocket.ts owns upgrade, ping and bounded writes. Register through DecafStreamModule.
- Use Nest lifecycle and HttpAdapterHost. NestBootstraper has no direct stream registration.
- Load ws only on opt-in as an optional for-nest peer. Fail clearly if explicitly enabled and absent.
- Harness already supplies ws. for-http uses the browser API. Verify SSE-only install without ws.

**for-http** · src/types.ts, src/HttpDispatcher.ts and src/event/
- Add `HttpConfig.eventsTransport?: "sse" | "websocket"` and `HttpConfig.onEventsLost?: (error?: unknown) => void`.
- Keep `ServerEventConnector.open(url: string, headers?: ServerEventConnectorHeaders, options?: ServerEventConnectorOptions): ServerEventConnector`.
- Extract shared session logic from ServerEventConnector.ts. Keep its ContextualLoggedClass base.
- ServerWebSocketConnector.ts uses the same EventHandlers, ensureListening, addListener and close.
- HttpDispatcher selects the connector. Keep HttpAdapter.observe and unObserve subscription sync.
- Treat an absent or normalized null fourth field as an invalidation in harness only.
  Test omitted payload vs explicit null and bulk arrays.

## Harness boundary

- Ours · admit applies Host and Origin to local requests and assertDeviceRoute to admitted visitors.
- Ours · acceptTopics uses deviceMayObserveTopic and UpdateSourceService.accept. Recheck on delivery
  through UpdateSubscriptions.matches. Use onClaim to bind the actual visitor and clear only on current release.
- Ours · register/check/open, one watch per item, initial invalidation and changed(data) stay in harness.
- Ours · GeneralSettings.connection at reload, forced page choice and plugin connection overrides.
  Keep one shared adapter per type and separate adapters for own flows. Hidden SSE rests after 250 ms
  unless requested. WebSocket stays active. Map onEventsLost to lost without changing screen callers.
- Generic · feature-probe shouldUpgradeCallback. Preserve unrelated upgrades including h2c.
  Keep unsupported Node diagnostics in harness status routes. Current range ^22.21.0 || >=24.9.0.
- Generic · bound messages and pending bytes at 1 MiB each, stall at 10 s, writing grace 120 s.
  Await each socket send or drop and settle on close. SSE keeps immediate completion.
  Harness retains paced producers and sequence-based recovery. A write callback proves local progress only.

## Delivery and rollback

Estimates in engineer-days including tests. Each stage needs its own proof before proceeding.
1. Missing for-nest release alone, as-is (½–1). Verify tag, package exports and SSE fingerprint tests.
   Publication status unverified. Harness lock lists 1.2.0 for both libraries, local for-http says 0.21.1.
   Confirm the intended revisions first. Keep the previous lock on failure.
2. for-nest (5–8). Extend registry, fingerprint and concurrency tests across carriers. Exercise
   replay, revocation, takeover, stalled writes, shutdown and unsupported Node. Disable the option to revert.
3. for-http (4–6). Extend dispatcher and SSE integration tests for auth refresh, cache isolation,
   retries and shutdown races. Publish compatible library releases before adoption. Default back to SSE.
4. Harness (5–8). Until publication keep the current pair. Stage both ends together behind a
   temporary rollout switch. Use distinct mounted paths during coexistence to avoid mixed protocols.
   Restore the preceding matched pair on failure. Owner verifies each item before advancing.
   Files first (recheck), Git, notices, files extras, conversation, workflow, agentic runs, recovery,
   terminal, then browser image. Check initial read, reconnect and cleanup for each. Test slow consumers last.
   Confirm actual registrations before rollout. Recovery wiring is unverified.
5. Remove the switch and restore /updates after old clients drain. Verify plugins and remote access.
   Revert the cleanup as a unit. About 400 gross lines leave (87 door, 208 socket, 105 dispatcher).
   Net savings depend on policy hooks and compatibility tests.

## Approval questions

- Maintainer · accept the one-use grant? Recommend it for header-based clients and correlation isolation.
- Maintainer · accept bounded delivery and optional shared policy hooks? Recommend both with SSE defaults intact.
- Owner · approve temporary parallel mounts? Recommend them for independent rollback and old tabs.
- Owner · approve the release order and final heavy-flow tests? Require a slow reader alongside a healthy page.
