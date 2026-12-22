async page => {
  const out = {};
  const T = id => page.locator(`[data-testid="${id}"]`);
  const d = page.locator('#m1 [role=dialog]'), handle = page.locator('#m1 [data-testid=modal-resize-handle]'), toggle = page.locator('#m1 [data-testid=modal-fullscreen] button');
  const state = async () => ({ width: (await d.boundingBox()).width, resizing: await d.getAttribute('data-resizing') });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4399/'); await T('probe-open').waitFor(); await page.waitForTimeout(800);
  await T('probe-open').click(); await page.waitForTimeout(200);
  // click the toggle on and off, as a user does: focus stays on it
  await toggle.click(); await toggle.click(); await page.waitForTimeout(100);
  out.start = await state();
  const h = await handle.boundingBox();
  await page.mouse.move(h.x + 10, h.y + 10); await page.mouse.down(); await page.mouse.move(h.x + 40, h.y + 30, { steps: 3 });
  await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  await page.mouse.up(); await page.waitForTimeout(100);
  out.fullscreenAfterRelease = await state();
  await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  out.windowedNoButtonHeld = await state();
  const k = await handle.boundingBox();
  await page.mouse.move(k.x + 2, k.y + 2); await page.waitForTimeout(100);
  out.hoverNoButtonHeld1 = await state();
  const k2 = await handle.boundingBox();
  await page.mouse.move(k2.x + 20, k2.y + 20); await page.waitForTimeout(100);
  out.hoverNoButtonHeld2 = await state();
  return JSON.stringify(out);
}
