const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const [API, WEB, WS, EVID] = process.argv.slice(2);
const results = {};
const failures = [];
const note = (k, v) => { results[k] = v; console.log(k, JSON.stringify(v)); };
const check = (k, ok, detail) => { note(k, { ok: !!ok, ...(detail !== undefined ? { detail } : {}) }); if (!ok) failures.push(k); };
const layoutFor = (w) => ({
  right: { visibility: true, width: w, height: 260, position: 'right', lastDocked: 'right', floatingPosition: { x: 96, y: 96 }, expanded: false },
  top: { visibility: true }, main: { visibility: true, minWidth: 360 }, bottom: { visibility: true, minWidth: 360 }, footer: { visibility: false, height: 36 }, absolute: { visibility: true },
});
async function newPage(browser, { dark = false, rightWidth = 320 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: dark ? 'dark' : 'light', acceptDownloads: true });
  await ctx.addInitScript(({ api, darkMode, layout }) => {
    globalThis.HARNESS_API_BASE_URL = api;
    try {
      localStorage.setItem('dcf-color-scheme', darkMode ? 'dark' : 'light');
      localStorage.setItem('harness.shell-layout.v1', JSON.stringify(layout));
    } catch {}
    const created = [];
    const revoked = [];
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); created.push(url); return url; };
    URL.revokeObjectURL = (url) => { revoked.push(url); return revoke(url); };
    globalThis.__objectUrls = { created, revoked };
  }, { api: API, darkMode: dark, layout: layoutFor(rightWidth) });
  const page = await ctx.newPage();
  return { ctx, page };
}
async function openFiles(page) {
  await page.goto(`${WEB}/workspace/${WS}`);
  await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);
  const card = page.locator('[data-testid="harness-right-panel-card-files.panel"]:visible');
  if (await card.count()) await card.first().click();
  await page.locator('[data-testid="workspace-files"]:visible').waitFor({ timeout: 15000 });
  await page.locator('[data-testid="workspace-files-entry"]:visible').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(700);
}
const row = (page, p) => page.locator(`[data-testid="workspace-files-entry"][data-path="${p}"]:visible`).first();
async function openMenu(page, p) {
  await row(page, p).locator('button').click({ button: 'right' });
  await page.locator('[data-testid="workspace-files-menu"]').waitFor({ state: 'attached', timeout: 5000 });
  await page.waitForTimeout(200);
}
async function clickMenu(page, id) {
  const button = page.locator(`[data-testid="${id}"] button`).first();
  if (await button.count()) await button.click(); else await page.locator(`[data-testid="${id}"]`).first().click();
}
(async () => {
  const browser = await chromium.launch();

  // 1. Ctrl+P from the focused terminal textarea and from the composer.
  const p1 = await newPage(browser);
  await openFiles(p1.page);
  await p1.page.locator('[data-testid="harness-right-panel-add"] button:visible').click();
  await p1.page.locator('[data-testid="harness-right-panel-card-terminal.panel"]:visible').waitFor({ timeout: 8000 });
  await p1.page.locator('[data-testid="harness-right-panel-card-terminal.panel"]:visible').click();
  const term = p1.page.locator('ngx-decaf-terminal .xterm-helper-textarea, ngx-decaf-terminal textarea').first();
  await term.waitFor({ state: 'attached', timeout: 10000 });
  await term.evaluate((el) => el.focus());
  const termFocused = await p1.page.evaluate(() => document.activeElement?.classList?.contains('xterm-helper-textarea') || document.activeElement?.tagName === 'TEXTAREA');
  await p1.page.evaluate(() => {
    window.__ctrlp = { capture: null, bubble: null };
    const isP = (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p';
    document.addEventListener('keydown', (e) => { if (isP(e) && window.__ctrlp.capture === null) window.__ctrlp.capture = e.defaultPrevented; }, true);
    document.addEventListener('keydown', (e) => { if (isP(e) && window.__ctrlp.bubble === null) window.__ctrlp.bubble = e.defaultPrevented; }, false);
  });
  await p1.page.keyboard.press('Control+P');
  await p1.page.waitForTimeout(700);
  const terminalCtrlP = await p1.page.evaluate(() => {
    const input = document.querySelector('[data-testid="workspace-files-search"] input');
    return {
      activeTab: Array.from(document.querySelectorAll('[data-testid="harness-right-panel-tab"]')).find((e) => e.getAttribute('aria-selected') === 'true')?.textContent?.trim() || '',
      focusedSearch: !!input && document.activeElement === input,
      filesTabs: Array.from(document.querySelectorAll('[data-testid="harness-right-panel-tab"]')).filter((e) => (e.textContent || '').trim() === 'Files').length,
      ctrlp: window.__ctrlp,
    };
  });
  check('ctrlPInTerminal', termFocused && terminalCtrlP.ctrlp.capture === true && terminalCtrlP.activeTab === 'Files' && terminalCtrlP.focusedSearch && terminalCtrlP.filesTabs === 1, { termFocused, terminalCtrlP });
  await p1.page.screenshot({ path: path.join(EVID, 'round1-ctrlp-terminal.png') });

  // 2. Escape from the search settings returns focus to the settings toggle / search field.
  await p1.page.locator('[data-testid="workspace-files-search-settings-toggle"] button:visible').click();
  await p1.page.locator('[data-testid="workspace-files-search-settings"]:visible').waitFor({ timeout: 5000 });
  const close = p1.page.locator('[data-testid="workspace-files-settings-close"] button:visible');
  await close.focus();
  const beforeEscape = await p1.page.evaluate(() => ({ tag: document.activeElement?.tagName, aria: document.activeElement?.getAttribute('aria-label'), within: !!document.activeElement?.closest('[data-testid="workspace-files"]') }));
  await p1.page.keyboard.press('Escape');
  await p1.page.waitForTimeout(300);
  const afterEscape = await p1.page.evaluate(() => {
    const active = document.activeElement;
    const toggle = document.querySelector('[data-testid="workspace-files-search-settings-toggle"] button');
    const search = document.querySelector('[data-testid="workspace-files-search"] input');
    return {
      settingsOpen: !!document.querySelector('[data-testid="workspace-files-search-settings"]'),
      tag: active?.tagName,
      activeTestId: active?.closest('[data-testid]')?.getAttribute('data-testid') || null,
      within: !!active?.closest('[data-testid="workspace-files"]'),
      isToggle: active === toggle,
      isSearch: active === search,
    };
  });
  check('escapeSettingsFocus', !afterEscape.settingsOpen && afterEscape.within && !!(afterEscape.isToggle || afterEscape.isSearch) && afterEscape.tag !== 'BODY', { beforeEscape, afterEscape });
  await p1.page.screenshot({ path: path.join(EVID, 'round1-settings-escape-focus.png') });

  // 3. Download and save-as fallback revoke their object URLs.
  await p1.page.locator('[data-testid="workspace-files-search-toggle"] button:visible').click();
  await p1.page.waitForTimeout(300);
  const dl1 = p1.page.waitForEvent('download', { timeout: 8000 });
  await openMenu(p1.page, 'README.md');
  await clickMenu(p1.page, 'workspace-files-menu-download');
  const download1 = await dl1.catch(() => null);
  await p1.page.waitForTimeout(300);
  const afterDownload = await p1.page.evaluate(() => ({ created: [...globalThis.__objectUrls.created], revoked: [...globalThis.__objectUrls.revoked] }));
  await p1.page.evaluate(() => { try { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); } catch {} });
  const dl2 = p1.page.waitForEvent('download', { timeout: 8000 });
  await openMenu(p1.page, 'README.md');
  await clickMenu(p1.page, 'workspace-files-menu-save-as');
  const download2 = await dl2.catch(() => null);
  await p1.page.waitForTimeout(300);
  const afterSaveAs = await p1.page.evaluate(() => ({ created: [...globalThis.__objectUrls.created], revoked: [...globalThis.__objectUrls.revoked] }));
  check('downloadObjectUrlRevoked', afterDownload.created.length === 1 && afterDownload.revoked.includes(afterDownload.created[0]), { filename: download1?.suggestedFilename() ?? null, afterDownload });
  check('saveAsFallbackObjectUrlRevoked', afterSaveAs.created.length === 2 && afterSaveAs.revoked.includes(afterSaveAs.created[1]), { filename: download2?.suggestedFilename() ?? null, afterSaveAs });
  await p1.ctx.close();

  // 4. Fill-width tree overlay has a visible close control.
  const p2 = await newPage(browser);
  await openFiles(p2.page);
  await row(p2.page, 'src').locator('button').click();
  await p2.page.waitForTimeout(600);
  await row(p2.page, 'src/app.ts').locator('button').click();
  await p2.page.locator('[data-testid="workspace-files-file-view"]:visible').waitFor({ timeout: 10000 });
  await p2.page.waitForTimeout(300);
  await p2.page.locator('[data-testid="workspace-files-tree-toggle"] button:visible').click();
  await p2.page.waitForTimeout(300);
  const closeTree = p2.page.locator('[data-testid="workspace-files-tree-close"] button:visible');
  const closeTreeCount = await closeTree.count();
  await p2.page.screenshot({ path: path.join(EVID, 'round1-overlay-close-320.png') });
  if (closeTreeCount) await closeTree.click();
  await p2.page.waitForTimeout(300);
  const overlayAfter = await p2.page.evaluate(() => ({
    treeVisible: !!document.querySelector('[data-testid="workspace-files-tree-pane"]'),
    fileVisible: !!document.querySelector('[data-testid="workspace-files-file-view"]'),
  }));
  check('fillOverlayCloseControl', closeTreeCount === 1 && !overlayAfter.treeVisible && overlayAfter.fileVisible, { closeTreeCount, overlayAfter });
  await p2.ctx.close();

  fs.writeFileSync(path.join(EVID, 'round1-live-results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log('FAILURES', JSON.stringify(failures));
  await browser.close();
  process.exitCode = failures.length ? 1 : 0;
})().catch((err) => {
  console.error('LIVE FIX WALK ERROR', err);
  fs.writeFileSync(path.join(EVID, 'round1-live-results.json'), JSON.stringify({ ...results, error: String(err) }, null, 2) + '\n');
  process.exit(1);
});
