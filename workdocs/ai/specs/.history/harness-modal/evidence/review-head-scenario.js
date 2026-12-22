async page => {
  const E = '/home/demerson/development/pdm/harness/workdocs/ai/specs/features/harness-modal/evidence/';
  const out = {}; const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const T = id => page.locator(`[data-testid="${id}"]`);
  const st = () => page.evaluate(() => ({
    open: document.querySelectorAll('[role=dialog]').length,
    top: [...document.querySelectorAll('[popover]')].map(e => e.matches(':popover-open')),
    active: document.activeElement.dataset.testid || document.activeElement.getAttribute('aria-label') || document.activeElement.tagName,
    inside: !!document.activeElement.closest('[role=dialog]') }));
  const box = s => page.locator(s).boundingBox();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4399/'); await T('probe-open').waitFor(); await page.waitForTimeout(800);
  await T('probe-open').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  out.first = await st();
  const walk = []; for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); walk.push((await st()).active + ':' + (await st()).inside); }
  out.walk = walk;
  out.labels = await page.locator('#m1 button').evaluateAll(b => b.map(x => [x.getAttribute('aria-label') || x.textContent.trim(), Math.round(x.getBoundingClientRect().width), Math.round(x.getBoundingClientRect().height)]));
  await T('probe-second').locator('button').click(); await page.waitForTimeout(200);
  out.second = await st();
  const before = await box('#m2 [role=dialog]'); const h = await box('#m2 [data-testid=modal-resize-handle]');
  await page.mouse.move(h.x + 10, h.y + 10); await page.mouse.down();
  await page.mouse.move(h.x + 110, h.y + 70, { steps: 4 });
  out.resizing = await page.locator('#m2 [role=dialog]').getAttribute('data-resizing');
  await page.mouse.move(h.x + 210, h.y + 130, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(100);
  const after = await box('#m2 [role=dialog]');
  out.resize = [before, after].map(b => [b.width, b.height]);
  out.afterDrag = await st();
  await page.locator('#m2 [data-testid=modal-fullscreen] button').click(); await page.waitForTimeout(100);
  out.full = await box('#m2 [role=dialog]');
  await page.locator('#m2 [data-testid=modal-fullscreen] button').click(); await page.waitForTimeout(100);
  out.restored = await box('#m2 [role=dialog]');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150); out.esc1 = await st();
  await page.keyboard.press('Escape'); await page.waitForTimeout(150); out.esc2 = await st();
  await T('probe-long').click(); await page.waitForTimeout(150);
  out.long = await page.evaluate(() => { const b = document.querySelector('#m4 [data-testid=modal-body]'); const d = document.querySelector('#m4 [role=dialog]').getBoundingClientRect(); return { scrolls: b.scrollHeight > b.clientHeight, d: [d.top, d.bottom] }; });
  const w = []; for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); w.push((await st()).active); } out.longWalk = w;
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  for (const dark of [false, true]) for (const width of [1280, 390]) {
    const n = `${width === 390 ? '390' : 'wide'}-${dark ? 'dark' : 'light'}.png`;
    await page.setViewportSize({ width, height: 800 });
    if (await page.evaluate(d => document.documentElement.classList.contains('dcf-palette-dark') !== d, dark)) await page.evaluate(() => window.probeMedia.toggleDarkMode());
    await page.waitForTimeout(150);
    out[n] = await page.evaluate(() => document.documentElement.classList.contains('dcf-palette-dark'));
    const shot = async s => { await page.waitForTimeout(250); await page.screenshot({ path: E + `review-head-${s}-${n}` }); };
    await T('probe-open').click(); await shot('default');
    await T('probe-second').locator('button').click(); await shot('stacked');
    const hh = await box('#m2 [data-testid=modal-resize-handle]');
    await page.mouse.move(hh.x + 10, hh.y + 10); await page.mouse.down(); await page.mouse.move(hh.x + 160, hh.y + 110, { steps: 3 }); await page.mouse.up(); await shot('resized');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await page.locator('#m1 [data-testid=modal-fullscreen] button').click(); await shot('fullscreen');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await T('probe-headless').click(); await shot('headless'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await T('probe-analog').click(); await shot('analog'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    out['left-' + n] = (await st()).open;
  }
  out.errors = errors.slice(0, 8);
  return JSON.stringify(out, null, 1);
}
