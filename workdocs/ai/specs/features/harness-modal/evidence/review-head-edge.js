async page => {
  const out = {};
  const T = id => page.locator(`[data-testid="${id}"]`);
  const box = s => page.locator(s).boundingBox();
  const st = () => page.evaluate(() => ({ open: document.querySelectorAll('[role=dialog]').length, active: document.activeElement.dataset.testid || document.activeElement.getAttribute('aria-label') || document.activeElement.tagName }));
  const m1 = '#m1 [role=dialog]', hs = '#m1 [data-testid=modal-resize-handle]';
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4399/'); await T('probe-open').waitFor(); await page.waitForTimeout(800);
  const drag = async (dx, dy, end = true) => { const h = await box(hs); await page.mouse.move(h.x + 10, h.y + 10); await page.mouse.down(); await page.mouse.move(h.x + 10 + dx, h.y + 10 + dy, { steps: 5 }); if (end) await page.mouse.up(); await page.waitForTimeout(100); };
  // regions, order
  await T('probe-open').click(); await page.waitForTimeout(200);
  out.stackedOverlays = await page.evaluate(() => { const e = document.elementFromPoint(5, 5); return e.matches('[popover]:popover-open'); });
  out.blur = await page.evaluate(() => getComputedStyle(document.querySelector('[popover]')).backdropFilter);
  const b0 = await box(m1); await drag(60, 40); const b1 = await box(m1); out.drag = [b0.width, b0.height, b1.width, b1.height];
  await drag(-900, -700); const b2 = await box(m1); out.min = [b2.width, b2.height];
  await drag(900, 700); const b3 = await box(m1); out.max = [b3.width, b3.height, b3.x, b3.y];
  out.openAfterDrags = await st();
  // viewport shrinks after a drag
  await page.setViewportSize({ width: 390, height: 600 }); await page.waitForTimeout(150); const b4 = await box(m1); out.shrunk = [b4.x, b4.y, b4.width, b4.height];
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(150);
  // text selection released on the mask, then a plain mask click
  const h2 = await box('#m1 h2'); await page.mouse.move(h2.x + 5, h2.y + 5); await page.mouse.down(); await page.mouse.move(4, 4, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(100); out.selectionToMask = (await st()).open;
  await page.mouse.click(4, 4); await page.waitForTimeout(150); out.maskClick = await st();
  // reopen: preset again
  await T('probe-open').click(); await page.waitForTimeout(200); const b5 = await box(m1); out.reopened = [b5.width, b5.height];
  // toggle fullscreen by keyboard in the middle of a drag, then release
  await page.locator('#m1 [data-testid=modal-fullscreen] button').focus();
  await drag(30, 30, false);
  out.focusDuringDrag = (await st()).active;
  await page.locator('#m1 [data-testid=modal-fullscreen] button').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.mouse.up(); await page.waitForTimeout(150);
  out.interrupted = await page.locator(m1).evaluate(e => ({ open: true, resizing: e.hasAttribute('data-resizing') }));
  await page.locator('#m1 [data-testid=modal-fullscreen] button').click(); await page.waitForTimeout(150);
  const c0 = await box(m1); await drag(80, 40); const c1 = await box(m1); out.dragAfterInterrupt = [c0.width, c1.width, await page.locator(m1).getAttribute('data-resizing')];
  await page.keyboard.press('Escape'); await page.waitForTimeout(150); out.end = await st();
  out.closeSize = 'ok';
  return JSON.stringify(out, null, 1);
}
