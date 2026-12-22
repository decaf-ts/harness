// Fork, fork of the fork, then several roll backs of each one; the nesting must survive, also after a reload.
// Usage: node round1-chain.cjs <api> <web>   (one registered workspace, mock provider, @decaf-ts/harness-rewind)
const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const [API, WEB] = process.argv.slice(2);
const j = async (m, p, b) => JSON.parse(await (await fetch(API + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })).text());
(async () => {
  const ws = (await j('GET', '/workspaces'))[0].workspaceId;
  const { sessionId: source } = await j('POST', '/sessions', { title: 'Chain', workspaceId: ws });
  for (let i = 1; i <= 4; i++) await j('POST', `/sessions/${source}/messages`, { content: `chain ${i}` });
  while ((await j('GET', `/sessions/${source}/events`)).filter((e) => e.type === 'turn/end').length < 4) await new Promise((r) => setTimeout(r, 100));
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript((a) => { globalThis.HARNESS_API_BASE_URL = a; }, API);
  const id = () => new URL(page.url()).searchParams.get('sessionId');
  const open = async (s) => { await page.goto(`${WEB}/workspace/${ws}?sessionId=${s}`); await page.getByRole('button', { name: 'Fork', exact: true }).first().waitFor({ timeout: 60000 }); await page.waitForTimeout(1500); };
  const click = async (name, last) => { const l = page.getByRole('button', { name, exact: true }); await (last ? l.last() : l.first()).click(); await page.waitForTimeout(3000); return id(); };
  const back = async (s) => { await open(s); const l = page.locator('button[aria-label="Roll back to here"]:enabled, button:enabled:has-text("Roll back to here")'); await l.last().click(); await page.waitForTimeout(3000); return id(); };
  const state = async (l) => console.log(l, JSON.stringify((await page.evaluate(() => [...document.querySelectorAll('[data-testid^="sessions-list-session-"][data-depth]')].map((e) => [e.dataset.testid.slice(22, 36), e.innerText.replace(/\s+/g, ' '), 'd' + e.dataset.depth, 'icons' + e.querySelectorAll('[data-testid="sessions-list-fork-icon"]').length].join('|')))).filter((r) => r.includes('Chain'))));
  await open(source); let fork = await click('Fork', true); await open(fork); let grandchild = await click('Fork', true); await state('fork and fork of the fork:');
  fork = await back(fork); await state('fork rolled back once:');
  fork = await back(fork); await state('fork rolled back twice:');
  let live = await back(source); await state('source rolled back once:');
  live = await back(live); await state('source rolled back twice:');
  grandchild = await back(grandchild); await state('fork of the fork rolled back:');
  await open(live); await click('Fork', true); await state('new fork of the rolled back source:');
  await page.reload(); await page.waitForTimeout(4000); await state('after a reload:');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
