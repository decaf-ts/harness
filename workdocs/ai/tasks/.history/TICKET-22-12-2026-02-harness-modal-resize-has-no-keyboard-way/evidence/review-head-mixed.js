async page => {
  const out = {}; const k = page.keyboard, m = page.mouse;
  const H = '#m1 [data-testid=modal-resize-handle]', D = '#m1 [role=dialog]';
  const handle = page.locator(H), toggle = page.locator('#m1 [data-testid=modal-fullscreen] button'), input = page.locator('#m1 input');
  const wait = () => page.waitForTimeout(120);
  const st = () => page.evaluate(([d, h]) => { const r = document.querySelector(d).getBoundingClientRect(), e = document.querySelector(h), a = n => e?.getAttribute(n) ?? null; return { w: r.width, h: Math.round(r.height), now: a('aria-valuenow'), text: a('aria-valuetext'), min: a('aria-valuemin'), max: a('aria-valuemax'), name: a('aria-label'), resizing: document.querySelector(d).getAttribute('data-resizing') }; }, [D, H]);
  const grab = async (dx, dy) => { const b = await handle.boundingBox(); await m.move(b.x + 10, b.y + 10); await m.down(); await m.move(b.x + 10 + dx, b.y + 10 + dy, { steps: 4 }); };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4417/'); await page.locator('[data-testid=probe-open]').click(); await page.waitForTimeout(400);
  out.openedNoFocusOnHandle = await st();
  // arrows in the field: caret moves, size does not, with and without Shift
  await input.fill('abcdef'); await k.press('End');
  const caret = () => input.evaluate(e => [e.selectionStart, e.selectionEnd]);
  out.field = [await caret()]; for (const key of ['ArrowLeft', 'ArrowLeft', 'Shift+ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) { await k.press(key); out.field.push(await caret()); }
  out.fieldSize = await st();
  // arrows on a button do not resize either
  await toggle.focus(); await k.press('ArrowRight'); out.onButton = (await st()).w;
  // drag, then keys, then drag
  await grab(80, 40); out.dragging = await st(); await handle.focus(); await k.press('Shift+ArrowRight'); await wait(); out.keyDuringDrag = await st(); await m.up(); await wait(); out.released = await st();
  await k.press('ArrowRight'); await wait(); out.keyAfterDrag = await st();
  await grab(30, 10); await m.up(); await wait(); out.dragAfterKey = await st();
  // same clamp by both ways
  await grab(2000, 2000); await m.up(); await wait(); out.dragMax = await st();
  await grab(-2000, -2000); await m.up(); await wait(); out.dragMin = await st();
  await handle.focus(); for (let i = 0; i < 30; i++) await k.press('Shift+ArrowRight'); for (let i = 0; i < 20; i++) await k.press('Shift+ArrowDown'); await wait(); out.keyMax = await st();
  await k.press('ArrowLeft'); await wait(); out.oneBack = (await st()).w;
  // viewport smaller than the size: next key works from what is on screen
  await page.setViewportSize({ width: 390, height: 600 }); await wait(); out.shrunk = await st(); await k.press('ArrowLeft'); await wait(); out.shrunkKey = await st();
  await page.setViewportSize({ width: 300, height: 600 }); await wait(); await k.press('ArrowLeft'); await wait(); out.belowMinimum = await st();
  await page.setViewportSize({ width: 1280, height: 800 }); await wait();
  // fullscreen keeps the size and has no separator; Escape and reopen reset
  await toggle.click(); await wait(); out.fullscreenSeparators = await page.locator('[role=separator]').count(); await toggle.click(); await wait(); out.afterFullscreen = await st();
  await handle.focus(); await k.press('Escape'); await wait(); out.closed = await page.locator('[role=dialog]').count();
  await page.locator('[data-testid=probe-open]').click(); await page.waitForTimeout(300); out.reopened = await st();
  // stacked: keys resize only the modal whose handle has focus
  await page.locator('[data-testid=probe-second] button').click(); await wait(); await page.locator('#m2 [data-testid=modal-resize-handle]').focus(); await k.press('ArrowRight'); await wait();
  out.stacked = [(await st()).w, (await page.locator('#m2 [role=dialog]').boundingBox()).width];
  await k.press('Escape'); await k.press('Escape'); await wait();
  // Portuguese name
  await page.route('**/i18n/en.json*', async r => { const p = await page.request.get('http://127.0.0.1:4417/assets/i18n/pt.json'); await r.fulfill({ body: await p.body(), contentType: 'application/json' }); });
  await page.reload(); await page.locator('[data-testid=probe-open]').click(); await page.waitForTimeout(400); out.pt = (await st()).name; await page.unroute('**/i18n/en.json*');
  return JSON.stringify(out);
}
