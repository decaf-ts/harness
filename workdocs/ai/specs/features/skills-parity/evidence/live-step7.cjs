// Step 7 of the live scenario: after a server restart the same session accepts another
// message without appending a second initial skill catalog.
// Usage: node live-step7.cjs <api> <web> <workspaceId> <sessionId> <evidenceDir>
const { chromium } = require("/home/demerson/development/pdm/harness/node_modules/playwright");
const fs = require("node:fs");
const path = require("node:path");
const [API, WEB, WS, SESSION, EVID] = process.argv.slice(2);
const get = async (p) => (await fetch(`${API}${p}`)).json();
const catalogEvents = async () => {
  const events = await get(`/sessions/${SESSION}/events`);
  return events
    .filter((e) => e.type === "skills/catalog-update")
    .map((e) => ({
      id: e.id,
      initial: e.payload?.initial,
      complete: e.payload?.complete,
      names: (e.payload?.catalog ?? []).map((s) => s.name),
      digest: e.payload?.digest?.slice(0, 12),
    }));
};
(async () => {
  const results = {};
  results.beforeRestart = await catalogEvents();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((a) => {
    globalThis.HARNESS_API_BASE_URL = a;
  }, API);
  const page = await ctx.newPage();
  await page.goto(`${WEB}/workspace/${WS}?sessionId=${SESSION}`);
  await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(2500);
  const box = page
    .locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]')
    .first();
  await box.click();
  await box.fill("after-restart");
  await page.keyboard.press("Enter");
  await page.getByText("Model reply: after-restart").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(900);
  results.afterRestart = await catalogEvents();
  results.initialCountBefore = results.beforeRestart.filter((e) => e.initial).length;
  results.initialCountAfter = results.afterRestart.filter((e) => e.initial).length;
  results.sameCatalogEvents =
    JSON.stringify(results.beforeRestart) === JSON.stringify(results.afterRestart);
  await page.screenshot({ path: path.join(EVID, "after-transcript-after-restart-wide-light.png") });
  fs.writeFileSync(path.join(EVID, "live-step7-results.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  await ctx.close();
  await browser.close();
})().catch((err) => {
  console.error("STEP7 ERROR", err);
  fs.writeFileSync(path.join(EVID, "live-step7-results.json"), JSON.stringify({ error: String(err) }, null, 2));
  process.exit(1);
});
