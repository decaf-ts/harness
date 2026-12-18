# Chromium-control facts for the fix-proposal step

Confirmed before the proposals were requested (2026-12-18).

## Reference (dsh)

- `src/tools/browser/browser/manager.ts:112-150` launches Chromium through dynamic
  `import("puppeteer-core")` with `pipe: true` (no remote-debugging port), args
  `--disable-blink-features=AutomationControlled`, `--window-size=…` in headless, optional
  `--no-sandbox --disable-setuid-sandbox`; `defaultViewport: headless ? null : viewport`.
- `dsh/package.json` pins `puppeteer-core: 25.5.0` and `@puppeteer/browsers: 3.1.0`.
- The CDP and DOM layers are typed against puppeteer's `Page`, `CDPSession`, `Browser`:
  `browser/cdp/client.ts:82` wraps a `CDPSession`; `browser/dom/service.ts` (1,655 lines) uses
  `Page`/`Frame`/`CDPSession`; `browser/manager.ts` uses `browser.newPage()`,
  `page.createCDPSession()`, `page.setRequestInterception()`, `page.evaluateOnNewDocument()`,
  `page.keyboard`, `page.on("targetcreated")`, `browser.process()?.kill()`.
- `screencast.ts` already drives pages only through structural faces (`CdpLike`, `PageLike`,
  `TabLike`, `ManagerLike`) — fakes work there without any real browser.
- dsh total browser TypeScript (excluding tests and client): ~17.1k lines
  (10.9k DOM, 1.4k screencast registry, 1.1k core rules/ops/tools, 4.7k other agent files).

## Decaf repository today

- `plugins/browser` has shared contracts + finished Angular panel/client; `src/backend/index.ts`
  is `export {}`.
- Root `node_modules`: `playwright-core@1.65.0` present via devDependency `@playwright/test`;
  `puppeteer-core` **absent**; `@puppeteer/browsers` **absent**.
- `plugins/browser/package.json` dependencies: `@decaf-ts/core`, `@decaf-ts/db-decorators`,
  `@decaf-ts/decoration`, `@decaf-ts/decorator-validation`, `@decaf-ts/integrations`,
  `@decaf-ts/ui-decorators`, `@nestjs/common`, `reflect-metadata`.
- The plugin package is not linked in `node_modules` (`package-lock.json` has no
  `plugins/browser` workspace entry), but plugin boot scans compiled source dirs under
  `plugins/*` (`compiledSourcePluginDirs` in `src/server/bootstrap.ts`), so a built
  `plugins/browser/dist` is discoverable without the link.
- Implementation dispatches are forbidden to run dependency installs. Adding
  `puppeteer-core` to `plugins/browser/package.json` therefore needs the owner/orchestrator to
  install it (or approve a lockfile change) before tests that import it can run.

## The three shapes to judge

1. `puppeteer-core` port (dsh's own dependency).
2. `playwright-core` adapter (already present in root `node_modules` as a devDependency).
3. Raw CDP over `--remote-debugging-pipe` with Node built-ins only.

For each: where the adapter boundary sits, blast radius, dependency/lockfile impact,
testability with a fake driver, and port fidelity.
