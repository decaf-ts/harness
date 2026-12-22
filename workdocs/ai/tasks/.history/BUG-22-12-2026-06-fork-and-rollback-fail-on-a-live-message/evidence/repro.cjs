// Live reproduction: fork and roll back on messages received live, with no page reload in between.
// Usage: node repro.cjs <before|after> <api> <web>   (API with the mock provider and @decaf-ts/harness-rewind)
const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const [phase, API, WEB] = process.argv.slice(2);
const get = async (p) => (await fetch(API + p)).json();
(async () => {
  let ws = (await get('/workspaces'))[0];
  if (!ws) ws = (await (await fetch(API + '/workspaces', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: process.cwd() }) })).json()).workspace;
  const b = await chromium.launch();
  const open = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((a) => { globalThis.HARNESS_API_BASE_URL = a; }, API);
    const page = await ctx.newPage();
    page.on('response', async (r) => {
      if (r.request().method() !== 'POST' || !/\/(fork|rewind)$/.test(r.url())) return;
      console.log(`  ${r.url().split('/').pop()} ${r.status()} request ${r.request().postData()} response ${(await r.text()).slice(0, 260)}`);
    });
    await page.goto(`${WEB}/workspace/${ws.workspaceId}`);
    await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
    await page.waitForTimeout(2500);
    const send = async (text) => {
      const box = page.locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]').first();
      await box.click(); await box.fill(text); await page.keyboard.press('Enter');
      await page.getByText('Mock response: ' + text).waitFor({ timeout: 20000 }); await page.waitForTimeout(800);
    };
    const act = async (name, n) => { await page.locator('[data-testid="workspace-chat"]').getByRole('button', { name }).nth(n).click(); await page.waitForTimeout(3000); };
    const state = () => page.evaluate(() => ({
      session: new URLSearchParams(location.search).get('sessionId'),
      tabs: document.querySelectorAll('[data-testid="workspace-topbar"] [role=tab]').length,
      texts: [...document.querySelectorAll('[data-testid="workspace-chat"] [data-role] p')].map((p) => p.innerText.trim()).filter(Boolean),
      alert: document.querySelector('[data-testid="workspace-chat-error"]')?.innerText ?? null,
    }));
    return { page, ctx, send, act, state };
  };
  const report = async (label, before, after) => {
    const child = (await get('/sessions')).find((s) => s.sessionId === after.session);
    console.log(`${label}: ${before.session === after.session ? 'BROKEN, still on the source' : `OK, on a child with origin "${child?.origin}" of the source: ${child?.parentSessionId === before.session}`}`);
    console.log(`  ${JSON.stringify(after)}`);
  };
  for (const [label, name, n] of [['fork the last live reply', /^Fork$/, 2], ['fork an earlier live reply', /^Fork$/, 0], ['roll back to the first live reply', /^Roll back to here$/, 0], ['roll back to the second live reply', /^Roll back to here$/, 1]]) {
    const p = await open();
    await p.send('one'); await p.send('two'); await p.send('three');
    const before = await p.state();
    await p.act(name, n);
    const after = await p.state();
    await report(label, before, after);
    if (label.startsWith('fork the last') || label.startsWith('roll back to the first')) await p.page.screenshot({ path: `${__dirname}/${phase}-${label.split(' ')[0]}.png` });
    if (before.session !== after.session) {
      await p.send('four'); // the child goes on live
      const live = await p.state(); await p.page.reload(); await p.page.locator('[data-testid="workspace-chat"] [data-role]').first().waitFor(); await p.page.waitForTimeout(2500);
      const reloaded = await p.state();
      console.log(`  same transcript after a reload: ${JSON.stringify(live.texts) === JSON.stringify(reloaded.texts)}`);
      await p.act(/^Fork$/, 0); console.log(`  fork after the reload works: ${(await p.state()).session !== reloaded.session}`);
    }
    await p.ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
