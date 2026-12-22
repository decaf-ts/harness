// Steps 6 and 7 of the live scenario: save the Skills settings, reload, verify the
// next message carries the new catalog, then verify a server restart does not append
// a second initial catalog.
// Usage: node live-steps67.cjs <api> <web> <workspaceId> <sessionId> <evidenceDir>
const { chromium } = require("/home/demerson/development/pdm/harness/node_modules/playwright");
const fs = require("node:fs");
const path = require("node:path");
const [API, WEB, WS, SESSION, EVID] = process.argv.slice(2);
const results = {};
const note = (k, v) => {
  results[k] = v;
  console.log(k, JSON.stringify(v));
};
const get = async (p) => (await fetch(`${API}${p}`)).json();
const eventsOf = async (sessionId) => await get(`/sessions/${sessionId}/events`);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((a) => {
    globalThis.HARNESS_API_BASE_URL = a;
  }, API);
  const page = await ctx.newPage();
  const failed = [];
  page.on("response", (r) => {
    if (r.url().includes("/settings") || r.url().includes("/skills")) {
      if (r.request().method() !== "GET" || r.status() >= 400) {
        failed.push(`${r.status()} ${r.request().method()} ${r.url()}`);
      }
    }
  });

  // Settings: invalid cap did not persist, defaults still stored.
  const before = await get("/settings");
  note("6.beforeSave", before.values?.skills ?? null);

  await page.goto(`${WEB}/settings/skills`);
  const cap = page.locator('[data-name="catalogDescriptionMaxLength"] input');
  await cap.waitFor({ timeout: 30000 });
  await page.waitForTimeout(600);
  await cap.fill("10");
  await page.locator('[data-name="excludedSkills"] input').fill("review-pr");
  const put = page.waitForResponse(
    (r) => r.url().endsWith("/settings") && r.request().method() === "PUT",
    { timeout: 15000 }
  );
  await page.locator('[data-testid="main"] button[type="submit"]').click();
  const putResponse = await put;
  note("6.putStatus", putResponse.status());
  await page.waitForTimeout(1200);
  const saved = await get("/settings");
  note("6.saved", saved.values?.skills ?? null);
  await page.screenshot({ path: path.join(EVID, "after-settings-skills-saved-wide-light.png") });

  await page.reload();
  await page.locator('[data-name="catalogDescriptionMaxLength"] input').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  note("6.afterReload", {
    cap: await page.locator('[data-name="catalogDescriptionMaxLength"] input').inputValue(),
    excluded: await page.locator('[data-name="excludedSkills"] input').inputValue(),
    roots: await page.locator('[data-name="customRoots"] input').inputValue(),
    watch: await page.locator('input[name="watch"]').isChecked(),
  });

  // Next message in the open session carries the new catalog without review-pr.
  const wsPage = await ctx.newPage();
  await wsPage.goto(`${WEB}/workspace/${WS}?sessionId=${SESSION}`);
  await wsPage.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await wsPage.waitForTimeout(2500);
  const box = wsPage
    .locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]')
    .first();
  await box.click();
  await box.fill("after-exclude");
  await wsPage.keyboard.press("Enter");
  await wsPage.getByText("Model reply: after-exclude").first().waitFor({ timeout: 30000 });
  await wsPage.waitForTimeout(800);
  const eventsAfterSettings = await eventsOf(SESSION);
  const catalogEventsAfterSettings = eventsAfterSettings
    .filter((e) => e.type === "skills/catalog-update")
    .map((e) => ({
      id: e.id,
      initial: e.payload?.initial,
      complete: e.payload?.complete,
      names: (e.payload?.catalog ?? []).map((s) => s.name),
      digest: e.payload?.digest?.slice(0, 12),
    }));
  note("6.eventsAfterSettings", catalogEventsAfterSettings);
  await wsPage.screenshot({ path: path.join(EVID, "after-transcript-excluded-wide-light.png") });

  // Step 7: restart the server outside this script; the script writes the session id
  // so the wrapper can restart and run the second half.
  fs.writeFileSync(path.join(EVID, "live-steps67-results.json"), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(EVID, "live-steps67-session.txt"), SESSION);
  await ctx.close();
  await browser.close();
})().catch((err) => {
  console.error("STEPS67 ERROR", err);
  fs.writeFileSync(path.join(EVID, "live-steps67-results.json"), JSON.stringify({ ...results, error: String(err) }, null, 2));
  process.exit(1);
});
