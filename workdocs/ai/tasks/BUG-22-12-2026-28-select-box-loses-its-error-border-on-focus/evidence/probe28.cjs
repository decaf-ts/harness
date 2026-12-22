// usage: node probe28.cjs <phase before|after> <outDir>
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
  await page.waitForTimeout(1200);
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

async function mountPicker(page) {
  return page.evaluate(() => {
    const k = globalThis.__kb;
    const app = ng.getInjector(document.querySelector("[ng-version]")).get(k.a);
    const rootEl = document.querySelector("ngx-harness-root") || document.querySelector("[ng-version]");
    if (rootEl) rootEl.style.display = "none";
    document.querySelector("#probe")?.remove();
    const o = document.createElement("div");
    o.id = "probe";
    o.style.cssText = "min-height:100vh;width:360px;background:var(--dcf-harness-bg);padding:24px";
    const h = document.createElement("div");
    o.append(h);
    document.body.append(o);
    const Comp = k.ui.HarnessWorkspacePickerComponent;
    const r = k.c(Comp, { environmentInjector: app.injector, hostElement: h });
    r.setInput("workspaces", []);
    app.attachView(r.hostView);
    app.tick();
    r.instance.value.set("ghost-workspace");
    app.tick();
    window.__probeRef = r;
    return true;
  });
}

const READ = `() => {
  const combo = document.querySelector('[role="combobox"]');
  if (!combo) throw new Error("no combobox");
  const box = combo.parentElement;
  const cs = getComputedStyle(box);
  const ccs = getComputedStyle(combo);
  return {
    comboClasses: combo.className,
    boxClasses: box.className,
    boxBorder: cs.borderTopColor,
    boxBorderWidth: cs.borderTopWidth,
    comboBorder: ccs.borderTopColor,
    comboBorderWidth: ccs.borderTopWidth,
  };
}`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const results = {};
  for (const [vp, w, h] of VIEWS) {
    for (const mode of ["light", "dark"]) {
      const key = vp + "-" + mode;
      const { ctx, page, errors } = await openApp(browser, w, h, mode);
      await mountPicker(page);
      await page.waitForTimeout(500);
      const rest = await page.evaluate(`(${READ})()`);
      await page.screenshot({ path: path.join(out, `${phase}-bug28-picker-${key}-rest.png`) });
      await page.evaluate(() => document.querySelector('[role="combobox"]').focus());
      await page.waitForTimeout(300);
      const focused = await page.evaluate(`(${READ})()`);
      await page.screenshot({ path: path.join(out, `${phase}-bug28-picker-${key}-focus.png`) });
      results[key] = { rest, focused, errors };
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(out, `${phase}-measurements.json`), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})();
