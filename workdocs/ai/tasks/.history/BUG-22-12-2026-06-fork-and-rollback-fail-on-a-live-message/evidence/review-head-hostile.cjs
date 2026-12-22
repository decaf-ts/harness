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
  const scen = {
    async retryCompare() { for (const reload of [true]) { const p = await open(); await p.send('f1'); await p.send('fail f', 4000); await p.page.getByRole('button', { name: /retry/i }).first().click(); await p.page.waitForTimeout(4000); await p.send('f3'); if (reload) { await p.page.reload(); await p.page.waitForTimeout(5000); } await p.show((reload ? 'RELOADED' : 'LIVE') + ' before'); await p.back(0); await p.show((reload ? 'RELOADED' : 'LIVE') + ' after roll back on the f1 reply'); await p.ctx.close(); } },
    async staleTabCompare() { for (const reload of [false, true]) { const a = await open(); await a.send('a1'); const s = a.sid(); const bb = await open(s); await bb.send('b2'); await a.send('a4'); if (reload) { await a.page.reload(); await a.page.waitForTimeout(5000); } await a.show((reload ? 'RELOADED' : 'LIVE') + ' tab A before'); await a.back(0); await a.show((reload ? 'RELOADED' : 'LIVE') + ' tab A after roll back on the a1 reply'); await a.ctx.close(); await bb.ctx.close(); } },
    async busyBack() { const a = await open(); await a.send('w1'); const s = a.sid(); const bb = await open(s); await a.type('slow other'); await a.page.waitForTimeout(1500); await bb.type('mine'); await a.page.waitForTimeout(30000); await bb.show('tab B'); await bb.back(0); await bb.show('tab B rollback w1'); await a.ctx.close(); await bb.ctx.close(); },
    async queued() { const a = await open(); await a.send('q1'); await a.type('slow q'); await a.page.waitForTimeout(1500); await a.type('q3'); await a.page.waitForTimeout(16000); await a.show('after queue flush'); await a.back(1); await a.show('rollback slow q reply (retract queued q3)'); await a.fork(1); await a.show('fork on child'); await a.ctx.close(); },
    async twoRollbacks() { const p = await open(); for (const t of ['r1', 'r2', 'r3', 'r4']) await p.send(t); await p.back(2); await p.show('after first rollback'); await p.send('r5'); await p.send('r6'); await p.back(3); await p.show('second rollback (drop r6)'); await p.back(1); await p.show('third, immediately'); await p.back(0); await p.show('fourth, immediately'); await p.ctx.close(); },
    async sameText() { let p = await open(); for (let i = 0; i < 3; i++) await p.send('same'); await p.back(0); await p.show('same: rollback to first reply'); await p.ctx.close(); p = await open(); for (let i = 0; i < 3; i++) await p.send('same'); await p.fork(1); await p.show('same: fork second reply'); await p.ctx.close(); },
    async toolTurn() { let p = await open(); await p.send('t1'); await p.send('tool two', 4000); await p.send('t3'); await p.fork(1); await p.show('tool turn fork'); await p.send('t4'); await p.back(1); await p.show('rollback after tool turn'); await p.ctx.close(); },
    async toolStop() { const p = await open(); await p.send('s1'); await p.send('slow tool x', 2500); await p.stop(); await p.send('s3'); await p.fork(1); await p.show('fork stopped multi-step'); await p.ctx.close(); },
    async stopResend() { const p = await open(); await p.send('k1'); await p.send('slow k', 1500); await p.stop(); await p.send('slow k', 13000); await p.send('k3'); await p.back(1); await p.show('stop+resend same text: rollback to stopped reply'); await p.ctx.close(); },
    async stopImmediate() { const p = await open(); await p.send('i1'); await p.type('slow i'); await p.page.waitForTimeout(150); await p.stop(); await p.show('immediate stop'); await p.fork(-1); await p.show('fork last after immediate stop'); await p.ctx.close(); },
    async retry() { const p = await open(); await p.send('f1'); await p.send('fail f', 4000); const r = p.page.getByRole('button', { name: /retry/i }); if (await r.count()) { await r.first().click(); await p.page.waitForTimeout(4000); await p.send('f3'); await p.back(0); await p.show('after retry rollback to f1'); } else console.log('no retry button'); await p.ctx.close(); },
    async twoTabs() { const a = await open(); await a.send('a1'); await a.send('a2'); const s = a.sid(); const bb = await open(s); await bb.show('tab B opened'); await bb.send('b3'); await a.show('tab A (stale)'); await a.fork(-1); await a.show('tab A fork last'); await bb.fork(-1); await bb.show('tab B fork last live'); await a.ctx.close(); await bb.ctx.close(); },
    async twoTabsBack() { const a = await open(); await a.send('a1'); const s = a.sid(); const bb = await open(s); await bb.send('b2'); await bb.send('b3'); await a.send('a4'); await bb.back(1); await bb.show('tab B rollback to b2 reply'); await a.back(0); await a.show('tab A (source archived) rollback a1'); await a.ctx.close(); await bb.ctx.close(); },
    async twoTabsBusy() { const a = await open(); await a.send('w1'); const s = a.sid(); const bb = await open(s); await a.type('slow same'); await a.page.waitForTimeout(1500); await bb.type('slow same'); await a.page.waitForTimeout(28000); await a.show('tab A'); await bb.show('tab B'); await bb.fork(-1); await bb.show('tab B fork last'); await bb.ctx.close(); await a.fork(-1); await a.show('tab A fork'); await a.ctx.close(); },
  };
  for (const k of (process.argv[2] ? process.argv[2].split(',') : Object.keys(scen))) { console.log('## ' + k); try { await scen[k](); } catch (e) { console.log('  ERR ' + e.message.slice(0, 300)); } }
  await b.close();
})();
