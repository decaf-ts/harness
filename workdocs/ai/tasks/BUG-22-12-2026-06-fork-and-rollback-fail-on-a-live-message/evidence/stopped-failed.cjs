// Live check: a stopped and a failed turn between two completed ones, then roll back and fork with no reload.
// Usage: node stopped-failed.cjs <api> <web>   (API with an OpenAI-compatible stub: "slow" streams, "fail" answers 400)
const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const [API, WEB] = process.argv.slice(2);
const get = async (p) => (await fetch(API + p)).json();
(async () => {
  let ws = (await get('/workspaces'))[0];
  if (!ws) ws = (await (await fetch(API + '/workspaces', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: process.cwd() }) })).json()).workspace;
  const b = await chromium.launch();
  for (const [name, n, expected] of [[/^Roll back to here$/, 0, 'the prefix before "slow two"'], [/^Fork$/, 1, 'the stopped turn, up to "slow two"'], [/^Fork$/, 2, 'everything up to "four"']]) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((a) => { globalThis.HARNESS_API_BASE_URL = a; }, API);
    const page = await ctx.newPage();
    page.on('response', async (r) => { if (r.request().method() === 'POST' && /\/(fork|rewind|cancel)$/.test(r.url())) console.log(`  ${r.url().split('/').pop()} ${r.status()} request ${r.request().postData()} response ${(await r.text()).slice(0, 220)}`); });
    await page.goto(`${WEB}/workspace/${ws.workspaceId}`); await page.locator('[data-testid="workspace-composer"]').waitFor(); await page.waitForTimeout(2500);
    const type = async (text) => { const box = page.locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]').first(); await box.click(); await box.fill(text); await page.keyboard.press('Enter'); };
    await type('one'); await page.getByText('Reply: one').waitFor(); await page.waitForTimeout(1000);
    await type('slow two'); await page.getByText(/word word/).waitFor(); await page.getByRole('button', { name: /stop/i }).first().click(); await page.waitForTimeout(2500);
    await type('fail three'); await page.waitForTimeout(3500);
    await type('four'); await page.getByText('Reply: four').waitFor(); await page.waitForTimeout(1200);
    const texts = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="workspace-chat"] [data-role] p, [data-testid="workspace-error-turn"] pre')].map((p) => p.innerText.trim()).filter(Boolean));
    const session = () => new URL(page.url()).searchParams.get('sessionId');
    const source = session(); console.log(`live transcript: ${JSON.stringify(await texts())}`);
    await page.locator('[data-testid="workspace-chat"]').getByRole('button', { name }).nth(n).click(); await page.waitForTimeout(3500);
    console.log(`${name}: ${session() !== source ? 'OK' : 'BROKEN'}, expected ${expected}: ${JSON.stringify(await texts())}`);
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
