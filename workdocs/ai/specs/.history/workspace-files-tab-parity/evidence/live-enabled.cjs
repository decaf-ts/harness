const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const [API, WEB, WS, WS_DIR, EVID] = process.argv.slice(2);
const results = {};
const failures = [];
const note = (key, value) => { results[key] = value; console.log(key, JSON.stringify(value)); };
const check = (key, ok, detail) => { note(key, { ok: !!ok, ...(detail !== undefined ? { detail } : {}) }); if (!ok) failures.push(key); };
const shot = async (page, name) => { await page.screenshot({ path: path.join(EVID, name) }); };
const layoutFor = (rightWidth) => ({
  right: { visibility: true, width: rightWidth, height: 260, position: 'right', lastDocked: 'right', floatingPosition: { x: 96, y: 96 }, expanded: false },
  top: { visibility: true },
  main: { visibility: true, minWidth: 360 },
  bottom: { visibility: true, minWidth: 360 },
  footer: { visibility: false, height: 36 },
  absolute: { visibility: true },
});

async function newPage(browser, { width = 1440, height = 900, dark = false, rightWidth = 320 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? 'dark' : 'light',
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await ctx.addInitScript(({ api, darkMode, layout }) => {
    globalThis.HARNESS_API_BASE_URL = api;
    try {
      localStorage.setItem('dcf-color-scheme', darkMode ? 'dark' : 'light');
      if (layout) localStorage.setItem('harness.shell-layout.v1', JSON.stringify(layout));
    } catch {}
  }, { api: API, darkMode: dark, layout: layoutFor(rightWidth) });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const failedUrls = [];
  page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + String(e).split('\n')[0].slice(0, 240)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text().split('\n')[0];
    if (/Failed to load resource|Harness REST|EventStreamError/.test(text)) return;
    consoleErrors.push(text.slice(0, 240));
  });
  page.on('response', (r) => { if (r.status() >= 400) failedUrls.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  return { ctx, page, consoleErrors, failedUrls };
}

async function openWorkspace(page) {
  await page.goto(`${WEB}/workspace/${WS}`);
  await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);
}

async function openFiles(page, { narrow = false } = {}) {
  if (narrow) {
    const drawer = await page.locator('[data-testid="root-shell"]').getAttribute('data-drawer');
    if (drawer !== 'open') {
      const toggle = page.locator('[data-testid="root-shell-top-right-toggle"] button, [data-testid="root-shell-right-toggle"] button').first();
      if (await toggle.count()) await toggle.click();
      else await page.keyboard.press('Control+P');
      await page.waitForTimeout(500);
      await page.locator('[data-testid="harness-right-panel-card-files.panel"]:visible').waitFor({ timeout: 10000 });
    }
  } else {
    const right = await page.locator('[data-testid="root-shell"]').getAttribute('data-right');
    if (right !== 'open') {
      const toggle = page.locator('[data-testid="root-shell-top-right-toggle"] button, [data-testid="root-shell-right-toggle"] button').first();
      await toggle.click();
      await page.waitForTimeout(400);
    }
  }
  const card = page.locator('[data-testid="harness-right-panel-card-files.panel"]:visible');
  if (await card.count()) await card.first().click();
  else {
    const tab = page.locator('[data-testid="harness-right-panel-tab"]:visible').filter({ hasText: 'Files' });
    if (await tab.count()) await tab.first().click();
  }
  await page.locator('[data-testid="workspace-files"]:visible').waitFor({ timeout: 15000 });
  await page.locator('[data-testid="workspace-files-entry"]:visible').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(900);
}

const rowsOf = (page) => page.locator('[data-testid="workspace-files-entry"]:visible').evaluateAll((els) =>
  els.map((e) => ({ path: e.getAttribute('data-path'), type: e.getAttribute('data-entry-type') }))
);
const searchRows = (page) => page.locator('[data-testid="workspace-files-search-results"] [data-testid="workspace-files-entry"]:visible').evaluateAll((els) =>
  els.map((e) => e.getAttribute('data-path'))
);
const row = (page, p) => page.locator(`[data-testid="workspace-files-entry"][data-path="${p}"]:visible`).first();
async function expand(page, p) { await row(page, p).locator('button').click(); await page.waitForTimeout(700); }
async function openFile(page, p) {
  await row(page, p).locator('button').click();
  await page.locator('[data-testid="workspace-files-file-view"]:visible').waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
}
async function openMenu(page, p) {
  await row(page, p).locator('button').click({ button: 'right' });
  await page.locator('[data-testid="workspace-files-menu"]').waitFor({ state: 'attached', timeout: 5000 });
  await page.waitForTimeout(200);
}
async function clickMenu(page, id) {
  const button = page.locator(`[data-testid="${id}"] button`).first();
  if (await button.count()) await button.click(); else await page.locator(`[data-testid="${id}"]`).first().click();
}
async function searchQuery(page, value) {
  const toggle = page.locator('[data-testid="workspace-files-search-toggle"] button:visible');
  if (await toggle.count() && !(await page.locator('[data-testid="workspace-files-search"] input:visible').count())) await toggle.click();
  const input = page.locator('[data-testid="workspace-files-search"] input:visible');
  await input.fill(value);
  await page.waitForTimeout(800);
  return input;
}
async function clearSearch(page) {
  const input = page.locator('[data-testid="workspace-files-search"] input:visible');
  await input.focus();
  await input.press('Escape');
  await page.waitForTimeout(700);
}
async function filePath(page) {
  return (await page.locator('[data-testid="workspace-files-file-path"]:visible').innerText().catch(() => '')).trim();
}
async function captureStateSet(browser, scheme, rightWidth, width, height) {
  const { ctx, page, consoleErrors, failedUrls } = await newPage(browser, { width, height, dark: scheme === 'dark', rightWidth });
  await openWorkspace(page);
  await openFiles(page);
  await shot(page, `after-tree-${rightWidth}-${scheme}.png`);
  const rootRows = await rowsOf(page);
  await expand(page, 'src');
  await shot(page, `after-tree-expanded-${rightWidth}-${scheme}.png`);
  await openMenu(page, 'README.md');
  await shot(page, `after-menus-file-${rightWidth}-${scheme}.png`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await openMenu(page, 'src');
  await shot(page, `after-menus-folder-${rightWidth}-${scheme}.png`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const input = await searchQuery(page, 'app');
  await shot(page, `after-search-${rightWidth}-${scheme}.png`);
  const before = await searchRows(page);
  await page.locator('[data-testid="workspace-files-search-settings-toggle"] button:visible').click();
  await page.locator('[data-testid="workspace-files-search-settings"]:visible').waitFor({ timeout: 5000 });
  await page.waitForTimeout(250);
  await shot(page, `after-settings-${rightWidth}-${scheme}.png`);
  await page.locator('[data-testid="workspace-files-settings-close"] button:visible').click();
  await page.waitForTimeout(300);
  await clearSearch(page);
  await openFile(page, 'src/app.ts');
  await shot(page, `after-fileview-${rightWidth}-${scheme}.png`);
  const treeVisibleWithFile = await page.locator('[data-testid="workspace-files-tree-pane"]:visible').count();
  await page.locator('[data-testid="workspace-files-file-close"] button:visible').click();
  await page.waitForTimeout(300);
  await expand(page, 'empty');
  await page.locator('[data-testid="workspace-files-level-state"]:visible').filter({ hasText: 'This folder is empty.' }).waitFor({ timeout: 5000 });
  await shot(page, `after-empty-${rightWidth}-${scheme}.png`);
  await searchQuery(page, 'zzzz-no-match');
  await page.locator('[data-testid="workspace-files-search-empty"]:visible').waitFor({ timeout: 5000 });
  await shot(page, `after-search-empty-${rightWidth}-${scheme}.png`);
  await clearSearch(page);
  note(`capture.${rightWidth}.${scheme}`, { rootRows: rootRows.length, searchBefore: before, treeVisibleWithFile, consoleErrors, failedUrls: failedUrls.filter(u => !/404 .*(sessions|terminal|providers|commands|events)/.test(u)) });
  await ctx.close();
}

async function captureError(browser, scheme, rightWidth = 320) {
  const { ctx, page } = await newPage(browser, { width: 1440, height: 900, dark: scheme === 'dark', rightWidth });
  await page.route('**/files/read**', async (route) => {
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: 500, error: 'live walk stub failure' }) });
  });
  await openWorkspace(page);
  await openFiles(page);
  await expand(page, 'src');
  await row(page, 'src/app.ts').locator('button').click();
  await page.locator('[data-testid="workspace-files-file-error"]:visible').waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  await shot(page, `after-error-${rightWidth}-${scheme}.png`);
  await ctx.close();
}

async function captureNarrow(browser, scheme) {
  const { ctx, page, consoleErrors, failedUrls } = await newPage(browser, { width: 390, height: 844, dark: scheme === 'dark', rightWidth: 320 });
  await openWorkspace(page);
  await openFiles(page, { narrow: true });
  note(`narrow.${scheme}.open`, {
    drawer: await page.locator('[data-testid="root-shell"]').getAttribute('data-drawer'),
    right: await page.locator('[data-testid="root-shell"]').getAttribute('data-right'),
  });
  await shot(page, `after-tree-390-${scheme}.png`);
  await expand(page, 'src');
  await openFile(page, 'src/app.ts');
  await shot(page, `after-fileview-390-${scheme}.png`);
  await page.locator('[data-testid="workspace-files-file-close"] button:visible').click();
  await page.waitForTimeout(300);
  await searchQuery(page, 'app');
  await shot(page, `after-search-390-${scheme}.png`);
  await clearSearch(page);
  await openMenu(page, 'src/app.ts');
  await shot(page, `after-menus-file-390-${scheme}.png`);
  await page.keyboard.press('Escape');
  note(`narrow.${scheme}.done`, { consoleErrors, failedUrls: failedUrls.filter(u => !/404 .*(sessions|terminal|providers|commands|events)/.test(u)) });
  await ctx.close();

  // Ctrl+P at narrow opens the drawer on the Files entry with search focused.
  const ctrl = await newPage(browser, { width: 390, height: 844, dark: scheme === 'dark', rightWidth: 320 });
  await openWorkspace(ctrl.page);
  const before = await ctrl.page.locator('[data-testid="root-shell"]').getAttribute('data-drawer');
  await ctrl.page.keyboard.press('Control+P');
  await ctrl.page.locator('[data-testid="workspace-files"]:visible').waitFor({ timeout: 10000 });
  await ctrl.page.waitForTimeout(500);
  const after = await ctrl.page.locator('[data-testid="root-shell"]').getAttribute('data-drawer');
  const activeTab = await ctrl.page.locator('[data-testid="harness-right-panel-tab"][aria-selected="true"]').innerText().catch(() => '');
  const focused = await ctrl.page.evaluate(() => document.activeElement?.tagName + ':' + (document.activeElement?.getAttribute('data-testid') || document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') || ''));
  note(`narrow.ctrlp.${scheme}`, { before, after, activeTab: activeTab.trim(), focused });
  await shot(ctrl.page, `after-ctrlp-390-${scheme}.png`);
  await ctrl.ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  // Reset live-created files from earlier attempts.
  for (const rel of ['src/live-new.ts', 'docs/new-in-docs.md']) {
    try { fs.rmSync(path.join(WS_DIR, rel)); } catch {}
  }

  // ---------- main walk: wide viewport, right region 320, light ----------
  const main = await newPage(browser, { width: 1440, height: 900, dark: false, rightWidth: 320 });
  await openWorkspace(main.page);
  note('initial.right', await main.page.locator('[data-testid="root-shell"]').getAttribute('data-right'));
  await openFiles(main.page);
  const rootRows = await rowsOf(main.page);
  const lastDir = rootRows.map(r => r.type).lastIndexOf('directory');
  const firstFile = rootRows.findIndex(r => r.type !== 'directory');
  check('step1.tree', rootRows.length > 0 && !rootRows.some(r => r.path.startsWith('.')) && (firstFile === -1 || lastDir < firstFile), { rootRows });
  await shot(main.page, 'after-tree-320-light.png');

  await expand(main.page, 'src');
  await main.page.locator('[data-testid="workspace-files-entry"][data-path="src/app.ts"]:visible').waitFor({ timeout: 5000 });
  const createdStart = Date.now();
  fs.writeFileSync(path.join(WS_DIR, 'src/live-new.ts'), 'export const live = 1;\n');
  await main.page.locator('[data-testid="workspace-files-entry"][data-path="src/live-new.ts"]:visible').waitFor({ timeout: 4000 });
  note('step2.watchRefreshMs', Date.now() - createdStart);
  const rowsBeforeCollapsed = await rowsOf(main.page);
  fs.writeFileSync(path.join(WS_DIR, 'docs/new-in-docs.md'), '# created while docs is collapsed\n');
  await main.page.waitForTimeout(1400);
  const rowsAfterCollapsed = await rowsOf(main.page);
  check('step2.collapsedFolderUnchanged', !rowsAfterCollapsed.some(r => String(r.path).includes('new-in-docs')) && rowsAfterCollapsed.length === rowsBeforeCollapsed.length, { before: rowsBeforeCollapsed.length, after: rowsAfterCollapsed.length });

  const searchInput = await searchQuery(main.page, 'app');
  const beforeDisable = await searchRows(main.page);
  check('step3.searchBeforeDisable', beforeDisable.includes('src/app.ts') && !beforeDisable.some(p => String(p).startsWith('node_modules')), { beforeDisable });
  await shot(main.page, 'after-search-320-light.png');
  await main.page.locator('[data-testid="workspace-files-search-settings-toggle"] button:visible').click();
  await main.page.locator('[data-testid="workspace-files-search-settings"]:visible').waitFor({ timeout: 5000 });
  await main.page.waitForTimeout(300);
  await shot(main.page, 'after-settings-320-light.png');
  const ruleRow = main.page.locator('[data-testid="workspace-files-rule-row"]:visible').filter({ hasText: 'node_modules' });
  note('step3.nodeModulesRuleRows', await ruleRow.count());
  await ruleRow.locator('input[type="checkbox"]').click();
  await main.page.waitForTimeout(200);
  await main.page.locator('[data-testid="workspace-files-settings-close"] button:visible').click();
  await main.page.waitForTimeout(900);
  const afterDisable = await searchRows(main.page);
  check('step3.searchAfterDisableNodeModules', afterDisable.some(p => String(p).startsWith('node_modules')), { afterDisable });
  await shot(main.page, 'after-search-node-modules-320-light.png');
  await clearSearch(main.page);
  check('step3.escapeRestoresTree', (await main.page.locator('[data-testid="workspace-files-list"]:visible').count()) > 0 && (await row(main.page, 'src/app.ts').count()) > 0, {});

  await openMenu(main.page, 'src/app.ts');
  await shot(main.page, 'after-menus-file-320-light.png');
  note('step5.fileMenuItems', await main.page.locator('[data-testid="workspace-files-menu"] ngx-decaf-dropdown-item').evaluateAll(els => els.map(e => e.getAttribute('data-testid'))));
  await main.page.keyboard.press('Escape'); await main.page.waitForTimeout(200);
  await openMenu(main.page, 'src');
  await shot(main.page, 'after-menus-folder-320-light.png');
  note('step5.folderMenuItems', await main.page.locator('[data-testid="workspace-files-menu"] ngx-decaf-dropdown-item').evaluateAll(els => els.map(e => e.getAttribute('data-testid'))));
  await main.page.keyboard.press('Escape'); await main.page.waitForTimeout(200);

  await openFile(main.page, 'src/app.ts');
  note('step4.320', { treeVisible: await main.page.locator('[data-testid="workspace-files-tree-pane"]:visible').count() });
  check('step4.fileAt320HidesTree', (await main.page.locator('[data-testid="workspace-files-file-view"]:visible').count()) > 0 && (await main.page.locator('[data-testid="workspace-files-tree-pane"]:visible').count()) === 0, {});
  await shot(main.page, 'after-fileview-320-light.png');
  await main.page.locator('[data-testid="workspace-files-tree-toggle"] button:visible').click();
  await main.page.waitForTimeout(300);
  check('step4.toggleBringsTreeBack', (await main.page.locator('[data-testid="workspace-files-tree-pane"]:visible').count()) > 0, {});
  await shot(main.page, 'after-fileview-tree-toggle-320-light.png');
  // Selecting the file again hides the overlay tree in fill mode.
  await row(main.page, 'src/app.ts').locator('button').click();
  await main.page.waitForTimeout(400);
  await main.page.locator('[data-testid="workspace-files-file-close"] button:visible').click();
  await main.page.waitForTimeout(300);

  // File menu actions (wide main light)
  let revealResponse = null;
  const revealWait = main.page.waitForResponse(r => /\/files\/open$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null);
  await openMenu(main.page, 'src/app.ts');
  await clickMenu(main.page, 'workspace-files-menu-reveal');
  revealResponse = await revealWait;
  await main.page.waitForTimeout(500);
  note('step5.reveal', { status: revealResponse?.status() ?? null, alert: await main.page.locator('[data-testid="workspace-files-alert"]:visible').innerText().catch(() => '') });

  const openInWait = main.page.waitForResponse(r => /\/open-with\/launch-path$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null);
  await openMenu(main.page, 'src/app.ts');
  await clickMenu(main.page, 'workspace-files-menu-open-in');
  const openInResponse = await openInWait;
  await main.page.waitForTimeout(700);
  note('step5.openIn', { status: openInResponse?.status() ?? null, alert: await main.page.locator('[data-testid="workspace-files-alert"]:visible').innerText().catch(() => '') });

  await openMenu(main.page, 'src/app.ts');
  await clickMenu(main.page, 'workspace-files-menu-copy-path');
  await main.page.waitForTimeout(500);
  const clipboard = await main.page.evaluate(() => navigator.clipboard.readText().catch(() => null));
  note('step5.copyPath', { status: (await main.page.locator('[data-testid="workspace-files-status"]:visible').innerText().catch(() => '')).trim(), clipboard });

  const composer = main.page.locator('[data-testid="workspace-composer"] textarea').first();
  await composer.fill('hello world');
  await composer.evaluate((el) => { el.focus(); el.setSelectionRange(6, 6); });
  await openMenu(main.page, 'src/app.ts');
  await clickMenu(main.page, 'workspace-files-menu-chat');
  await main.page.waitForTimeout(600);
  const draftAfterChat = await composer.inputValue();
  check('step5.addToChat', draftAfterChat === 'hello @src/app.ts world', { draftAfterChat });

  await openMenu(main.page, 'src/app.ts');
  const downloadPromise = main.page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await clickMenu(main.page, 'workspace-files-menu-download');
  const download = await downloadPromise;
  note('step5.download', { filename: download?.suggestedFilename() ?? null });
  if (download) await download.delete().catch(() => undefined);

  // Step 6: terminal tab switch preserves tree/search/file.
  await searchQuery(main.page, 'live');
  const liveRows = await searchRows(main.page);
  note('step6.searchLiveRows', liveRows);
  if (liveRows.includes('src/live-new.ts')) {
    await row(main.page, 'src/live-new.ts').locator('button').click();
    await main.page.locator('[data-testid="workspace-files-file-view"]:visible').waitFor({ timeout: 8000 });
    await main.page.waitForTimeout(500);
  }
  const beforeSwitch = {
    search: await main.page.locator('[data-testid="workspace-files-search"] input:visible').inputValue().catch(() => ''),
    file: await filePath(main.page),
  };
  await main.page.locator('[data-testid="harness-right-panel-add"] button:visible').click();
  await main.page.locator('[data-testid="harness-right-panel-card-terminal.panel"]:visible').waitFor({ timeout: 8000 });
  await main.page.locator('[data-testid="harness-right-panel-card-terminal.panel"]:visible').click();
  await main.page.waitForTimeout(700);
  const tabsAfterTerminal = await main.page.locator('[data-testid="harness-right-panel-tab"]:visible').allInnerTexts();
  await main.page.locator('[data-testid="harness-right-panel-tab"]:visible').filter({ hasText: 'Files' }).first().click();
  await main.page.waitForTimeout(700);
  const afterSwitch = {
    search: await main.page.locator('[data-testid="workspace-files-search"] input:visible').inputValue().catch(() => ''),
    file: await filePath(main.page),
  };
  // In fill mode (320 px) the open file hides the tree; closing it exposes the preserved search results.
  const switchFileClose = main.page.locator('[data-testid="workspace-files-file-close"] button:visible');
  if (await switchFileClose.count()) { await switchFileClose.click(); await main.page.waitForTimeout(500); }
  const resultsAfterClose = await searchRows(main.page);
  check('step6.tabSwitchPreserves', beforeSwitch.search === afterSwitch.search && beforeSwitch.file === afterSwitch.file && resultsAfterClose.includes('src/live-new.ts'), { tabsAfterTerminal: tabsAfterTerminal.map(t => t.trim()), beforeSwitch, afterSwitch, resultsAfterClose });

  // Step 7: close right region, press Ctrl+P.
  const rightToggle = main.page.locator('[data-testid="root-shell-top-right-toggle"] button, [data-testid="root-shell-right-toggle"] button').first();
  if ((await main.page.locator('[data-testid="root-shell"]').getAttribute('data-right')) === 'open') {
    await rightToggle.click();
    await main.page.waitForFunction(() => document.querySelector('[data-testid="root-shell"]')?.getAttribute('data-right') === 'closed', null, { timeout: 5000 });
  }
  await main.page.evaluate(() => {
    window.__modP = null;
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'p') {
        window.__modP = { defaultPrevented: event.defaultPrevented };
      }
    });
  });
  await main.page.keyboard.press('Control+P');
  await main.page.waitForFunction(() => document.querySelector('[data-testid="root-shell"]')?.getAttribute('data-right') === 'open', null, { timeout: 5000 });
  await main.page.waitForTimeout(600);
  const ctrlp = await main.page.evaluate(() => {
    const input = document.querySelector('[data-testid="workspace-files-search"] input');
    return {
      modP: window.__modP,
      activeTag: document.activeElement?.tagName,
      focusedSearch: !!input && document.activeElement === input,
      filesTabCount: Array.from(document.querySelectorAll('[data-testid="harness-right-panel-tab"]')).filter(e => (e.textContent || '').trim() === 'Files').length,
      activeTab: Array.from(document.querySelectorAll('[data-testid="harness-right-panel-tab"]')).find(e => e.getAttribute('aria-selected') === 'true')?.textContent?.trim() || '',
    };
  });
  check('step7.ctrlP', ctrlp.modP?.defaultPrevented === true && ctrlp.focusedSearch && ctrlp.activeTab === 'Files' && ctrlp.filesTabCount === 1 && (await main.page.locator('[data-testid="root-shell"]').getAttribute('data-right')) === 'open', ctrlp);
  await shot(main.page, 'after-ctrlp-320-light.png');

  // Reset search/file for empty, error, and final tree screenshots.
  await clearSearch(main.page);
  const closeFile = main.page.locator('[data-testid="workspace-files-file-close"] button:visible');
  if (await closeFile.count()) { await closeFile.click(); await main.page.waitForTimeout(250); }
  const rootTree = await rowsOf(main.page);
  if (!rootTree.some(r => r.path === 'empty')) {
    // search/escape keeps expansion; root empty folder row should exist at root
    await main.page.waitForTimeout(300);
  }
  await expand(main.page, 'empty');
  await main.page.locator('[data-testid="workspace-files-level-state"]:visible').filter({ hasText: 'This folder is empty.' }).waitFor({ timeout: 5000 });
  await shot(main.page, 'after-empty-320-light.png');
  await searchQuery(main.page, 'zzzz-no-match');
  await main.page.locator('[data-testid="workspace-files-search-empty"]:visible').waitFor({ timeout: 5000 });
  await shot(main.page, 'after-search-empty-320-light.png');
  await clearSearch(main.page);
  note('main.console', { consoleErrors: main.consoleErrors, failedUrls: main.failedUrls.filter(u => !/404 .*(sessions|terminal|providers|commands|events)/.test(u)) });
  await main.ctx.close();

  // ---------- error states ----------
  await captureError(browser, 'light', 320);
  await captureError(browser, 'dark', 320);

  // ---------- 640 right region (wide) light + dark ----------
  await captureStateSet(browser, 'light', 640, 1440, 900);
  await captureStateSet(browser, 'dark', 640, 1440, 900);

  // ---------- 320 dark states ----------
  await captureStateSet(browser, 'dark', 320, 1440, 900);

  // ---------- 390 drawer light + dark ----------
  await captureNarrow(browser, 'light');
  await captureNarrow(browser, 'dark');

  fs.writeFileSync(path.join(EVID, 'live-enabled-results.json'), JSON.stringify(results, null, 2));
  console.log('FAILURES', JSON.stringify(failures));
  await browser.close();
  process.exitCode = failures.length ? 1 : 0;
})().catch(async (err) => {
  console.error('LIVE WALK ERROR', err);
  fs.writeFileSync(path.join(EVID, 'live-enabled-results.json'), JSON.stringify({ ...results, error: String(err) }, null, 2));
  process.exit(1);
});
