async page => {
  // Keyboard only: no mouse call in this script. SHOTS and LABEL are replaced per run.
  const out = {}; const k = page.keyboard;
  const tab = async n => { for (let i = 0; i < Math.abs(n); i++) await k.press(n < 0 ? 'Shift+Tab' : 'Tab'); };
  const act = () => page.evaluate(() => { const e = document.activeElement; const a = n => e.getAttribute(n); return { id: e.dataset.testid || a('aria-label') || e.textContent.trim() || e.tagName, role: a('role'), name: a('aria-label'), now: a('aria-valuenow'), min: a('aria-valuemin'), max: a('aria-valuemax'), text: a('aria-valuetext'), outline: getComputedStyle(e).outline, focusVisible: e.matches(':focus-visible') }; });
  const size = () => page.evaluate(() => { const r = document.querySelector('#m1 [role=dialog]').getBoundingClientRect(); return [r.width, r.height]; });
  const press = async (key, n = 1) => { for (let i = 0; i < n; i++) await k.press(key); await page.waitForTimeout(60); return size(); };
  const dark = d => page.evaluate(d => { if (document.documentElement.classList.contains('dcf-palette-dark') !== d) window.probeMedia.toggleDarkMode(); return document.documentElement.classList.contains('dcf-palette-dark'); }, d);
  const shot = async n => { await page.waitForTimeout(200); await page.screenshot({ path: `SHOTS/LABEL-${n}.png` }); };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4399/'); await page.locator('[data-testid=probe-open]').waitFor(); await page.waitForTimeout(800);
  await tab(1); await k.press('Enter'); await page.waitForTimeout(250);
  const stops = []; for (let i = 0; i < 7; i++) { stops.push((await act()).id); await tab(1); } out.stops = stops;
  await k.press('Escape'); await page.waitForTimeout(200); await k.press('Enter'); await page.waitForTimeout(250);
  await tab(3); out.handle = await act();
  if (out.handle.role === 'separator') {
    out.start = await size();
    out.right = await press('ArrowRight'); out.left = await press('ArrowLeft'); out.down = await press('ArrowDown'); out.up = await press('ArrowUp');
    out.shiftRight = await press('Shift+ArrowRight'); out.shiftDown = await press('Shift+ArrowDown');
    out.valueAfter = await act();
    out.max = [await press('Shift+ArrowRight', 15), await press('Shift+ArrowDown', 12)][1];
    await press('Shift+ArrowLeft', 20); out.min = await press('Shift+ArrowUp', 14);
    out.minValue = (await act()).text;
    await tab(1); out.tabFromHandle = (await act()).id; await tab(-1); out.shiftTabBack = (await act()).id;
    await tab(2); out.toggle = (await act()).id; await k.press('Enter'); await page.waitForTimeout(150);
    const full = []; for (let i = 0; i < 6; i++) { full.push((await act()).id); await tab(1); } out.fullscreenStops = full;
  }
  await k.press('Escape'); await page.waitForTimeout(200);
  out.closed = await page.evaluate(() => [document.querySelectorAll('[role=dialog]').length, document.activeElement.dataset.testid]);
  for (const d of [false, true]) for (const w of [1280, 390]) {
    await page.setViewportSize({ width: w, height: 800 }); out[`dark ${d} ${w}`] = await dark(d);
    await k.press('Enter'); await page.waitForTimeout(250); await tab(3);
    if ((await act()).role === 'separator') await press('Shift+ArrowDown');
    await shot(`${w === 390 ? '390' : 'wide'}-${d ? 'dark' : 'light'}`);
    await k.press('Escape'); await page.waitForTimeout(200);
  }
  return JSON.stringify(out);
}
