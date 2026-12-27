import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const splashDir = path.join(repoRoot, "desktop/splash");
const distDir = path.join(splashDir, "dist");
const prepareScript = path.join(splashDir, "prepare.mjs");
const sourceLogo = path.join(repoRoot, "src/frontend/src/assets/harness/icons/decaf.svg");
const sourceTokens = path.join(repoRoot, "plugins/core/src/ui/styles/tokens.css");

const EN = {
  name: "Decaf Harness",
  steps: {
    preparing: "Preparing",
    node: "Downloading Node",
    packages: "Installing packages",
    server: "Starting the server",
    opening: "Opening",
  },
  showDetails: "Show details",
  hideDetails: "Hide details",
  copy: "Copy",
  tryAgain: "Try again",
  close: "Close",
  logHeading: "Startup log",
  errorPrefix: "Error: ",
} as const;

const PT = {
  name: "Decaf Harness",
  steps: {
    preparing: "Preparando",
    node: "Baixando o Node",
    packages: "Instalando os pacotes",
    server: "Iniciando o servidor",
    opening: "Abrindo",
  },
  showDetails: "Ver detalhes",
  hideDetails: "Ocultar detalhes",
  copy: "Copiar",
  tryAgain: "Tentar de novo",
  close: "Fechar",
  logHeading: "Registro de inicialização",
  errorPrefix: "Erro: ",
} as const;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

let server: Server;
let baseUrl: string;

test.beforeAll(async () => {
  execFileSync(process.execPath, [prepareScript], { cwd: repoRoot, stdio: "pipe" });
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const file = path.join(distDir, path.normalize(rel));
    if (!file.startsWith(distDir + path.sep)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}/index.html`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});

type Splash = {
  context: BrowserContext;
  page: Page;
  emit: (event: unknown) => Promise<void>;
  calls: () => Promise<unknown[][]>;
  requests: () => string[];
};

async function openSplash(
  browser: Browser,
  options: { darkScheme?: boolean; reducedMotion?: "reduce" | "no-preference"; viewport?: { width: number; height: number } } = {}
): Promise<Splash> {
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 440, height: 300 },
    deviceScaleFactor: 2,
    colorScheme: options.darkScheme ? "dark" : "light",
    reducedMotion: options.reducedMotion ?? "no-preference",
  });
  const page = await context.newPage();
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    const state: { calls: unknown[][]; handler: ((event: unknown) => void) | null } = { calls: [], handler: null };
    (window as any).__splash = state;
    (window as any).splashBridge = {
      onEvent(callback: (event: unknown) => void) {
        state.handler = callback;
      },
      setExpanded(expanded: boolean) {
        state.calls.push(["setExpanded", expanded]);
      },
      copy() {
        state.calls.push(["copy"]);
        return Promise.resolve();
      },
      retry() {
        state.calls.push(["retry"]);
      },
      close() {
        state.calls.push(["close"]);
      },
    };
  });
  await page.goto(baseUrl);
  await page.waitForFunction(() => Boolean((window as any).__splash?.handler));
  return {
    context,
    page,
    emit: (event) => page.evaluate((e) => (window as any).__splash.handler(e), event),
    calls: () => page.evaluate(() => (window as any).__splash.calls as unknown[][]),
    requests: () => requests,
  };
}

async function tokenColor(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, token);
}

async function textColor(page: Page, selector: string): Promise<string> {
  return page.evaluate((sel) => getComputedStyle(document.querySelector(sel) as Element).color, selector);
}

type ContrastPair = { name: string; selector: string; backgroundToken: string };

async function measureContrast(page: Page, pairs: ContrastPair[]) {
  return page.evaluate((input) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const rgb = (css: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return [data[0] / 255, data[1] / 255, data[2] / 255];
    };
    const luminance = (channels: number[]): number => {
      const linear = channels.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const ratio = (a: string, b: string): number => {
      const la = luminance(rgb(a));
      const lb = luminance(rgb(b));
      const hi = Math.max(la, lb);
      const lo = Math.min(la, lb);
      return (hi + 0.05) / (lo + 0.05);
    };
    const probe = (value: string): string => {
      const el = document.createElement("span");
      el.style.color = value;
      document.body.appendChild(el);
      const computed = getComputedStyle(el).color;
      el.remove();
      return computed;
    };
    return input.map(({ name, selector, backgroundToken }) => {
      const element = document.querySelector(selector);
      if (!element) return { name, selector, backgroundToken, ratio: 0, missing: true };
      const fg = getComputedStyle(element).color;
      const bg = probe(`var(${backgroundToken})`);
      return { name, selector, backgroundToken, ratio: ratio(fg, bg), fg, bg };
    });
  }, pairs);
}

async function openDetails(splash: Splash) {
  await splash.page.setViewportSize({ width: 440, height: 500 });
  await splash.page.getByTestId("details-toggle").click();
}

test("card in two languages and two themes", async ({ browser }) => {
  const splash = await openSplash(browser, { darkScheme: true });
  const { page, emit } = splash;

  // Portuguese card, light palette even though the system prefers dark: the
  // bridge decides, never a media query.
  await emit({ type: "start", locale: "pt", dark: false, prepares: false });
  await emit({ type: "step", step: "server" });

  await expect(page.getByTestId("name")).toHaveText(PT.name);
  await expect(page.getByTestId("status")).toHaveText(PT.steps.server);
  await expect(page.getByTestId("spinner")).toBeVisible();
  await expect(page.getByTestId("details-toggle")).toHaveText(PT.showDetails);
  await expect(page.getByTestId("close-window")).toHaveAccessibleName(PT.close);
  await expect(page.getByTestId("log-box")).toBeHidden();

  const html = await page.evaluate(() => document.documentElement.className);
  expect(html).not.toContain("dcf-palette-dark");

  // Logo: present, loaded, and the file in dist equals the frontend file.
  const logo = page.getByTestId("logo");
  await expect(logo).toBeVisible();
  const naturalWidth = await logo.evaluate((img) => (img as HTMLImageElement).naturalWidth);
  expect(naturalWidth).toBeGreaterThan(0);
  expect(await readFile(path.join(distDir, "decaf.svg"))).toEqual(await readFile(sourceLogo));

  // Tokens: dist tokens equal the source file, the page takes colours from
  // them, and the stylesheet carries no literal colour.
  expect(await readFile(path.join(distDir, "tokens.css"))).toEqual(await readFile(sourceTokens));
  const css = await readFile(path.join(splashDir, "splash.css"), "utf8");
  expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  expect(css).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\s*\(/);
  expect(css).not.toContain("prefers-color-scheme");

  const lightName = await textColor(page, '[data-testid="name"]');
  expect(lightName).toBe(await tokenColor(page, "--dcf-harness-card-foreground"));
  const lightBackground = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="card"]') as Element).backgroundImage);
  expect(lightBackground).not.toBe("none");
  expect(lightBackground).toContain(await tokenColor(page, "--dcf-harness-bg-1"));

  // Every step has its text in both languages.
  for (const step of ["preparing", "node", "packages", "server", "opening"] as const) {
    await emit({ type: "start", locale: "pt", dark: false, prepares: false });
    await emit({ type: "step", step });
    await expect(page.getByTestId("status")).toHaveText(PT.steps[step]);
    await emit({ type: "start", locale: "en", dark: false, prepares: false });
    await emit({ type: "step", step });
    await expect(page.getByTestId("status")).toHaveText(EN.steps[step]);
  }
  const ptTexts = Object.values(PT.steps);
  const enTexts = Object.values(EN.steps);
  expect(new Set(ptTexts).size).toBe(5);
  expect(new Set(enTexts).size).toBe(5);
  for (const text of [...ptTexts, ...enTexts]) expect(text.trim().length).toBeGreaterThan(0);

  await emit({ type: "start", locale: "pt", dark: false, prepares: false });
  await expect(page.getByTestId("details-toggle")).toHaveText(PT.showDetails);
  await expect(page.getByTestId("close-window")).toHaveAccessibleName(PT.close);
  await emit({ type: "start", locale: "en", dark: false, prepares: false });
  await expect(page.getByTestId("details-toggle")).toHaveText(EN.showDetails);
  await expect(page.getByTestId("close-window")).toHaveAccessibleName(EN.close);
  await expect(page.getByTestId("name")).toHaveText(EN.name);

  // Dark palette comes from the class and takes the dark tokens.
  await emit({ type: "start", locale: "en", dark: true, prepares: false });
  await emit({ type: "step", step: "server" });
  expect(await page.evaluate(() => document.documentElement.classList.contains("dcf-palette-dark"))).toBe(true);
  const darkName = await textColor(page, '[data-testid="name"]');
  expect(darkName).toBe(await tokenColor(page, "--dcf-harness-card-foreground"));
  expect(darkName).not.toBe(lightName);
  const darkBackground = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="card"]') as Element).backgroundImage);
  expect(darkBackground).not.toBe(lightBackground);
  expect(darkBackground).toContain(await tokenColor(page, "--dcf-harness-bg-1"));

  // Unknown events are ignored; a strict CSP with no inline script or network.
  const before = await page.getByTestId("status").textContent();
  await emit({ type: "unknown-future-event", value: 42 });
  await expect(page.getByTestId("status")).toHaveText(before ?? "");
  const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).not.toContain("unsafe-inline");
  expect(csp).not.toContain("unsafe-eval");
  expect(await page.evaluate(() => document.querySelectorAll("script:not([src])").length)).toBe(0);
  const inlineHandlers = await page.evaluate(() =>
    Array.from(document.querySelectorAll("*")).flatMap((el) => Array.from(el.attributes).filter((a) => a.name.toLowerCase().startsWith("on")).map((a) => a.name))
  );
  expect(inlineHandlers).toEqual([]);
  for (const url of splash.requests()) expect(url.startsWith(`http://127.0.0.1:${new URL(baseUrl).port}/`)).toBe(true);

  await splash.context.close();
});

test("progress only when preparing", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit } = splash;

  await emit({ type: "start", locale: "en", dark: false, prepares: true });
  await emit({ type: "step", step: "preparing" });
  const progress = page.getByTestId("progress");
  await expect(progress).toBeVisible();
  await expect(progress).toHaveAttribute("role", "progressbar");
  expect((await progress.textContent())?.trim() ?? "").toBe("");
  await expect(page.getByTestId("status")).toBeVisible();

  const track = await progress.boundingBox();
  expect(track).not.toBeNull();
  const statusBox = await page.getByTestId("status").boundingBox();
  expect(statusBox).not.toBeNull();
  if (track && statusBox) {
    expect(track.y).toBeGreaterThanOrEqual(statusBox.y + statusBox.height - 1);
    expect(track.height).toBeLessThanOrEqual(4);
    expect(track.width).toBeGreaterThanOrEqual(120);
  }

  const values = [0.1, 0.35, 0.2, 0.6, 0.6, 0.95, 0.4, 1];
  let previous = 0;
  for (let index = 0; index < values.length; index++) {
    await emit({ type: "progress", value: values[index] });
    const fill = await page.getByTestId("progress-fill").boundingBox();
    const box = await progress.boundingBox();
    expect(fill).not.toBeNull();
    expect(box).not.toBeNull();
    if (fill && box) {
      const ratio = fill.width / box.width;
      expect(ratio).toBeGreaterThanOrEqual(previous - 0.01);
      if (index < values.length - 1) expect(ratio).toBeLessThan(0.999);
      else expect(ratio).toBeGreaterThan(0.99);
      previous = ratio;
    }
  }
  await splash.context.close();

  // Any other start has no bar, even if the shell sends progress.
  const later = await openSplash(browser);
  await later.emit({ type: "start", locale: "en", dark: false, prepares: false });
  await later.emit({ type: "step", step: "server" });
  await later.emit({ type: "progress", value: 0.5 });
  await expect(later.page.getByTestId("progress")).toBeHidden();
  await expect(later.page.getByRole("progressbar")).toHaveCount(0);
  await later.context.close();
});

test("details open and close", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit, calls } = splash;

  await emit({ type: "start", locale: "pt", dark: false, prepares: false });
  await emit({ type: "step", step: "server" });
  await emit({ type: "log", lines: [{ text: "primeira linha", level: "info" }, { text: "segunda linha", level: "info" }] });
  await expect(page.getByTestId("log-box")).toBeHidden();
  expect(await calls()).toEqual([]);

  await page.setViewportSize({ width: 440, height: 500 });
  const toggle = page.getByTestId("details-toggle");
  await expect(toggle).toHaveText(PT.showDetails);
  await toggle.click();
  await expect(page.getByTestId("log-box")).toBeVisible();
  await expect(page.getByTestId("log-lines")).toContainText("primeira linha");
  await expect(page.getByTestId("log-lines")).toContainText("segunda linha");
  await expect(toggle).toHaveText(PT.hideDetails);
  expect(await calls()).toEqual([["setExpanded", true]]);
  await expect(page.getByTestId("log-heading")).toHaveText(PT.logHeading);
  await expect(page.getByTestId("copy")).toHaveText(PT.copy);

  await toggle.click();
  await expect(page.getByTestId("log-box")).toBeHidden();
  await expect(toggle).toHaveText(PT.showDetails);
  expect(await calls()).toEqual([["setExpanded", true], ["setExpanded", false]]);
  await splash.context.close();
});

test("log follows, stops and is bounded", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit } = splash;
  await emit({ type: "start", locale: "en", dark: false, prepares: false });
  await emit({ type: "step", step: "server" });
  await openDetails(splash);

  const many = Array.from({ length: 40 }, (_, i) => ({ text: `line ${i}`, level: "info" as const }));
  await emit({ type: "log", lines: many });
  const atBottom = async () =>
    page.evaluate(() => {
      const el = document.querySelector('[data-testid="log-lines"]') as HTMLElement;
      return el.scrollHeight - el.scrollTop - el.clientHeight;
    });
  expect(await atBottom()).toBeLessThanOrEqual(2);

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="log-lines"]') as HTMLElement;
    el.scrollTop = 0;
    el.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(50);
  await emit({ type: "log", lines: [{ text: "after scroll up", level: "info" }] });
  expect(await page.evaluate(() => (document.querySelector('[data-testid="log-lines"]') as HTMLElement).scrollTop)).toBeLessThanOrEqual(1);

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="log-lines"]') as HTMLElement;
    el.scrollTop = el.scrollHeight;
    el.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(50);
  await emit({ type: "log", lines: [{ text: "back at the end 1", level: "info" }, { text: "back at the end 2", level: "info" }] });
  expect(await atBottom()).toBeLessThanOrEqual(2);

  // More than 2,000 lines: the oldest leave the box.
  const big = Array.from({ length: 2001 }, (_, i) => ({ text: `big ${String(i).padStart(4, "0")}`, level: "info" as const }));
  await emit({ type: "log", lines: big });
  const lines = page.locator('[data-testid="log-lines"] .log-line');
  await expect(lines).toHaveCount(2000);
  expect(await lines.first().textContent()).toBe("big 0001");
  expect(await lines.last().textContent()).toBe("big 2000");

  // HTML in a line is text, never markup.
  const htmlLine = '<img src="x" onerror="window.__xss=1"> <b>not bold</b>';
  await emit({ type: "log", lines: [{ text: htmlLine, level: "info" }] });
  await expect(lines.last()).toHaveText(htmlLine);
  expect(await page.locator('[data-testid="log-lines"] img').count()).toBe(0);
  expect(await page.locator('[data-testid="log-lines"] b').count()).toBe(0);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();

  await splash.context.close();
});

test("failure state and its buttons", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit, calls } = splash;

  await emit({ type: "start", locale: "en", dark: false, prepares: true });
  await emit({ type: "step", step: "preparing" });
  await emit({
    type: "log",
    lines: [
      { text: "first line", level: "info" },
      { text: "download failed", level: "error" },
    ],
  });
  const reason = "The first start needs internet.";
  await emit({ type: "failed", reason });

  await expect(page.getByTestId("status")).toHaveText(reason);
  expect(await textColor(page, '[data-testid="status"]')).toBe(await tokenColor(page, "--dcf-harness-color-text-danger"));
  await expect(page.getByTestId("spinner")).toBeHidden();
  await expect(page.getByTestId("progress")).toBeHidden();
  await expect(page.getByTestId("log-box")).toBeVisible();
  expect(await calls()).toContainEqual(["setExpanded", true]);
  await expect(page.getByTestId("details-toggle")).toHaveText(EN.hideDetails);

  // Try again first, Close beside it.
  const retry = page.getByTestId("retry");
  const closeApp = page.getByTestId("close-app");
  await expect(retry).toBeVisible();
  await expect(retry).toHaveText(EN.tryAgain);
  await expect(closeApp).toBeVisible();
  await expect(closeApp).toHaveText(EN.close);
  const retryFirst = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="retry"]') as Element;
    const b = document.querySelector('[data-testid="close-app"]') as Element;
    return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  expect(retryFirst).toBe(true);

  // Error line: danger colour and a text mark; info line is not an error.
  const errorLine = page.locator('[data-testid="log-lines"] .log-line[data-level="error"]');
  const infoLine = page.locator('[data-testid="log-lines"] .log-line[data-level="info"]');
  await expect(errorLine).toHaveCount(1);
  await expect(errorLine).toContainText(EN.errorPrefix);
  await expect(errorLine).toContainText("download failed");
  expect(await errorLine.evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColor(page, "--dcf-harness-color-text-danger"));
  expect(await infoLine.evaluate((el) => getComputedStyle(el).color)).not.toBe(await tokenColor(page, "--dcf-harness-color-text-danger"));
  await expect(infoLine).toContainText("first line");
  await expect(infoLine).not.toContainText(EN.errorPrefix);

  // Copy asks the shell for the whole log.
  await page.getByTestId("copy").click();
  expect((await calls()).filter((call) => call[0] === "copy")).toHaveLength(1);
  await expect(page.getByTestId("log-lines")).toContainText("first line");
  await expect(page.getByTestId("log-lines")).toContainText("download failed");

  // Close asks to end the app.
  await closeApp.click();
  await page.getByTestId("close-window").click();
  expect((await calls()).filter((call) => call[0] === "close")).toHaveLength(2);

  // Try again twice asks once.
  await page.evaluate(() => {
    const button = document.querySelector('[data-testid="retry"]') as HTMLButtonElement;
    button.click();
    button.click();
  });
  expect((await calls()).filter((call) => call[0] === "retry")).toHaveLength(1);
  await expect(retry).toBeDisabled();

  // A new start clears the failure and the log stays.
  await emit({ type: "start", locale: "en", dark: false, prepares: false });
  await emit({ type: "step", step: "server" });
  await expect(page.getByTestId("spinner")).toBeVisible();
  await expect(page.getByTestId("retry")).toBeHidden();
  await expect(page.getByTestId("status")).toHaveText(EN.steps.server);
  await expect(page.getByTestId("log-lines")).toContainText("first line");
  await expect(retry).toBeEnabled();
  await splash.context.close();
});

test("the log box takes keyboard focus, the toggle says its state and a rejected retry enables again", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit } = splash;
  await emit({ type: "start", locale: "en", dark: false, prepares: false });
  await emit({ type: "step", step: "server" });
  expect(await page.getByTestId("log-lines").getAttribute("tabindex")).toBe("0");
  const toggle = page.getByTestId("details-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await emit({ type: "start", locale: "en", dark: false, prepares: false });
  await emit({ type: "failed", reason: "boom" });
  await page.evaluate(() => {
    (window as any).splashBridge.retry = () => {
      (window as any).__splash.calls.push(["retry"]);
      return Promise.reject(new Error("shell busy"));
    };
  });
  const retry = page.getByTestId("retry");
  await retry.click();
  await expect(retry).toBeEnabled();
  await retry.click();
  expect((await splash.calls()).filter((call) => call[0] === "retry")).toHaveLength(2);
  await splash.context.close();
});

test("keyboard, contrast and motion", async ({ browser }) => {
  // Keyboard reaches every button with a visible focus; the status is announced.
  const keyboard = await openSplash(browser);
  const { page, emit } = keyboard;
  await emit({ type: "start", locale: "en", dark: false, prepares: false });
  await emit({ type: "step", step: "server" });
  const announced = await page.evaluate(() => {
    const status = document.querySelector('[data-testid="status"]') as HTMLElement;
    return { role: status.getAttribute("role"), live: status.getAttribute("aria-live") };
  });
  expect(announced.role).toBe("status");
  expect(announced.live).toBe("polite");

  const focusOutline = async () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return {
        testid: el.getAttribute("data-testid") ?? "",
        outlineStyle: style.outlineStyle,
        outlineWidth: parseFloat(style.outlineWidth),
      };
    });
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    const focused = await focusOutline();
    if (focused.testid) {
      seen.push(focused.testid);
      expect(focused.outlineStyle).not.toBe("none");
      expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);
    }
  }
  expect(seen).toContain("close-window");
  expect(seen).toContain("details-toggle");
  await keyboard.context.close();

  // Failure: Copy, Try again, Close and the details toggle are reached too.
  const failureKeyboard = await openSplash(browser, { viewport: { width: 440, height: 500 } });
  await failureKeyboard.emit({ type: "start", locale: "en", dark: false, prepares: true });
  await failureKeyboard.emit({ type: "step", step: "preparing" });
  await failureKeyboard.emit({ type: "log", lines: [{ text: "failed line", level: "error" }] });
  await failureKeyboard.emit({ type: "failed", reason: "Something failed." });
  const failureSeen: string[] = [];
  for (let i = 0; i < 8; i++) {
    await failureKeyboard.page.keyboard.press("Tab");
    const focused = await failureKeyboard.page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return {
        testid: el.getAttribute("data-testid") ?? "",
        outlineStyle: style.outlineStyle,
        outlineWidth: parseFloat(style.outlineWidth),
      };
    });
    if (focused.testid) {
      failureSeen.push(focused.testid);
      expect(focused.outlineStyle).not.toBe("none");
      expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);
    }
  }
  for (const id of ["close-window", "details-toggle", "copy", "retry", "close-app"]) expect(failureSeen).toContain(id);
  await failureKeyboard.context.close();

  // Contrast: every text is at least 4.5:1 in both themes.
  for (const dark of [false, true]) {
    const themed = await openSplash(browser, { viewport: { width: 440, height: 500 } });
    await themed.emit({ type: "start", locale: "en", dark, prepares: true });
    await themed.emit({ type: "step", step: "node" });
    await openDetails(themed);
    await themed.page.mouse.move(0, 0);
    await themed.emit({
      type: "log",
      lines: [
        { text: "info line", level: "info" },
        { text: "error line", level: "error" },
      ],
    });
    const normalPairs: ContrastPair[] = [
      { name: "name", selector: '[data-testid="name"]', backgroundToken: "--dcf-harness-bg-1" },
      { name: "name", selector: '[data-testid="name"]', backgroundToken: "--dcf-harness-bg" },
      { name: "status", selector: '[data-testid="status"]', backgroundToken: "--dcf-harness-bg-1" },
      { name: "status", selector: '[data-testid="status"]', backgroundToken: "--dcf-harness-bg" },
      { name: "details-toggle", selector: '[data-testid="details-toggle"]', backgroundToken: "--dcf-harness-bg-1" },
      { name: "details-toggle", selector: '[data-testid="details-toggle"]', backgroundToken: "--dcf-harness-bg" },
      { name: "close-window", selector: '[data-testid="close-window"]', backgroundToken: "--dcf-harness-bg-1" },
      { name: "close-window", selector: '[data-testid="close-window"]', backgroundToken: "--dcf-harness-bg" },
      { name: "log-heading", selector: '[data-testid="log-heading"]', backgroundToken: "--dcf-harness-alias-code-bg" },
      { name: "copy", selector: '[data-testid="copy"]', backgroundToken: "--dcf-harness-alias-code-bg" },
      { name: "log-line", selector: '.log-line[data-level="info"]', backgroundToken: "--dcf-harness-alias-code-bg" },
      { name: "log-line-error", selector: '.log-line[data-level="error"]', backgroundToken: "--dcf-harness-alias-code-bg" },
    ];
    const normal = await measureContrast(themed.page, normalPairs);
    for (const row of normal) {
      expect(row.missing, `${row.name} on ${row.backgroundToken}`).toBeFalsy();
      expect(row.ratio, `${row.name} on ${row.backgroundToken} (dark=${dark})`).toBeGreaterThanOrEqual(4.5);
    }
    await themed.emit({ type: "failed", reason: "The first start needs internet." });
    await themed.page.mouse.move(0, 0);
    const failurePairs: ContrastPair[] = [
      { name: "status-failure", selector: '[data-testid="status"]', backgroundToken: "--dcf-harness-bg-1" },
      { name: "status-failure", selector: '[data-testid="status"]', backgroundToken: "--dcf-harness-bg" },
      { name: "retry", selector: '[data-testid="retry"]', backgroundToken: "--dcf-harness-color-primary" },
      { name: "close-app", selector: '[data-testid="close-app"]', backgroundToken: "--dcf-harness-bg-1" },
      { name: "close-app", selector: '[data-testid="close-app"]', backgroundToken: "--dcf-harness-bg" },
    ];
    const failure = await measureContrast(themed.page, failurePairs);
    for (const row of failure) {
      expect(row.missing, `${row.name} on ${row.backgroundToken}`).toBeFalsy();
      expect(row.ratio, `${row.name} on ${row.backgroundToken} (dark=${dark})`).toBeGreaterThanOrEqual(4.5);
    }
    console.log(`contrast dark=${dark} ${JSON.stringify([...normal, ...failure].map((row) => ({ name: row.name, bg: row.backgroundToken, ratio: Number(row.ratio.toFixed(2)) })))}`);
    await themed.context.close();
  }

  // Reduced motion: the spinner does not turn.
  const calm = await openSplash(browser, { reducedMotion: "reduce" });
  await calm.emit({ type: "start", locale: "en", dark: false, prepares: false });
  await calm.emit({ type: "step", step: "server" });
  await expect(calm.page.getByTestId("spinner")).toBeVisible();
  expect(await calm.page.getByTestId("spinner").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await calm.context.close();

  const moving = await openSplash(browser, { reducedMotion: "no-preference" });
  await moving.emit({ type: "start", locale: "en", dark: false, prepares: false });
  await moving.emit({ type: "step", step: "server" });
  expect(await moving.page.getByTestId("spinner").evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
  await moving.context.close();
});
