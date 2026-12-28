import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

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
  await page.evaluate(() => document.fonts.ready.then(() => true));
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

type Rgb01 = [number, number, number];

type TextTarget = { name: string; selector: string };

/** Decodes an 8-bit non-interlaced RGB/RGBA PNG into a pixel reader. */
function decodePng(buffer: Buffer): { width: number; height: number; at: (x: number, y: number) => Rgb01 } {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i++) if (buffer[i] !== signature[i]) throw new Error("not a PNG");
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error("unsupported PNG");
      colorType = data[9];
      if (colorType !== 2 && colorType !== 6) throw new Error("unsupported PNG colour type");
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      let value = row[x];
      if (filter === 1) value = (value + left) & 0xff;
      else if (filter === 2) value = (value + up) & 0xff;
      else if (filter === 3) value = (value + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) {
        const estimate = left + up - upLeft;
        const pa = Math.abs(estimate - left);
        const pb = Math.abs(estimate - up);
        const pc = Math.abs(estimate - upLeft);
        const predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        value = (value + predictor) & 0xff;
      }
      pixels[y * stride + x] = value;
    }
  }
  return {
    width,
    height,
    at: (x, y) => {
      const i = y * stride + x * channels;
      return [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
    },
  };
}

/** WCAG relative luminance of an sRGB colour. */
function luminance([r, g, b]: Rgb01): number {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio between two sRGB colours. */
function contrastRatio(a: Rgb01, b: Rgb01): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Computes a CSS colour to sRGB channels through the browser canvas (resolves oklch/color-mix). */
async function cssColourToRgb(page: Page, css: string): Promise<Rgb01> {
  return page.evaluate((value) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = "#000000";
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    return [data[0] / 255, data[1] / 255, data[2] / 255] as [number, number, number];
  }, css);
}

/**
 * Measures the contrast of each text against the background it is painted on
 * (the glow included): it hides the text colour, takes a screenshot of the
 * page and compares each text colour with the worst pixel under its text box.
 */
async function measurePaintedContrast(page: Page, targets: TextTarget[]) {
  const fg = [];
  for (const target of targets) {
    const colour = await page.evaluate((sel) => getComputedStyle(document.querySelector(sel) as Element).color, target.selector);
    fg.push(await cssColourToRgb(page, colour));
  }
  const boxes = await page.evaluate((list) => {
    return list.map(({ selector }) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      if (rects.length === 0) {
        const b = el.getBoundingClientRect();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
      }
      const x = Math.min(...rects.map((r) => r.left));
      const y = Math.min(...rects.map((r) => r.top));
      const right = Math.max(...rects.map((r) => r.right));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      return { x, y, width: right - x, height: bottom - y };
    });
  }, targets);
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll(".dcf-splash-card, .dcf-splash-card *"))) {
      (el as HTMLElement).style.color = "transparent";
    }
  });
  await page.mouse.move(0, 0);
  const shot = decodePng(await page.screenshot({ scale: "device" }));
  const cssWidth = await page.evaluate(() => window.innerWidth);
  const scale = shot.width / cssWidth;
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll(".dcf-splash-card, .dcf-splash-card *"))) {
      (el as HTMLElement).style.color = "";
    }
  });
  return targets.map((target, index) => {
    const box = boxes[index];
    const text = fg[index];
    if (!box) return { name: target.name, ratio: 0, fg: text, bg: [0, 0, 0] as Rgb01, missing: true };
    let worst = Number.POSITIVE_INFINITY;
    let worstBg: Rgb01 = [0, 0, 0];
    const x0 = Math.max(0, Math.floor(box.x * scale));
    const y0 = Math.max(0, Math.floor(box.y * scale));
    const x1 = Math.min(shot.width - 1, Math.ceil((box.x + box.width) * scale) - 1);
    const y1 = Math.min(shot.height - 1, Math.ceil((box.y + box.height) * scale) - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const bg = shot.at(x, y);
        const ratio = contrastRatio(text, bg);
        if (ratio < worst) {
          worst = ratio;
          worstBg = bg;
        }
      }
    }
    return { name: target.name, ratio: worst, fg: text, bg: worstBg, missing: false };
  });
}

/**
 * Device rows of the card centre column between the top border and the logo.
 * Each row is the mean of the five pixels around the centre, so the gradient
 * dithering of the browser does not read as a step.
 */
async function centreColumn(page: Page) {
  const logoTop = await page.evaluate(
    () => (document.querySelector('[data-testid="logo"]') as Element).getBoundingClientRect().top
  );
  const shot = decodePng(await page.screenshot({ scale: "device" }));
  const cssWidth = await page.evaluate(() => window.innerWidth);
  const scale = shot.width / cssWidth;
  const x = Math.round(shot.width / 2);
  const rows: { y: number; rgb: number[] }[] = [];
  for (let y = Math.ceil(1 * scale); y < Math.floor(logoTop * scale); y++) {
    const rgb = [0, 0, 0];
    for (let dx = -2; dx <= 2; dx++) {
      const pixel = shot.at(x + dx, y);
      for (let channel = 0; channel < 3; channel++) rgb[channel] += (pixel[channel] * 255) / 5;
    }
    rows.push({ y, rgb: rgb.map((value) => Math.round(value)) });
  }
  return rows;
}

/** Largest per-channel difference between two neighbouring rows. */
function largestRowStep(rows: { y: number; rgb: number[] }[]): { max: number; at: number } {
  let max = 0;
  let at = -1;
  for (let i = 1; i < rows.length; i++) {
    const step = Math.max(...rows[i].rgb.map((value, channel) => Math.abs(value - rows[i - 1].rgb[channel])));
    if (step > max) {
      max = step;
      at = rows[i].y;
    }
  }
  return { max, at };
}

async function openDetails(splash: Splash) {
  await splash.page.setViewportSize({ width: 440, height: 500 });
  await splash.page.getByTestId("details-toggle").click();
}

test("card in two languages on the dark palette", async ({ browser }) => {
  const lightSystem = await openSplash(browser, { darkScheme: false });
  const darkSystem = await openSplash(browser, { darkScheme: true });
  const { page, emit } = lightSystem;

  // The dark class is in the markup: dark from the first paint, before any
  // event, whatever the theme of the system.
  for (const splash of [lightSystem, darkSystem]) {
    const className = await splash.page.evaluate(() => document.documentElement.className);
    expect(className).toContain("dcf-palette-dark");
  }

  // A `dark` field in `start` (absent, false or true) changes nothing: the
  // card has one palette, always dark.
  for (const dark of [undefined, false, true] as const) {
    const start: Record<string, unknown> = { type: "start", locale: "pt", prepares: false };
    if (dark !== undefined) start.dark = dark;
    await emit(start);
    await emit({ type: "step", step: "server" });
    expect(await page.evaluate(() => document.documentElement.classList.contains("dcf-palette-dark"))).toBe(true);
    await expect(page.getByTestId("name")).toHaveText(PT.name);
    await expect(page.getByTestId("status")).toHaveText(PT.steps.server);
    await expect(page.getByTestId("spinner")).toBeVisible();
    await expect(page.getByTestId("details-toggle")).toHaveText(PT.showDetails);
    await expect(page.getByTestId("close-window")).toHaveAccessibleName(PT.close);
    await expect(page.getByTestId("log-box")).toBeHidden();
  }

  // The same dark palette in both system themes, with the dark tokens in effect.
  await darkSystem.emit({ type: "start", locale: "pt", prepares: false });
  await darkSystem.emit({ type: "step", step: "server" });
  const colours = async (splash: Splash) => ({
    name: await textColor(splash.page, '[data-testid="name"]'),
    status: await textColor(splash.page, '[data-testid="status"]'),
    cardBackground: await splash.page.evaluate(
      () => getComputedStyle(document.querySelector('[data-testid="card"]') as Element).backgroundImage
    ),
    pageBackground: await splash.page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--dcf-harness-bg").trim()
    ),
  });
  const lightColours = await colours(lightSystem);
  const darkColours = await colours(darkSystem);
  expect(darkColours).toEqual(lightColours);
  expect(lightColours.name).toBe(await tokenColor(page, "--dcf-harness-card-foreground"));
  expect(lightColours.pageBackground.toLowerCase()).toBe("#18191a");
  expect(lightColours.cardBackground).not.toBe("none");
  expect(lightColours.cardBackground).toContain(await tokenColor(page, "--dcf-harness-bg-1"));
  await darkSystem.context.close();

  // Logo: present, loaded, and the file in dist equals the frontend file.
  const logo = page.getByTestId("logo");
  await expect(logo).toBeVisible();
  const naturalWidth = await logo.evaluate((img) => (img as HTMLImageElement).naturalWidth);
  expect(naturalWidth).toBeGreaterThan(0);
  expect(await readFile(path.join(distDir, "decaf.svg"))).toEqual(await readFile(sourceLogo));

  // The glow dither noise ships with the page: two densities, copied to dist.
  for (const [name, size] of [["glow-noise.png", 128], ["glow-noise@2x.png", 256]] as const) {
    const source = await readFile(path.join(splashDir, name));
    expect(await readFile(path.join(distDir, name))).toEqual(source);
    const decoded = decodePng(source);
    expect(decoded.width).toBe(size);
    expect(decoded.height).toBe(size);
  }

  // Tokens: dist tokens equal the source file, the page takes colours from
  // them, and the stylesheet carries no literal colour and no px radius.
  expect(await readFile(path.join(distDir, "tokens.css"))).toEqual(await readFile(sourceTokens));
  const css = await readFile(path.join(splashDir, "splash.css"), "utf8");
  expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  expect(css).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\s*\(/);
  expect(css).not.toContain("prefers-color-scheme");
  const radii = css.match(/border-radius:\s*[^;]+/g) ?? [];
  expect(radii.length).toBeGreaterThanOrEqual(8);
  for (const value of radii) {
    expect(value).toMatch(/^border-radius:\s*(?:var\(--dcf-harness-radius-[a-z]+\)|50%)$/);
  }

  // Approved look: glow of the brand token behind the brand block (still, no
  // shadow on the logo), kit corners and borders, only the spinner in the
  // brand colour, the bar in the primary (white) token.
  const look = await page.evaluate(() => {
    const token = (name: string) => {
      const probe = document.createElement("span");
      probe.style.borderRadius = `var(${name})`;
      probe.style.color = `var(${name})`;
      probe.style.backgroundColor = `var(${name})`;
      document.body.appendChild(probe);
      const computed = getComputedStyle(probe);
      const out = { radius: computed.borderRadius, color: computed.color, bg: computed.backgroundColor };
      probe.remove();
      return out;
    };
    const style = (selector: string) => {
      const computed = getComputedStyle(document.querySelector(selector) as Element);
      return {
        borderRadius: computed.borderRadius,
        borderTopColor: computed.borderTopColor,
        backgroundColor: computed.backgroundColor,
        isolation: computed.isolation,
        position: computed.position,
      };
    };
    const brand = document.querySelector(".dcf-splash-brand") as Element;
    const glow = getComputedStyle(brand, "::before");
    const logoStyle = getComputedStyle(document.querySelector('[data-testid="logo"]') as Element);
    return {
      tokens: {
        radiusXl: token("--dcf-harness-radius-xl").radius,
        radiusLg: token("--dcf-harness-radius-lg").radius,
        radiusSm: token("--dcf-harness-radius-sm").radius,
        border: token("--dcf-harness-color-border").color,
        brand: token("--dcf-harness-color-brand-primary").color,
        primary: token("--dcf-harness-color-primary").color,
        bg2: token("--dcf-harness-bg-2").color,
      },
      card: style('[data-testid="card"]'),
      closeWindow: style('[data-testid="close-window"]'),
      retry: style('[data-testid="retry"]'),
      closeApp: style('[data-testid="close-app"]'),
      link: style('[data-testid="details-toggle"]'),
      logBox: style('[data-testid="log-box"]'),
      copy: style('[data-testid="copy"]'),
      spinner: style('[data-testid="spinner"]'),
      progress: style('[data-testid="progress"]'),
      progressFill: style('[data-testid="progress-fill"]'),
      brand: style(".dcf-splash-brand"),
      glow: {
        content: glow.content,
        position: glow.position,
        top: glow.top,
        height: glow.height,
        zIndex: glow.zIndex,
        pointerEvents: glow.pointerEvents,
        backgroundImage: glow.backgroundImage,
        animationName: glow.animationName,
      },
      logo: { filter: logoStyle.filter, boxShadow: logoStyle.boxShadow, textShadow: logoStyle.textShadow },
    };
  });
  expect(look.card.borderRadius).toBe(look.tokens.radiusXl);
  expect(look.card.borderTopColor).toBe(look.tokens.border);
  expect(look.card.isolation).toBe("isolate");
  for (const entry of [look.closeWindow, look.retry, look.closeApp, look.link, look.logBox]) {
    expect(entry.borderRadius).toBe(look.tokens.radiusLg);
  }
  expect(look.copy.borderRadius).toBe(look.tokens.radiusSm);
  expect(look.progress.borderRadius).toBe(look.tokens.radiusSm);
  expect(look.progress.backgroundColor).toBe(look.tokens.bg2);
  expect(look.progressFill.backgroundColor).toBe(look.tokens.primary);
  expect(look.progressFill.backgroundColor).not.toBe(look.tokens.brand);
  expect(look.spinner.borderRadius).toBe("50%");
  expect(look.spinner.borderTopColor).toBe(look.tokens.brand);
  expect(look.brand.position).toBe("relative");
  expect(look.brand.isolation).toBe("isolate");
  expect(look.glow.content).toBe('""');
  expect(look.glow.position).toBe("absolute");
  expect(look.glow.top).toBe("-140px");
  expect(look.glow.height).toBe("400px");
  expect(look.glow.zIndex).toBe("-1");
  expect(look.glow.pointerEvents).toBe("none");
  expect(look.glow.animationName).toBe("none");
  expect(look.glow.backgroundImage).toContain("52% 49.5% at 50% 50.5%");
  expect(look.glow.backgroundImage).toContain("76%");
  expect(look.glow.backgroundImage).toContain("80% 67.5% at 50% 53.5%");
  expect(look.glow.backgroundImage).toContain("82%");
  expect(look.glow.backgroundImage).toContain("0.16");
  expect(look.glow.backgroundImage).toContain("0.06");
  expect(look.glow.backgroundImage).toContain("glow-noise");
  expect(look.glow.backgroundImage).toMatch(/glow-noise(?:@2x)?\.png/);
  expect(look.glow.backgroundImage.match(/radial-gradient\(/g)?.length).toBe(2);
  expect(look.logo.filter).toBe("none");
  expect(look.logo.boxShadow).toBe("none");
  expect(look.logo.textShadow).toBe("none");

  // Every step has its text in both languages.
  for (const step of ["preparing", "node", "packages", "server", "opening"] as const) {
    await emit({ type: "start", locale: "pt", prepares: false });
    await emit({ type: "step", step });
    await expect(page.getByTestId("status")).toHaveText(PT.steps[step]);
    await emit({ type: "start", locale: "en", prepares: false });
    await emit({ type: "step", step });
    await expect(page.getByTestId("status")).toHaveText(EN.steps[step]);
  }
  const ptTexts = Object.values(PT.steps);
  const enTexts = Object.values(EN.steps);
  expect(new Set(ptTexts).size).toBe(5);
  expect(new Set(enTexts).size).toBe(5);
  for (const text of [...ptTexts, ...enTexts]) expect(text.trim().length).toBeGreaterThan(0);

  await emit({ type: "start", locale: "pt", prepares: false });
  await expect(page.getByTestId("details-toggle")).toHaveText(PT.showDetails);
  await expect(page.getByTestId("close-window")).toHaveAccessibleName(PT.close);
  await emit({ type: "start", locale: "en", prepares: false });
  await expect(page.getByTestId("details-toggle")).toHaveText(EN.showDetails);
  await expect(page.getByTestId("close-window")).toHaveAccessibleName(EN.close);
  await expect(page.getByTestId("name")).toHaveText(EN.name);

  // Unknown events are ignored; a strict CSP with no inline script or network.
  await emit({ type: "step", step: "server" });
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
  for (const url of lightSystem.requests()) expect(url.startsWith(`http://127.0.0.1:${new URL(baseUrl).port}/`)).toBe(true);

  await lightSystem.context.close();
});

test("progress only when preparing", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit } = splash;

  await emit({ type: "start", locale: "en", prepares: true });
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
  await later.emit({ type: "start", locale: "en", prepares: false });
  await later.emit({ type: "step", step: "server" });
  await later.emit({ type: "progress", value: 0.5 });
  await expect(later.page.getByTestId("progress")).toBeHidden();
  await expect(later.page.getByRole("progressbar")).toHaveCount(0);
  await later.context.close();
});

test("details open and close", async ({ browser }) => {
  const splash = await openSplash(browser);
  const { page, emit, calls } = splash;

  await emit({ type: "start", locale: "pt", prepares: false });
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
  await emit({ type: "start", locale: "en", prepares: false });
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

  await emit({ type: "start", locale: "en", prepares: true });
  await emit({ type: "step", step: "preparing" });
  const brandBefore = await page.evaluate(() => (document.querySelector(".dcf-splash-brand") as Element).getBoundingClientRect().y);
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
  // The logo moves up in the failure state and the glow, a pseudo-element of
  // the brand block, follows it.
  const brand = await page.evaluate(() => {
    const el = document.querySelector(".dcf-splash-brand") as Element;
    const rect = el.getBoundingClientRect();
    const glow = getComputedStyle(el, "::before");
    return { y: rect.y, position: glow.position, zIndex: glow.zIndex };
  });
  expect(brand.y).toBeLessThan(brandBefore);
  expect(brand.position).toBe("absolute");
  expect(brand.zIndex).toBe("-1");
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
  await emit({ type: "start", locale: "en", prepares: false });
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
  await emit({ type: "start", locale: "en", prepares: false });
  await emit({ type: "step", step: "server" });
  expect(await page.getByTestId("log-lines").getAttribute("tabindex")).toBe("0");
  const toggle = page.getByTestId("details-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await emit({ type: "start", locale: "en", prepares: false });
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

test("glow has no hard edge under the card top", async ({ browser }) => {
  // The glow box reaches past the card top: from the border down to the logo
  // the background changes smoothly in every state (no bar, bar, details open,
  // failure).
  const cases: {
    name: string;
    viewport?: { width: number; height: number };
    setup: (splash: Splash) => Promise<void>;
  }[] = [
    {
      name: "no bar",
      setup: async (splash) => {
        await splash.emit({ type: "start", locale: "en", prepares: false });
        await splash.emit({ type: "step", step: "server" });
      },
    },
    {
      name: "bar",
      setup: async (splash) => {
        await splash.emit({ type: "start", locale: "en", prepares: true });
        await splash.emit({ type: "step", step: "packages" });
        await splash.emit({ type: "progress", value: 0.62 });
      },
    },
    {
      name: "details open",
      viewport: { width: 440, height: 500 },
      setup: async (splash) => {
        await splash.emit({ type: "start", locale: "en", prepares: false });
        await splash.emit({ type: "step", step: "server" });
        await splash.emit({ type: "log", lines: [{ text: "line", level: "info" }] });
        await openDetails(splash);
      },
    },
    {
      name: "failure",
      viewport: { width: 440, height: 500 },
      setup: async (splash) => {
        await splash.emit({ type: "start", locale: "en", prepares: true });
        await splash.emit({ type: "log", lines: [{ text: "failed line", level: "error" }] });
        await splash.emit({ type: "failed", reason: "Something failed." });
      },
    },
  ];
  for (const entry of cases) {
    const splash = await openSplash(browser, { viewport: entry.viewport });
    await entry.setup(splash);
    await splash.page.waitForTimeout(80);
    const rows = await centreColumn(splash.page);
    expect(rows.length, entry.name).toBeGreaterThan(6);
    const step = largestRowStep(rows);
    expect(step.max, `${entry.name}: largest neighbouring row step ${step.max} at device row ${step.at}`).toBeLessThanOrEqual(2);
    await splash.context.close();
  }
});

test("keyboard, contrast and motion", async ({ browser }) => {
  // Keyboard reaches every button with a visible focus; the status is announced.
  const keyboard = await openSplash(browser);
  const { page, emit } = keyboard;
  await emit({ type: "start", locale: "en", prepares: false });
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
  await failureKeyboard.emit({ type: "start", locale: "en", prepares: true });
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

  // Contrast: every text is at least 4.5:1 over the background it is painted
  // on (the brand glow included), the same dark palette in both system themes.
  const printed: Record<string, number>[] = [];
  for (const darkScheme of [false, true]) {
    const loading = await openSplash(browser, { darkScheme });
    await loading.emit({ type: "start", locale: "en", prepares: true });
    await loading.emit({ type: "step", step: "packages" });
    await loading.emit({ type: "progress", value: 0.62 });
    const loadingRows = await measurePaintedContrast(loading.page, [
      { name: "name", selector: '[data-testid="name"]' },
      { name: "status", selector: '[data-testid="status"]' },
      { name: "details-toggle", selector: '[data-testid="details-toggle"]' },
      { name: "close-window", selector: '[data-testid="close-window"]' },
    ]);
    for (const row of loadingRows) {
      expect(row.missing, `${row.name} (darkScheme=${darkScheme})`).toBeFalsy();
      expect(row.ratio, `${row.name} (darkScheme=${darkScheme})`).toBeGreaterThanOrEqual(4.5);
    }
    printed.push(Object.fromEntries(loadingRows.map((row) => [row.name, Number(row.ratio.toFixed(2))])));
    await loading.context.close();

    const failed = await openSplash(browser, { darkScheme, viewport: { width: 440, height: 500 } });
    await failed.emit({ type: "start", locale: "en", prepares: true });
    await failed.emit({ type: "step", step: "node" });
    await failed.emit({
      type: "log",
      lines: [
        { text: "info line", level: "info" },
        { text: "error line", level: "error" },
      ],
    });
    await failed.emit({ type: "failed", reason: "The first start needs internet." });
    const failureRows = await measurePaintedContrast(failed.page, [
      { name: "status-failure", selector: '[data-testid="status"]' },
      { name: "details-toggle-failure", selector: '[data-testid="details-toggle"]' },
      { name: "retry", selector: '[data-testid="retry"]' },
      { name: "close-app", selector: '[data-testid="close-app"]' },
      { name: "close-window-failure", selector: '[data-testid="close-window"]' },
      { name: "log-heading", selector: '[data-testid="log-heading"]' },
      { name: "copy", selector: '[data-testid="copy"]' },
      { name: "log-line", selector: '.log-line[data-level="info"]' },
      { name: "log-line-error", selector: '.log-line[data-level="error"]' },
    ]);
    for (const row of failureRows) {
      expect(row.missing, `${row.name} (darkScheme=${darkScheme})`).toBeFalsy();
      expect(row.ratio, `${row.name} (darkScheme=${darkScheme})`).toBeGreaterThanOrEqual(4.5);
    }
    printed.push(Object.fromEntries(failureRows.map((row) => [row.name, Number(row.ratio.toFixed(2))])));
    await failed.context.close();
  }
  expect(printed).toHaveLength(4);
  expect(printed[2]).toEqual(printed[0]);
  expect(printed[3]).toEqual(printed[1]);
  console.log(`contrast ${JSON.stringify(printed)}`);

  // Reduced motion: the spinner does not turn.
  const calm = await openSplash(browser, { reducedMotion: "reduce" });
  await calm.emit({ type: "start", locale: "en", prepares: false });
  await calm.emit({ type: "step", step: "server" });
  await expect(calm.page.getByTestId("spinner")).toBeVisible();
  expect(await calm.page.getByTestId("spinner").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await calm.context.close();

  const moving = await openSplash(browser, { reducedMotion: "no-preference" });
  await moving.emit({ type: "start", locale: "en", prepares: false });
  await moving.emit({ type: "step", step: "server" });
  expect(await moving.page.getByTestId("spinner").evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
  await moving.context.close();
});
