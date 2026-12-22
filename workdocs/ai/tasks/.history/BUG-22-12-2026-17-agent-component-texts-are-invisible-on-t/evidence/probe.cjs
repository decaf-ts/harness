// Mounts the real components in the built client and measures text contrast.
// usage: node probe.cjs <build dir> <out dir> <before|after>
// The build needs globalThis.__kb = { ui: {...agent, ...genUi}, c: createComponent, a: ApplicationRef } in main.ts.
const R = '/home/demerson/development/pdm/harness';
const { chromium } = require(R + '/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [, , dir, out, phase] = process.argv;
const root = path.join(dir, 'browser');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  let f = path.join(root, u);
  if (u.endsWith('/echarts.js')) f = R + '/node_modules/echarts/dist/echarts.js';
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
  s.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(s);
}).listen(0, '127.0.0.1');
const approval = { runId: 'r1', toolName: 'shell', payload: { cmd: 'ls' }, status: 'pending' };
const CASES = [
  ['console', 'DcfChatArtifactConsoleComponent', { rows: ['log', 'info', 'warn', 'error', 'debug'].map((level) => ({ level, text: level + ' line', timestamp: '2026-12-21T10:00:00Z' })) }],
  ...['running', 'success', 'failed', 'suspended', 'waiting'].map((s) => ['step-' + s, 'DcfChatAgentStepComponent', { name: 'Plan', agentId: 'planner', status: s, stepInput: { a: 1 }, error: s === 'failed' ? 'It failed' : null }]),
  ['approval', 'DcfChatApprovalComponent', approval],
  ['approval-hover', 'DcfChatApprovalComponent', approval],
  ['code', 'DcfChatCodeBlockComponent', { code: '// note\nconst a = "text"; return 42; true', language: 'typescript' }],
  ['suggestion', 'DcfChatSuggestionDialogComponent', { open: true, suggestion: 'Try this' }],
];
const measure = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const px = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
  const lum = (c) => { const l = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const rows = [];
  const w = document.createTreeWalker(document.querySelector('#probe'), NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.trim(), e = w.currentNode.parentElement;
    if (!t || !e.getClientRects().length || e.closest('.sr-only')) continue;
    const chain = [];
    for (let n = e; n; n = n.parentElement) chain.unshift(px(getComputedStyle(n).backgroundColor));
    let bg = [255, 255, 255];
    for (const c of chain) bg = over(c, bg);
    const [a, z] = [lum(over(px(getComputedStyle(e).color), bg)), lum(bg)].sort((x, y) => y - x);
    rows.push([t.slice(0, 22), +((a + 0.05) / (z + 0.05)).toFixed(2)]);
  }
  return rows;
};
(async () => {
  await new Promise((r) => (srv.listening ? r() : srv.on('listening', r)));
  const WEB = 'http://127.0.0.1:' + srv.address().port;
  const b = await chromium.launch();
  const res = {};
  for (const mode of ['light', 'dark']) {
    const p = await (await b.newContext({ viewport: { width: 900, height: 520 } })).newPage();
    const reqs = [];
    p.on('request', (r) => reqs.push(r.url()));
    await p.route((u) => !u.href.startsWith(WEB), (r) =>
      r.request().url().endsWith('/echarts.js') ? r.fulfill({ path: R + '/node_modules/echarts/dist/echarts.js' }) : r.abort());
    await p.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => globalThis.__kb && globalThis.ng && document.querySelector('[ng-version]'), null, { timeout: 60000 });
    await p.waitForTimeout(1200);
    const mount = (name, inputs) => p.evaluate(({ name, inputs, mode }) => {
      document.documentElement.classList.toggle('dcf-palette-dark', mode === 'dark');
      const k = globalThis.__kb;
      const app = ng.getInjector(document.querySelector('[ng-version]')).get(k.a);
      document.querySelector('ngx-harness-root').style.display = 'none';
      document.querySelector('#probe')?.remove();
      const o = document.createElement('div');
      o.id = 'probe';
      o.style.cssText = 'position:fixed;inset:0;overflow:auto;padding:24px;background:var(--dcf-harness-bg);color:var(--dcf-harness-fg)';
      const h = document.createElement('div');
      o.append(h);
      document.body.append(o);
      const r = k.c(k.ui[name], { environmentInjector: app.injector, hostElement: h });
      for (const [a, v] of Object.entries(inputs)) r.setInput(a, v);
      app.attachView(r.hostView);
      app.tick();
    }, { name, inputs, mode });
    for (const [label, name, inputs] of CASES) {
      await mount(name, inputs);
      await p.waitForTimeout(400);
      if (label === 'approval-hover') { await p.locator('#probe button').first().hover(); await p.waitForTimeout(400); }
      (res[label] ??= {})[mode] = await p.evaluate(measure);
      if (label === 'suggestion') (res.backdrop ??= {})[mode] = await p.evaluate(() => getComputedStyle(document.querySelector('#probe .fixed')).backgroundColor);
      if (['console', 'step-failed', 'code', 'suggestion', 'approval-hover'].includes(label)) await p.screenshot({ path: path.join(out, `${phase}-${label}-${mode}.png`) });
    }
    if (phase === 'after' && mode === 'light') {
      const before = reqs.length;
      await mount('GenuiEchartComponent', { node: { type: 'echart', preset: 'bar', title: 'Sessions', height: 220, data: [{ label: 'a', value: 3 }, { label: 'b', value: 7 }] } });
      await p.waitForSelector('#probe canvas', { timeout: 15000 }).catch(async (e) => { console.log(await p.locator('#probe').innerHTML(), reqs.slice(before)); throw e; });
      await p.waitForTimeout(1200);
      res.chart = { canvas: await p.locator('#probe canvas').count(), requestsOnFirstChart: reqs.slice(before).map((u) => u.split('/').pop().slice(0, 60)) };
      await p.screenshot({ path: path.join(out, 'after-chart-light.png') });
    }
    await p.close();
  }
  const lines = [];
  for (const [l, m] of Object.entries(res)) {
    if (l === 'chart' || l === 'backdrop') { lines.push(l + ' ' + JSON.stringify(m)); continue; }
    for (const mode of ['light', 'dark']) lines.push(`${l} ${mode}: lowest ${Math.min(...m[mode].map((r) => r[1]))}, ${m[mode].length} texts, under 4.5: ${m[mode].filter((r) => r[1] < 4.5).map((r) => r.join('=')).join(' | ') || 'none'}`);
  }
  fs.writeFileSync(path.join(out, phase + '-contrast.txt'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  await b.close();
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
