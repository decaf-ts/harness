async page => {
  const out = {};
  const T = id => page.locator(`[data-testid="${id}"]`);
  const d = page.locator('#m1 [role=dialog]'), handle = page.locator('#m1 [data-testid=modal-resize-handle]'), toggle = page.locator('#m1 [data-testid=modal-fullscreen] button');
  const state = async () => { const b = await d.boundingBox(); return [b.width, Math.round(b.height), await d.getAttribute('data-resizing')]; };
  const grab = async (dx, dy) => { const h = await handle.boundingBox(); await page.mouse.move(h.x + 10, h.y + 10); await page.mouse.down(); await page.mouse.move(h.x + 10 + dx, h.y + 10 + dy, { steps: 4 }); };
  const wait = () => page.waitForTimeout(150);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4399/'); await T('probe-open').waitFor(); await page.waitForTimeout(800);
  await T('probe-open').click(); await wait(); out.preset = await state();
  await grab(100, 50); await wait(); out.during = await state(); await page.mouse.up(); await wait(); out.released = await state();
  await toggle.click(); await wait(); out.fullscreen = await state();
  await toggle.click(); await wait(); out.keptAfterFullscreen = await state();
  await grab(40, 20); await page.keyboard.press('Escape'); await wait(); out.closedMidDrag = await page.locator('[role=dialog]').count();
  await page.mouse.up(); await wait(); out.focusAfterClose = await page.evaluate(() => document.activeElement.dataset.testid);
  await T('probe-open').click(); await wait(); out.reopened = await state();
  await grab(60, 30); await page.mouse.up(); await wait(); out.dragAfterReopen = await state();
  out.open = await page.locator('[role=dialog]').count();
  return JSON.stringify(out);
}
