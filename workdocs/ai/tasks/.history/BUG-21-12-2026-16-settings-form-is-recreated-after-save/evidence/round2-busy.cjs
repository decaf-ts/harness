// The Update button while a save is pending, Enter, and a save that never answers.
const { chromium } = require(process.argv[2] + '/node_modules/playwright');
const API = 'http://127.0.0.1:37916', WEB = 'http://127.0.0.1:4391';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.addInitScript(() => { window.HARNESS_API_BASE_URL = 'http://127.0.0.1:37916'; });
  let puts = 0;
  await p.route(API + '/settings', async (r) => { if (r.request().method() !== 'PUT') return r.fallback(); if (++puts > 1) return r.fallback(); /* the first save never answers */ });
  await p.goto(WEB + '/settings/branding');
  const h = p.locator('[data-name="heroHeadline"] input:visible'); await h.waitFor(); await p.waitForTimeout(1000);
  const state = async (step) => console.log(step, JSON.stringify(await p.evaluate(() => { const e = document.querySelector('[data-testid=main] button[type=submit]'); return { disabled: e.disabled, text: e.innerText.trim(), loader: !!e.querySelector('svg use[href*=loader], ngx-decaf-icon'), busy: document.querySelector('app-main').getAttribute('aria-busy'), error: document.querySelector('[data-testid=main-save-error]')?.textContent }; })), 'text=' + await h.inputValue(), 'puts=' + puts);
  await state('open'); if (process.argv[3]) await p.screenshot({ path: process.argv[3] + '/round2-idle.png' });
  await h.fill('Pending'); await h.press('Enter'); await p.waitForTimeout(300); await state('pending'); await p.locator('[data-testid=main] button[type=submit]').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  if (process.argv[3]) await p.screenshot({ path: process.argv[3] + '/round2-saving.png' });
  await h.fill('Typed while saving'); await h.press('Enter'); await p.waitForTimeout(300); await state('second Enter');
  await p.waitForTimeout(30500); await state('after the limit');
  await h.press('Enter'); await p.waitForTimeout(1500); await state('saved again');
  console.log('server', (await (await fetch(API + '/settings')).json()).values.branding.heroHeadline);
  await b.close();
})();
