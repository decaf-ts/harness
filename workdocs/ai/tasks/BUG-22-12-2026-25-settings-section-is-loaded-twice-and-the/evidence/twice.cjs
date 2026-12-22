// Who loads a settings section, per navigation; then the late second read of BUG-22-12-2026-25.
const { chromium } = require(process.argv[2] + '/node_modules/playwright');
const API = 'http://127.0.0.1:37916', WEB = 'http://127.0.0.1:4391';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.addInitScript(() => { window.HARNESS_API_BASE_URL = 'http://127.0.0.1:37916'; });
  let gets = 0;
  p.on('request', (r) => { if (r.url() === API + '/settings' && r.method() === 'GET') gets++; });
  const h = p.locator('[data-name="heroHeadline"] input:visible');
  const nav = (s) => p.locator(`a[href$="/settings/${s}"]:visible`).first().click();
  const probe = () => p.evaluate(() => {
    const menus = [...document.querySelectorAll('app-settings-menu')];
    window.__ids ??= new Map(); window.__calls ??= [];
    for (const e of menus) { const c = ng.getComponent(e); if (!window.__ids.has(c)) window.__ids.set(c, window.__ids.size + 1);
      const proto = Object.getPrototypeOf(c);
      if (!proto.__probed) { proto.__probed = true; const o = proto.loadMain; proto.loadMain = function (k) { if (!window.__ids.has(this)) window.__ids.set(this, window.__ids.size + 1); const s = new Error().stack; window.__calls.push(k + ' by menu ' + window.__ids.get(this) + (/new _?SettingsMenuComponent|SettingsMenuComponent_Factory/.test(s) ? ' (constructor)' : ' (NavigationEnd)')); return o.call(this, k); }; } }
    const calls = window.__calls; window.__calls = [];
    return { menus: menus.map((e) => window.__ids.get(ng.getComponent(e))), calls };
  });
  const step = async (name) => { await p.waitForTimeout(1500); console.log(name, 'GET /settings:', gets, JSON.stringify(await probe())); gets = 0; };
  await p.goto(WEB + '/settings/branding'); await h.waitFor(); await step('open branding');
  await nav('workflow'); await step('go to workflow');
  await nav('branding'); await step('return to branding');
  await nav('workflow'); await step('go to workflow'); await nav('branding'); await step('return to branding');
  await p.locator('a[href$="/home"]:visible').first().click(); await step('go home');
  await p.goBack(); await step('back to branding');

  await p.goto(WEB + '/settings/branding'); await h.waitFor(); await p.waitForTimeout(800);
  const typed = 'NEW' + Date.now(); let n = 0, returned = false, put = false;
  await p.route(API + '/settings', async (r) => {
    if (r.request().method() === 'PUT') { if (!put) { put = true; await new Promise((z) => setTimeout(z, 3000)); } return r.continue(); }
    if (returned && ++n === 2) { const res = await r.fetch(); await new Promise((z) => setTimeout(z, 4500)); return r.fulfill({ response: res }).catch(() => {}); }
    return r.continue();
  });
  await h.fill(typed); await p.locator('[data-testid=main] button[type=submit]:visible').click(); await p.waitForTimeout(300);
  await nav('workflow'); await p.locator('[data-name="budget"] input:visible').waitFor(); await p.waitForTimeout(300);
  returned = true; await nav('branding'); await h.waitFor(); await p.waitForTimeout(8000);
  const server = (await (await fetch(API + '/settings')).json()).values.branding.heroHeadline, shown = await h.inputValue();
  console.log('late second read:', JSON.stringify({ ok: shown === typed && server === typed, shown, server, typed }));
  await b.close();
})();
