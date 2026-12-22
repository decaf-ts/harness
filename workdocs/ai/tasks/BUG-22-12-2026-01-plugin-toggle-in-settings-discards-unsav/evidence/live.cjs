const { chromium } = require(process.argv[2] + '/node_modules/playwright');
const API = 'http://127.0.0.1:37916', WEB = 'http://127.0.0.1:4391';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.addInitScript(() => { window.HARNESS_API_BASE_URL = 'http://127.0.0.1:37916'; });
  const calls = [];
  p.on('request', (r) => { if (r.method() === 'POST' || r.method() === 'PUT') calls.push(r.method() + ' ' + new URL(r.url()).pathname); });
  await p.goto(WEB + '/settings/files');
  const input = p.locator('[data-name="ignoreFiles"] input:visible');
  await input.waitFor(); await p.waitForTimeout(1000);
  const state = (step) => p.evaluate((step) => { const i = document.querySelector('[data-name="ignoreFiles"] input'), e = document.querySelector('input[name="enabled"]'); return { step, same: i === window.__node, text: i.value, checked: e.checked, knobOn: e.nextElementSibling.firstElementChild.className.includes('translate-x-full') }; }, step);
  await input.fill('unsaved text');
  await p.evaluate(() => { window.__node = document.querySelector('[data-name="ignoreFiles"] input'); });
  const click = async (step, shot) => { await p.locator('input[name="enabled"]').evaluate((e) => e.click()); await p.waitForTimeout(400); if (shot) await p.screenshot({ path: shot }); await p.waitForTimeout(1600); console.log(JSON.stringify(await state(step))); };
  console.log(JSON.stringify(await state('open')));
  await click('off', process.argv[3]); await click('on');
  await p.route((u) => /enable|disable/.test(u.pathname), (r) => r.abort());
  await click('off, request refused');
  console.log(calls.join(', '));
  // Section left while its load is pending: the late answer must not show the old section.
  await p.unroute((u) => true).catch(() => {});
  let held = 0;
  await p.route(API + '/settings', async (r) => { if (held++ < 2) await new Promise((z) => setTimeout(z, 3000)); await r.continue(); });
  const nav = (s) => p.locator(`a[href$="/settings/${s}"]:visible`).first().click();
  await nav('branding'); await p.waitForTimeout(500); await nav('workflow'); await p.waitForTimeout(5000);
  console.log('late load of a left section: budget', await p.locator('[data-name="budget"] input:visible').count(), 'heroHeadline', await p.locator('[data-name="heroHeadline"] input:visible').count());
  await b.close();
})();
