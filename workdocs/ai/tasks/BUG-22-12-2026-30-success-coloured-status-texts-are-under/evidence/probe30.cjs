// usage: node probe30.cjs <phase before|after> <outDir>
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
    { timeout: 90000 }
  );
  await page.waitForTimeout(1500);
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

async function mount(page, name, inputs) {
  return page.evaluate(({ name, inputs }) => {
    const k = globalThis.__kb;
    const app = ng.getInjector(document.querySelector("[ng-version]")).get(k.a);
    const rootEl = document.querySelector("ngx-harness-root") || document.querySelector("[ng-version]");
    if (rootEl) rootEl.style.display = "none";
    document.querySelector("#probe")?.remove();
    const o = document.createElement("div");
    o.id = "probe";
    o.style.cssText = "min-height:100vh;background:var(--dcf-harness-bg);padding:24px;display:flex;flex-direction:column;gap:16px";
    const h = document.createElement("div");
    o.append(h);
    document.body.append(o);
    const Comp = k.ui[name];
    if (!Comp) throw new Error("component not found " + name);
    const r = k.c(Comp, { environmentInjector: app.injector, hostElement: h });
    for (const [key, value] of Object.entries(inputs || {})) r.setInput(key, value);
    app.attachView(r.hostView);
    app.tick();
    window.__probeRef = r;
    return true;
  }, { name, inputs });
}

const MEASURE = `(selector) => {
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
  const el = document.querySelector(selector);
  if (!el) throw new Error("missing " + selector);
  const fg = px(getComputedStyle(el).color, bgOf(el));
  const bg = bgOf(el);
  return { selector, fg, bg, ratio: ratio(fg, bg), text: (el.textContent || "").trim().slice(0, 40) };
}`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const results = {};
  for (const [vp, w, h] of VIEWS) {
    for (const mode of ["light", "dark"]) {
      const key = vp + "-" + mode;
      const { ctx, page, errors } = await openApp(browser, w, h, mode);
      // message with a succeeded tool part
      await mount(page, "DcfChatMessageComponent", {
        role: "assistant",
        content: "",
        parts: [{ kind: "tool", name: "read_file", status: "succeeded", input: { path: "a.txt" }, output: "ok" }],
      });
      await page.waitForTimeout(400);
      const message = await page.evaluate(`(${MEASURE})('[data-slot="tool-status"]')`);
      await page.screenshot({ path: path.join(out, `${phase}-bug30-message-${key}.png`) });
      // approval with status approved
      await mount(page, "DcfChatApprovalComponent", {
        runId: "run-1",
        toolName: "terminal",
        status: "approved",
        payload: { command: "ls" },
      });
      await page.waitForTimeout(400);
      const approval = await page.evaluate(`(${MEASURE})('[data-slot="chip"]')`);
      await page.screenshot({ path: path.join(out, `${phase}-bug30-approval-${key}.png`) });
      // composer with success background
      await mount(page, "DcfChatComposerComponent", { background: "success" });
      await page.waitForTimeout(400);
      const composer = await page.evaluate(`(${MEASURE})('.dcf-chat-composer')`);
      await page.screenshot({ path: path.join(out, `${phase}-bug30-composer-${key}.png`) });
      results[key] = { message, approval, composer, errors };
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(out, `${phase}-measurements.json`), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})();
