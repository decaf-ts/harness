const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const [API, WEB, WS, EVID] = process.argv.slice(2);
const results = {};
const failures = [];
const note = (k, v) => { results[k] = v; console.log(k, JSON.stringify(v)); };
const check = (k, ok, detail) => { note(k, { ok: !!ok, ...(detail !== undefined ? { detail } : {}) }); if (!ok) failures.push(k); };
const shot = async (page, name) => page.screenshot({ path: path.join(EVID, name) });
const layoutFor = (w) => ({
  right: { visibility: true, width: w, height: 260, position: 'right', lastDocked: 'right', floatingPosition: { x: 96, y: 96 }, expanded: false },
  top: { visibility: true }, main: { visibility: true, minWidth: 360 }, bottom: { visibility: true, minWidth: 360 }, footer: { visibility: false, height: 36 }, absolute: { visibility: true },
});
async function newPage(browser, { width = 1440, height = 900, dark = false, rightWidth = 320 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addInitScript(({ api, darkMode, layout }) => {
    globalThis.HARNESS_API_BASE_URL = api;
    try {
      localStorage.setItem('dcf-color-scheme', darkMode ? 'dark' : 'light');
      localStorage.setItem('harness.shell-layout.v1', JSON.stringify(layout));
    } catch {}
  }, { api: API, darkMode: dark, layout: layoutFor(rightWidth) });
  const page = await ctx.newPage();
  const failed = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  return { ctx, page, failed };
}
async function openWorkspace(page) {
  await page.goto(`${WEB}/workspace/${WS}`);
  await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);
}
async function openFiles(page, { narrow = false } = {}) {
  if (narrow) {
    await page.keyboard.press('Control+P');
  } else {
    const right = await page.locator('[data-testid="root-shell"]').getAttribute('data-right');
    if (right !== 'open') {
      await page.locator('[data-testid="root-shell-top-right-toggle"] button, [data-testid="root-shell-right-toggle"] button').first().click();
      await page.waitForTimeout(400);
    }
    await page.locator('[data-testid="harness-right-panel-card-files.panel"]:visible').first().click();
  }
  await page.locator('[data-testid="workspace-files"]:visible').waitFor({ timeout: 15000 });
  await page.locator('[data-testid="workspace-files-entry"]:visible').first().waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid="workspace-files-search-toggle"]'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
}
const row = (page, p) => page.locator(`[data-testid="workspace-files-entry"][data-path="${p}"]:visible`).first();
async function openMenu(page, p) {
  await row(page, p).locator('button').click({ button: 'right' });
  await page.locator('[data-testid="workspace-files-menu"]').waitFor({ state: 'attached', timeout: 5000 });
  await page.waitForTimeout(200);
}
async function itemIds(page) {
  return page.locator('[data-testid="workspace-files-menu"] ngx-decaf-dropdown-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
}
async function capture(browser, scheme) {
  const { ctx, page, failed } = await newPage(browser, { dark: scheme === 'dark', rightWidth: 320 });
  await openWorkspace(page);
  await openFiles(page);
  const rows = await page.locator('[data-testid="workspace-files-entry"]:visible').evaluateAll((els) => els.map((e) => e.getAttribute('data-path')));
  check(`disabled.${scheme}.tree`, rows.includes('src') && rows.includes('README.md'), { rows });
  await shot(page, `after-disabled-tree-320-${scheme}.png`);
  await openMenu(page, 'src/app.ts').catch(async () => {
    await row(page, 'src').locator('button').click();
    await page.waitForTimeout(700);
    await openMenu(page, 'src/app.ts');
  });
  const fileMenu = await itemIds(page);
  check(`disabled.${scheme}.fileMenu`, !fileMenu.includes('workspace-files-menu-reveal') && !fileMenu.includes('workspace-files-menu-chat') && !fileMenu.includes('workspace-files-menu-download') && !fileMenu.includes('workspace-files-menu-save-as') && fileMenu.includes('workspace-files-menu-open'), { fileMenu });
  await shot(page, `after-disabled-menu-320-${scheme}.png`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await row(page, 'src/app.ts').locator('button').click();
  await page.locator('[data-testid="workspace-files-file-view"]:visible').waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  const fileText = (await page.locator('[data-testid="workspace-files-file-view"]:visible').innerText()).trim();
  check(`disabled.${scheme}.fileView`, fileText.includes('export const app'), { fileText: fileText.slice(0, 120) });
  await shot(page, `after-disabled-fileview-320-${scheme}.png`);
  await page.locator('[data-testid="workspace-files-file-close"] button:visible').click();
  await page.waitForTimeout(300);
  await openMenu(page, 'src');
  const folderMenu = await itemIds(page);
  check(`disabled.${scheme}.folderMenu`, !folderMenu.includes('workspace-files-menu-reveal') && folderMenu.includes('workspace-files-menu-copy-path'), { folderMenu });
  await page.keyboard.press('Escape');
  note(`disabled.${scheme}.failedRoutes`, failed.filter((u) => u.includes('/files/') || u.includes('/open-with/')));
  await ctx.close();

  const narrow = await newPage(browser, { width: 390, height: 844, dark: scheme === 'dark', rightWidth: 320 });
  await openWorkspace(narrow.page);
  await openFiles(narrow.page, { narrow: true });
  await shot(narrow.page, `after-disabled-tree-390-${scheme}.png`);
  note(`disabled.narrow.${scheme}`, { drawer: await narrow.page.locator('[data-testid="root-shell"]').getAttribute('data-drawer') });
  await narrow.ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  await capture(browser, 'light');
  await capture(browser, 'dark');
  fs.writeFileSync(path.join(EVID, 'live-disabled-results.json'), JSON.stringify(results, null, 2));
  console.log('FAILURES', JSON.stringify(failures));
  await browser.close();
  process.exitCode = failures.length ? 1 : 0;
})().catch((err) => {
  console.error('DISABLED WALK ERROR', err);
  fs.writeFileSync(path.join(EVID, 'live-disabled-results.json'), JSON.stringify({ ...results, error: String(err) }, null, 2));
  process.exit(1);
});
