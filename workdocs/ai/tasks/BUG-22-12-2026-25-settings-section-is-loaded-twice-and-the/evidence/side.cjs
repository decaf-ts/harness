const { chromium } = require(process.argv[2] + '/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.addInitScript(() => { window.HARNESS_API_BASE_URL = 'http://127.0.0.1:37916'; });
  let gets = 0; p.on('request', (r) => { if (r.url().endsWith(':37916/settings') && r.method() === 'GET') gets++; });
  const links = async (s) => { await p.waitForTimeout(1500); console.log(s, 'visible settings links:', await p.locator('a[href*="/settings/"]:visible').count(), 'GET /settings:', gets); gets = 0; };
  const nav = (s) => p.locator(`a[href$="/settings/${s}"]:visible`).first().click({ timeout: 4000 });
  await p.goto('http://127.0.0.1:4391/settings/branding'); await links('open branding');
  await nav('workflow'); await links('workflow'); await nav('branding'); await links('return to branding');
  await p.screenshot({ path: process.argv[3] }); await b.close(); })();
