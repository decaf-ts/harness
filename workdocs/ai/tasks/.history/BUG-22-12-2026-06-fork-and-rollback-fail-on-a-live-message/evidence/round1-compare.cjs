// Live roll back and fork, compared with the same click after a reload. API 3961, web 4961, stub 3962 (review-head-stub.cjs).
const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const API = 'http://127.0.0.1:3961', WEB = 'http://127.0.0.1:4961';
const get = async (p) => (await fetch(API + p)).json();
(async () => {
  const ws = (await get('/workspaces'))[0];
  const b = await chromium.launch();
  const open = async (session) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((a) => { globalThis.HARNESS_API_BASE_URL = a; }, API);
    const page = await ctx.newPage();
    page.on('response', async (r) => {
      if (r.request().method() !== 'POST' || !/\/(fork|rewind)$/.test(r.url())) return;
      const src = r.url().split('/').at(-2), body = JSON.parse(r.request().postData());
      const id = body.messageId || body.retractedUserMessageId;
      const ev = (await get(`/sessions/${src}/events`)); const list = Array.isArray(ev) ? ev : ev.events;
      const m = list.find((e) => e.id === id || e.payload?.id === id);
      console.log(`  ${r.url().split('/').at(-1)} ${r.status()} id=${id} -> ${m ? `seq ${m.seq} ${m.type} ${JSON.stringify(m.payload?.content ?? m.payload?.message?.content).slice(0, 60)}` : 'NOT IN LOG'}`);
    });
    await page.goto(`${WEB}/workspace/${ws.workspaceId}${session ? '?sessionId=' + session : ''}`);
    await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 }); await page.waitForTimeout(2000);
    const type = async (t) => { const x = page.locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]').first(); await x.click(); await x.fill(t); await page.keyboard.press('Enter'); };
    const send = async (t, wait = 2000) => { await type(t); await page.waitForTimeout(wait); };
    const stop = async () => { await page.getByRole('button', { name: /stop/i }).first().click(); await page.waitForTimeout(2500); };
    const act = async (name, n) => { const l = page.locator('[data-testid="workspace-chat"]').getByRole('button', { name }); await (n < 0 ? l.last() : l.nth(n)).click(); await page.waitForTimeout(3000); };
    const fork = (n) => act(/^Fork$/, n), back = (n) => act(/^Roll back to here$/, n);
    const texts = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('[data-testid="workspace-chat"] [data-role] p, [data-testid="workspace-error-turn"] pre')].map((p) => p.innerText.trim()).filter((t) => t && !/Context window|tokens/.test(t))));
    const alert = () => page.evaluate(() => document.querySelector('[data-testid="workspace-chat-error"]')?.innerText ?? null);
    const show = async (l) => console.log(`${l}: session=${new URL(page.url()).searchParams.get('sessionId')?.slice(-8)} ${await texts()}${(await alert()) ? ' ALERT ' + await alert() : ''}`);
    return { page, ctx, send, type, stop, fork, back, show, texts, sid: () => new URL(page.url()).searchParams.get('sessionId') };
  };
  const reload = async (p) => { await p.page.reload(); await p.page.waitForTimeout(5000); };
  const failRetry = async (p) => { await p.send('f1'); await p.send('fail f', 4000); await p.page.getByRole('button', { name: /retry/i }).first().click(); await p.page.waitForTimeout(4000); await p.send('f3'); };
  const twoTabs = async (p) => { await p.send('a1'); const other = await open(p.sid()); await other.send('b2'); await other.ctx.close(); await p.send('a4'); };
  const stopped = async (p) => { await p.send('s1'); await p.send('slow s', 1500); await p.stop(); const other = await open(p.sid()); await other.send('o2'); await other.ctx.close(); await p.send('s4'); };
  const run = async (label, setup, act, reloaded) => {
    const p = await open(); await setup(p); if (reloaded) await reload(p);
    await act(p); const texts = await p.texts(); console.log(`  ${reloaded ? 'reloaded' : 'live    '} ${label}: ${texts}`); await p.ctx.close(); return texts;
  };
  for (const [label, setup, act] of [
    ['failed turn + Retry, roll back on the f1 reply', failRetry, (p) => p.back(0)],
    ['turn from another tab, roll back on the a1 reply', twoTabs, (p) => p.back(0)],
    ['failed turn + Retry, fork the f1 reply', failRetry, (p) => p.fork(0)],
    ['failed turn + Retry, fork the last reply', failRetry, (p) => p.fork(-1)],
    ['turn from another tab, fork the a1 reply', twoTabs, (p) => p.fork(0)],
    ['turn from another tab, fork the last reply', twoTabs, (p) => p.fork(-1)],
  ]) {
    const live = await run(label, setup, act, false); const after = await run(label, setup, act, true);
    console.log(`${live === after ? 'SAME' : 'DIFFERENT'}: ${label}`);
  }
  await run('stopped reply + turn from another tab, roll back on it (expected s1, slow s)', stopped, (p) => p.back(1), false);
  await run('stopped reply + turn from another tab, fork it (expected s1, slow s)', stopped, (p) => p.fork(1), false);
  await b.close();
})();
