# Chromium-control proposals

Question: which Chromium-control approach should the decaf `plugins/browser` backend use?
Three proposals, one per lens. No recommendation; the three shapes are not ranked.

Constraint shared by all: implementation dispatches may not install dependencies, so any
package or lockfile change needs the owner/orchestrator before tests that import it can run.

## P1 — minimal and local: keep dsh's `puppeteer-core` port

Lens: smallest change at the point of the symptom. The planned backend
(DSH-MAP §1) is a file-for-file port already typed against `puppeteer-core`
(`Page`, `CDPSession`, `Browser`). The symptom is the absent dependency, not the code:
`plugins/browser/package.json` has no `puppeteer-core`, and root `node_modules` has none.

- **Where it changes:** `plugins/browser/package.json` (add `puppeteer-core@25.5.0`);
  `plugins/browser/src/backend/browser/manager.ts` (dynamic `import("puppeteer-core")`, as in
  dsh). No changes to the ported `cdp/client.ts`, `dom/service.ts`, `browser/*` or
  `screencast/*`.
- **Blast radius:** only the manifest and lockfile; ported files follow dsh one-to-one.
  `@puppeteer/browsers` is not needed (installer out of scope; system/configured Chrome
  resolution only).
- **Adapter boundary:** none; dsh's own boundary is `puppeteer-core`. DOM and screencast
  already sit on CDP plus structural faces.
- **Dependency/lockfile impact:** new runtime dependency in `plugins/browser`; the plugin
  is not a workspace entry in root `package-lock.json`, so resolution/packaging needs owner
  confirmation and an install or approved lockfile change before tests can import it.
- **Testability with a fake driver:** as in dsh, tests mock the `puppeteer-core` module
  (`identity.test.ts`, `browser-start.test.ts`, …); `screencast.ts` faces stay fakeable.
  Decaf `.test.ts` suites have no injected seam without adding one.
- **Port fidelity:** highest; code copied close to verbatim and behaviour matches the dsh
  reference.
- **Pros:** least new code, no abstraction, lowest behavioural-drift risk, matches DSH-MAP.
- **Cons:** blocked on dependency install/lockfile; coupled to a third-party driver version;
  Puppeteer types leak through ported backend files; module-mocking test style.
- **Risk:** medium-low technically; schedule risk while install approval is pending.

## P2 — at the boundary: driver seam with a `playwright-core` adapter

Lens: fix where the call enters Chromium. Put a narrow structural driver boundary between
the plugin's browser logic and Chromium, implemented with `playwright-core@1.65.0` already
present in root `node_modules` via devDependency `@playwright/test`. It generalises the
fakeable faces already used in `screencast.ts` (`CdpLike`, `PageLike`, `TabLike`,
`ManagerLike`, `SharedManagerLike`).

- **Where it changes:** new `plugins/browser/src/backend/browser/driver.ts` (structural
  browser/page/CDP-session/target faces) and
  `plugins/browser/src/backend/browser/playwright-driver.ts`; `browser/manager.ts` launches
  through the driver; `cdp/client.ts` takes a minimal session face instead of `CDPSession`;
  `dom/service.ts`, `page-state.ts`, `verification.ts` use a narrow page face (they mostly
  call `CDPClient` already); `screencast/registry.ts` can consume the same faces.
- **Blast radius:** roughly 5–7 ported files plus the two new driver files; DOM algorithms
  and `src/shared`/Angular UI untouched.
- **Adapter boundary:** at Chromium launch and page/session creation; everything above
  speaks structural interfaces and CDP commands.
- **Dependency/lockfile impact:** `playwright-core` is only a root devDependency; it must be
  declared as a runtime dependency of `plugins/browser` (manifest and lockfile change) to
  be valid for a packaged plugin. No download is needed to resolve it now. Playwright's
  launch transport (pipe/no debug port), launch args, process handle and window sizing must
  be verified against the target Chromium.
- **Testability with a fake driver:** best; inject a fake driver in tests with no module
  mocking, matching dsh's structural-face pattern.
- **Port fidelity:** medium-high; CDP and DOM layers port close to verbatim once retyped.
  Page-level helpers (`goto`, wait semantics, keyboard/mouse, request interception,
  init scripts, `targetcreated`, `bringToFront`, process kill) need Playwright equivalents
  and behaviour checks; divergence is concentrated in the adapter.
- **Pros:** usable today without an install; clean seam and fakeable tests; no `puppeteer-core`
  dependency; driver can be swapped later.
- **Cons:** more upfront code than P1; Playwright and Puppeteer semantics differ in
  interception, init scripts, CDP sessions/targets and viewport behaviour; root devDependency
  still requires manifest/lockfile correction.
- **Risk:** medium; mainly adapter behaviour mismatches (headed identity, window fit,
  screencast, tab lifecycle).

## P3 — structural: raw CDP over `--remote-debugging-pipe` with Node built-ins

Lens: remove the whole class of failure (dependency availability, third-party version drift,
and Page-API mismatch) by making Chromium control a first-party protocol boundary. Launch
Chromium with `--remote-debugging-pipe` and speak CDP JSON over stdio using Node built-ins
(`node:child_process`, `node:stream`); everything above goes through the existing
`CDPClient` abstraction. No browser-automation package.

- **Where it changes:** new `plugins/browser/src/backend/cdp/transport.ts` (pipe framing),
  and a launch/session/target layer replacing Puppeteer in `browser/manager.ts`;
  `cdp/client.ts` owns browser and child sessions plus OOPIF attach; `dom/service.ts` and
  below drop `puppeteer-core` `Page` types; page-level helpers currently delegated to
  Puppeteer move to CDP commands in `browser/runtime.ts`, `browser/page-tools.ts`,
  `browser/window-fit.ts`, `browser/identity.ts`, `auto-identity.ts`,
  `screencast/registry.ts`, plus child-process lifecycle and kill fallback.
- **Blast radius:** high — launch/transport, target and session routing (including OOPIF),
  navigation/wait semantics, input dispatch, request interception, init scripts, tab
  lifecycle and process cleanup, and the page faces consumed by tools and screencast. The
  large DOM tree/serializer/markdown code stays put where it already uses CDP.
- **Adapter boundary:** raw CDP at the browser process pipe; everything above is CDP and
  structural faces.
- **Dependency/lockfile impact:** none; no new package or lockfile change.
- **Testability with a fake driver:** good below the transport (fake CDP session/command
  layer, as in dsh); the launch and pipe framing still require an integration test with a
  real Chromium binary.
- **Port fidelity:** lowest at the page-behaviour level. CDP/DOM internals keep fidelity,
  but Puppeteer's launch defaults, navigation waits, interception, init scripts,
  keyboard/input dispatch, session/target lifecycle and kill path must be reproduced as new
  code.
- **Pros:** zero dependency or install surface; no API drift; full control of pipe, launch
  args, sandbox flags and sessions; small runtime footprint.
- **Cons:** largest implementation scope; substantial new low-level code; subtle behaviour
  divergence risk for tools and screencast; integration tests need a Chrome binary.
- **Risk:** high; multi-round effort and parity drift risk.
