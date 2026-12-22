async page => {
  const E = '/home/demerson/development/pdm/harness/workdocs/ai/specs/features/harness-path-input/evidence/';
  const out = {}; const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const F = (id, t) => page.locator(`#${id} [data-testid="${t}"]`);
  const B = (id, t) => F(id, t).locator('button');
  const row = (id, name) => page.locator(`#${id} [data-testid="path-input-row"] button`, { hasText: name });
  const seg = (id, i) => page.locator(`#${id} [data-testid="path-input-segment"]`).nth(i).locator('button');
  const settle = () => page.waitForTimeout(450);
  const st = id => page.evaluate(id => { const h = document.getElementById(id); const q = s => [...h.querySelectorAll(s)]; const a = document.activeElement; return {
    open: !!h.querySelector('[data-testid=path-input-list]'), rows: q('[data-testid=path-input-row]').map(r => `${r.textContent.trim().slice(0, 20)} -> ${r.title.slice(0, 40)}`),
    trail: q('[data-testid=path-input-segment]').map(s => s.textContent.trim() + (s.querySelector('button') ? '' : ' (text)')),
    status: q('[role=status],[role=alert]').map(s => s.getAttribute('role') + ': ' + s.textContent.trim()), value: h.querySelector('input').value,
    up: h.querySelector('[data-testid=path-input-up] button')?.disabled, active: a.closest('[data-testid]')?.dataset.testid || a.tagName }; }, id);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('http://127.0.0.1:4417/'); await F('folder', 'path-input').waitFor(); await page.waitForTimeout(800);

  out.prefilled = [(await page.evaluate(() => ['prefilled', 'disabled'].map(i => document.querySelector(`#${i} input`).value)))];
  const bound = () => page.locator('[data-testid=prefilled-value]').textContent();
  out.removed = [await bound()];
  await page.locator('[data-testid=probe-toggle]').click(); await page.waitForTimeout(100); out.removed.push(await page.locator('#prefilled').count(), await bound());
  await page.locator('[data-testid=probe-toggle]').click(); await page.waitForTimeout(100); out.removed.push(await F('prefilled', 'path-input-field').locator('input').inputValue());
  await F('prefilled', 'path-input-field').locator('button').click(); await page.waitForTimeout(100); out.removed.push('cleared: ' + (await bound()) + '|' + (await F('prefilled', 'path-input-field').locator('input').inputValue()));
  await F('prefilled', 'path-input-field').locator('input').fill('/projeto');
  await B('folder', 'path-input-browse').click(); await page.waitForTimeout(60); out.s1_loading = await st('folder'); await settle(); out.s1_root = await st('folder');
  out.transform = await page.evaluate(() => ['path-input-row', 'path-input-segment'].map(t => getComputedStyle(document.querySelector(`[data-testid=${t}] button`)).textTransform));
  await row('folder', 'docs').click(); await settle(); out.s1_docs = await st('folder');
  await row('folder', 'wiki').click(); await settle();
  await B('folder', 'path-input-up').click(); await settle(); out.s1_up = await st('folder');
  await seg('folder', 1).click(); await settle(); out.s1_segment = await st('folder');
  await F('folder', 'path-input-folder-name').locator('input').fill('new one'); await B('folder', 'path-input-create').click(); await page.waitForTimeout(800); out.s1_created = await st('folder');
  await B('folder', 'path-input-use').click(); await page.waitForTimeout(100); out.s1_used = await st('folder');
  out.s1_emitted = await page.locator('[data-testid=folder-value]').textContent();

  await F('folder', 'path-input-field').locator('input').fill('/projeto'); await B('folder', 'path-input-browse').click(); await settle();
  await row('folder', 'locked').click(); await settle(); out.s2_failed = await st('folder');
  await B('folder', 'path-input-up').click(); await settle(); out.s2_up = await st('folder');
  await row('folder', 'projeto').click(); await settle(); await row('folder', 'empty').click(); await settle(); out.s2_empty = await st('folder');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await F('folder', 'path-input-field').locator('button').click(); await page.waitForTimeout(100); out.s2_cleared = [(await st('folder')).value, await page.locator('[data-testid=folder-value]').textContent()];

  await B('file', 'path-input-browse').click(); await settle(); out.s3_file = await st('file');
  await row('file', 'wiki').click(); await settle(); await row('file', 'index.md').click(); await page.waitForTimeout(100); out.s3_picked = await st('file');
  await B('file', 'path-input-browse').click(); await settle(); out.s3_reopened = await st('file'); await page.keyboard.press('Escape');

  const walk = []; const step = async k => { await page.keyboard.press(k); await page.waitForTimeout(60); walk.push(k + ' ' + (await st('folder')).active); };
  await F('folder', 'path-input-field').locator('input').focus();
  await step('Tab'); await step('Enter'); await settle(); walk.push('listed ' + (await st('folder')).active);
  for (let i = 0; i < 12 && !(await page.evaluate(() => document.activeElement.textContent.trim() === 'docs' && document.activeElement.closest('[data-testid=path-input-row]'))); i++) await step('Tab');
  await step('Enter'); await settle(); walk.push('entered ' + (await st('folder')).active);
  for (let i = 0; i < 12 && !(await page.evaluate(() => document.activeElement.textContent.trim() === 'wiki' && document.activeElement.closest('[data-testid=path-input-row]'))); i++) await step('Tab');
  await step('Enter'); await settle(); walk.push('entered ' + (await st('folder')).active + ' ' + (await st('folder')).trail.join('|'));
  await step('Escape'); out.s4_walk = walk;

  const dialog = () => page.locator('[role=dialog]').count();
  for (const plain of [false, true]) {
    await page.locator('[data-testid=probe-modal]').click(); await page.waitForTimeout(200);
    await B('inmodal', 'path-input-browse').click(); await settle();
    if (plain) await page.locator('[data-testid=plain]').focus();
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    const first = [(await st('inmodal')).open, await dialog(), await page.evaluate(() => document.activeElement.closest('[data-testid]')?.dataset.testid)];
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    out['s5_' + (plain ? 'plain' : 'list')] = { first, afterSecond: await dialog() };
  }

  await F('folder', 'path-input-field').locator('input').fill('');
  for (const dark of [false, true]) for (const width of [1280, 390]) {
    const n = `${width === 390 ? '390' : 'wide'}-${dark ? 'dark' : 'light'}.png`;
    await page.setViewportSize({ width, height: 900 });
    if (await page.evaluate(d => document.documentElement.classList.contains('dcf-palette-dark') !== d, dark)) await page.evaluate(() => window.probeMedia.toggleDarkMode());
    await page.mouse.move(0, 0); await page.waitForTimeout(200);
    const shot = async s => { await page.mouse.move(0, 0); await page.waitForTimeout(150); await page.screenshot({ path: E + `after-${s}-${n}` }); };
    await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await shot('closed-error-disabled');
    await B('folder', 'path-input-browse').click(); await page.screenshot({ path: E + `after-loading-${n}` });
    await settle(); await shot('folder');
    out['geometry-' + n] = await page.evaluate(() => { const l = document.querySelector('[data-testid=path-input-list]').getBoundingClientRect(); const bs = [...document.querySelectorAll('#folder [data-testid=path-input-list] button')].map(b => { const r = b.getBoundingClientRect(); return [b.textContent.trim().slice(0, 12) || b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height), r.right <= l.right + 0.5]; }); const rows = document.querySelector('[data-testid=path-input-rows]'); return { dark: document.documentElement.classList.contains('dcf-palette-dark'), pageOverflow: document.documentElement.scrollWidth > innerWidth, rowsOverflow: rows.scrollWidth > rows.clientWidth, bs }; });
    await row('folder', 'locked').click(); await settle(); await shot('failed');
    await row('folder', 'empty').click(); await settle(); await shot('empty'); await page.keyboard.press('Escape');
    await F('file', 'path-input-field').locator('input').fill(''); await B('file', 'path-input-browse').click(); await settle(); await shot('file'); await page.keyboard.press('Escape');
    await page.locator('[data-testid=probe-modal]').click(); await page.waitForTimeout(200); await B('inmodal', 'path-input-browse').click(); await settle(); await shot('modal');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await page.locator('[data-testid=probe-analog]').click(); await page.waitForTimeout(200); await page.locator('[data-testid=new-workspace-browse] button').click(); await settle(); await shot('analog');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  }
  out.errors = errors.slice(0, 8);
  return JSON.stringify(out, null, 1);
}
