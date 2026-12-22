/**
 * Builds this consumer app against the built terminal plugin and uses it in Chrome: the terminal must
 * echo through the app's own transport. Exits 1 when any expectation fails.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const out = mkdtempSync(join(tmpdir(), 'plugin-ui-consumer-'));
execFileSync('npx', ['ng', 'build', '--output-path', out], { cwd: import.meta.dirname, stdio: 'inherit' });

const root = join(out, 'browser');
const server = createServer((request, response) => {
  const asked = join(root, new URL(request.url, 'http://localhost').pathname);
  const file = existsSync(asked) && statSync(asked).isFile() ? asked : join(root, 'index.html');
  response.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch({ channel: 'chrome' });
const failures = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => failures.push(`page error: ${error.message}`));
  page.on('request', (request) => request.url().includes('/terminal/pty') && failures.push(`request: ${request.url()}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByTestId('terminal-status').filter({ hasText: 'Connected' }).waitFor({ state: 'attached' });
  await page.locator('ngx-decaf-terminal textarea').focus();
  await page.keyboard.type('echo outside-ok', { delay: 50 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.xterm-rows > div')].some((row) => row.textContent.trim() === 'outside-ok')
  );
  const same = await page.locator('#same').textContent();
  if (same !== 'one TerminalSettings class: true') failures.push(same);
} catch (error) {
  failures.push(error.message);
} finally {
  await browser.close();
  server.close();
  rmSync(out, { recursive: true, force: true });
}
console.log(failures.length ? `FAILED\n${failures.join('\n')}` : 'ok: Connected, outside-ok, no /terminal/pty request, one TerminalSettings class');
process.exit(failures.length ? 1 : 0);
