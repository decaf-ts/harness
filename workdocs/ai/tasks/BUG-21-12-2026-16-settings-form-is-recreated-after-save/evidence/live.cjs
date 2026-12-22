const { chromium } = require(process.argv[2] + '/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => { window.HARNESS_API_BASE_URL = 'http://127.0.0.1:37916'; });
  for (const [section, name, value] of [['workspace', 'workFolder', 'docs/ai'], ['workspace','turnRailThreshold','9'], ['branding', 'heroHeadline', '  Live headline  '], ['workflow', 'budget', '250k'], ['files', 'ignoreFiles', 'tmp']]) {
    const reads = [];
    const onReq = (r) => { if (r.url().includes(':37916') && r.method() !== 'OPTIONS') reads.push(r.method() + ' ' + new URL(r.url()).pathname); };
    await p.goto('http://127.0.0.1:4391/settings/' + section);
    const input = p.locator(`[data-name="${name}"] input`);
    try { await input.waitFor({ timeout: 30000 }); } catch { console.log(section, 'NO FIELD', await p.locator('[data-testid=main]').innerText().catch(() => '')); continue; }
    await p.waitForTimeout(1000);
    await input.fill(value);
    await p.evaluate((n) => {
      window.__node = document.querySelector(`[data-name="${n}"] input`);
      window.__spinner = 0;
      new MutationObserver(() => { if (document.querySelector('[data-testid=main-loading]')) window.__spinner++; }).observe(document.body, { childList: true, subtree: true });
    }, name);
    p.on('request', onReq);
    await p.locator('[data-testid=main] button[type=submit]').click();
    await p.waitForTimeout(500);
    if (process.argv[3] && name === 'workFolder') await p.screenshot({ path: process.argv[3] + '/after-workspace-saved.png' });
    await p.waitForTimeout(2000);
    p.off('request', onReq);
    const r = await p.evaluate((n) => { const now = document.querySelector(`[data-name="${n}"] input`); return { sameElement: now === window.__node, connected: window.__node.isConnected, spinnerSeen: window.__spinner > 0, shown: now && now.value, error: document.querySelector('[data-testid=main-save-error]')?.textContent }; }, name);
    console.log(section, name, JSON.stringify(value), JSON.stringify(r), reads.join(', '));
  }
  console.log('page errors:', JSON.stringify(errors));
  await b.close();
})();
