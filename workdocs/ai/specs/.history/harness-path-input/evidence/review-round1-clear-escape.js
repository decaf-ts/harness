// Reviewer probe, run on the probe page: clear the field inside the modal with the list open, then press Escape.
// Required (AC 16, C40): the first Escape closes the list only: { list: 0, dialog: 1 }.
async page => {
  const out = {};
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const field = page.locator('#inmodal [data-testid=path-input-field]');
  for (const how of ['no clear', 'mouse', 'keyboard']) {
    await page.goto('http://127.0.0.1:4431/');
    await wait(900);
    await page.locator('[data-testid=probe-modal]').click();
    await wait();
    await field.locator('input').fill('/projeto');
    await page.locator('#inmodal [data-testid=path-input-browse] button').click();
    await wait(500);
    await field.locator('input').focus();
    if (how === 'mouse') await field.locator('button').click();
    if (how === 'keyboard') { await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); }
    await wait();
    const focus = await page.evaluate(() => document.activeElement.tagName);
    const open = await page.locator('#inmodal [data-testid=path-input-list]').count();
    await page.keyboard.press('Escape');
    await wait();
    out[how] = { open, focus, list: await page.locator('#inmodal [data-testid=path-input-list]').count(), dialog: await page.locator('[role=dialog]').count() };
  }
  return JSON.stringify(out);
}
