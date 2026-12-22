// usage: node probe-19.cjs <phase before|after> <outDir>
const R = "/home/demerson/development/pdm/harness";
const { chromium } = require(R + "/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const [,, phase, out] = process.argv;
const WEB = "http://127.0.0.1:4642";
const VIEWS = [["wide", 1440, 900], ["narrow390", 390, 844]];

async function openApp(browser, width, height, mode) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:(4641|4642))/, (r) => r.abort());
  await page.goto(WEB + "/login", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => globalThis.__kb && globalThis.ng && document.querySelector("[ng-version]"),
    null,
    { timeout: 60000 }
  );
  await page.waitForTimeout(1000);
  await page.evaluate((m) => {
    document.body.style.position = "static";
    document.body.style.height = "auto";
    document.body.style.maxHeight = "none";
    document.body.style.overflow = "visible";
    document.documentElement.style.height = "auto";
    document.documentElement.classList.toggle("dcf-palette-dark", m === "dark");
  }, mode);
  return { ctx, page, errors };
}

async function mount(page, name) {
  await page.evaluate((name) => {
    const k = globalThis.__kb;
    const app = ng.getInjector(document.querySelector("[ng-version]")).get(k.a);
    const rootEl = document.querySelector("ngx-harness-root") || document.querySelector("[ng-version]");
    if (rootEl) rootEl.style.display = "none";
    document.querySelector("#probe")?.remove();
    const o = document.createElement("div");
    o.id = "probe";
    o.style.cssText = "min-height:100vh;background:var(--dcf-harness-bg);";
    const h = document.createElement("div");
    o.append(h);
    document.body.append(o);
    const Comp = k.ui[name];
    if (!Comp) throw new Error("component not found " + name);
    const r = k.c(Comp, { environmentInjector: app.injector, hostElement: h });
    app.attachView(r.hostView);
    app.tick();
    window.__probeRef = r;
    window.__probeApp = app;
    return true;
  }, name);
}

const MEASURE = `(selectors) => {
  const lum = (rgb) => {
    const lin = rgb.map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const ctx = cv.getContext("2d", { willReadFrequently: true });
  const px = (cssColor, bg) => {
    ctx.clearRect(0, 0, 1, 1);
    if (bg) { ctx.fillStyle = "rgb(" + bg.join(",") + ")"; ctx.fillRect(0, 0, 1, 1); }
    ctx.fillStyle = cssColor; ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return Number(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(2)); };
  const bodyBg = px(getComputedStyle(document.body).backgroundColor);
  const bgOf = (el) => {
    const chain = [];
    let n = el;
    while (n && n !== document.documentElement) { chain.push(n); n = n.parentElement; }
    let bg = bodyBg;
    for (const node of chain.reverse()) {
      const c = getComputedStyle(node).backgroundColor;
      if (c === "rgba(0, 0, 0, 0)" || c === "transparent") continue;
      bg = px(c, bg);
    }
    return bg;
  };
  const out = [];
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      const s = getComputedStyle(el);
      const bg = s.backgroundColor === "rgba(0, 0, 0, 0)" ? bgOf(el) : bgOf(el);
      const fg = px(s.color, bg);
      out.push({
        sel,
        testid: el.getAttribute("data-testid") || el.closest("[data-testid]")?.getAttribute("data-testid") || "",
        text: (el.textContent || "").trim().slice(0, 24),
        bgRaw: s.backgroundColor,
        fgRaw: s.color,
        bg,
        fg,
        ratio: ratio(fg, bg),
      });
    }
  }
  return out;
}`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const results = {};
  for (const [vp, w, h] of VIEWS) {
    for (const mode of ["light", "dark"]) {
      const key = vp + "-" + mode;
      // Projects page
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode);
        await mount(page, "HarnessProjectsPage");
        await page.waitForSelector('[data-testid^="project-card-"]', { timeout: 30000 }).catch(() => {});
        await page.waitForTimeout(800);
        const marks = await page.evaluate(
          new Function("selectors", "return (" + MEASURE + ")(selectors)"),
          ['[data-testid^="project-card-"] [class~="text-white"], [data-testid^="project-card-"] [class*="place-items-center"]']
        );
        await page.screenshot({ path: path.join(out, `${phase}-bug19-projects-${key}.png`), fullPage: true });
        results[`projects-${key}`] = { marks, errors };
        await ctx.close();
      }
      // Workflow canvas selected node
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode);
        await mount(page, "HarnessWorkflowCanvas");
        await page.evaluate(() => {
          const inst = window.__probeRef.instance;
          inst.doc.set({
            nodes: [
              { id: "n1", kind: "command", label: "Run shell", command: "echo hi" },
              { id: "n2", kind: "llm", label: "Ask model", prompt: "hi" },
            ],
            edges: [{ from: "n1", to: "n2" }],
            entry: "n1",
          });
          inst.selectedNodeId.set("n1");
          window.__probeApp.tick();
        });
        await page.waitForSelector('[data-testid="workflow-node-n1"]', { timeout: 30000 }).catch(() => {});
        await page.waitForTimeout(600);
        const labels = await page.evaluate(
          new Function("selectors", "return (" + MEASURE + ")(selectors)"),
          ['[data-testid="workflow-node-n1"] [data-slot="node-kind"]', '[data-testid="workflow-node-n2"] [data-slot="node-kind"]']
        );
        await page.screenshot({ path: path.join(out, `${phase}-bug19-workflow-${key}.png`), fullPage: false });
        results[`workflow-${key}`] = { labels, errors };
        await ctx.close();
      }
    }
  }
  fs.writeFileSync(path.join(out, `${phase}-bug19.json`), JSON.stringify(results, null, 2));
  await browser.close();
  console.log("done");
})();
