// BEFORE screenshots at commit 8ae1097 (parent of the first client-lane commit):
// the workspace chat with a skill call and with a sent /name.
// Usage: node live-before.cjs <api> <web> <workspaceId> <evidenceDir>
const { chromium } = require("/home/demerson/development/pdm/harness/node_modules/playwright");
const fs = require("node:fs");
const path = require("node:path");
const [API, WEB, WS, EVID] = process.argv.slice(2);
const results = {};

async function newPage(browser, { width, height, dark }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? "dark" : "light",
  });
  await ctx.addInitScript(
    ({ api, darkMode }) => {
      globalThis.HARNESS_API_BASE_URL = api;
      try {
        localStorage.setItem("dcf-color-scheme", darkMode ? "dark" : "light");
      } catch {}
    },
    { api: API, darkMode: !!dark }
  );
  const page = await ctx.newPage();
  return { ctx, page };
}

async function openWorkspace(page, sessionId) {
  await page.goto(`${WEB}/workspace/${WS}${sessionId ? `?sessionId=${sessionId}` : ""}`);
  await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(2000);
}

async function send(page, text, waitText) {
  const box = page
    .locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]')
    .first();
  await box.click();
  await box.fill(text);
  await page.keyboard.press("Enter");
  if (waitText) {
    await page.getByText(waitText).first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(900);
  }
}

(async () => {
  const browser = await chromium.launch();
  const { ctx, page } = await newPage(browser, { width: 1440, height: 900, dark: false });
  await openWorkspace(page);
  await send(page, "hello", "Skill review-pr loaded. Follow its checklist.");
  results.hello = {
    skillRows: await page.locator('[data-testid="chat-skill-row"]').count(),
    toolGroups: await page.locator('[data-slot="tool-group"]').count(),
    chatText: (await page.locator('[data-testid="workspace-chat"]').innerText()).slice(0, 400),
  };
  await page.screenshot({ path: path.join(EVID, "before-chat-skill-call-wide-light.png") });
  // Expand the folded tool group to show the old generic tool row for the skill call.
  const groupTrigger = page.locator('[data-slot="tool-group"] ngx-decaf-button').first();
  if ((await groupTrigger.count()) > 0) {
    await groupTrigger.locator("button").click();
    await page.waitForTimeout(500);
    results.expandedGroupText = (await page.locator('[data-testid="workspace-chat"]').innerText()).slice(0, 500);
    await page.screenshot({ path: path.join(EVID, "before-chat-skill-call-expanded-group-wide-light.png") });
  }

  await send(page, "/review-pr now", "Using the review-pr instructions.");
  results.sentName = {
    chips: await page.locator('[data-slot="chip"]').count(),
    referenceText: await page.locator("ngx-decaf-chat-reference-text").count(),
    plainParagraph: await page
      .locator('[data-testid="workspace-chat"] article[data-role="user"] p')
      .filter({ hasText: "/review-pr now" })
      .count(),
  };
  await page.screenshot({ path: path.join(EVID, "before-chat-sent-name-wide-light.png") });
  const sessionId = new URL(page.url()).searchParams.get("sessionId");
  results.sessionId = sessionId;
  await ctx.close();

  // Dark wide transcript and 390 px light/dark transcript.
  for (const [label, width, height, dark] of [
    ["wide-dark", 1440, 900, true],
    ["390-light", 390, 844, false],
    ["390-dark", 390, 844, true],
  ]) {
    const p = await newPage(browser, { width, height, dark });
    await openWorkspace(p.page, sessionId);
    await p.page.locator('[data-testid="workspace-chat"] [data-role]').first().waitFor({ timeout: 15000 });
    await p.page.waitForTimeout(1800);
    await p.page.screenshot({ path: path.join(EVID, `before-chat-${label}.png`) });
    await p.ctx.close();
  }

  fs.writeFileSync(path.join(EVID, "live-before-results.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  await browser.close();
})().catch((err) => {
  console.error("BEFORE ERROR", err);
  fs.writeFileSync(path.join(EVID, "live-before-results.json"), JSON.stringify({ ...results, error: String(err) }, null, 2));
  process.exit(1);
});
