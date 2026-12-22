// usage: node probe-14.cjs <phase before|after> <outDir>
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

async function mount(page, name, inputs) {
  return page.evaluate(({ name, inputs }) => {
    const k = globalThis.__kb;
    const app = ng.getInjector(document.querySelector("[ng-version]")).get(k.a);
    const rootEl = document.querySelector("ngx-harness-root") || document.querySelector("[ng-version]");
    if (rootEl) rootEl.style.display = "none";
    document.querySelector("#probe")?.remove();
    const o = document.createElement("div");
    o.id = "probe";
    o.style.cssText = "min-height:100vh;background:var(--dcf-harness-bg);padding:24px;display:flex;align-items:center;justify-content:center";
    const h = document.createElement("div");
    o.append(h);
    document.body.append(o);
    const Comp = k.ui[name];
    if (!Comp) throw new Error("component not found " + name);
    const r = k.c(Comp, { environmentInjector: app.injector, hostElement: h });
    for (const [key, value] of Object.entries(inputs || {})) {
      if (key === "inputFn") continue;
      r.setInput(key, value);
    }
    app.attachView(r.hostView);
    app.tick();
    window.__probeRef = r;
    return true;
  }, { name, inputs });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const results = {};
  for (const [vp, w, h] of VIEWS) {
    for (const mode of ["light", "dark"]) {
      const key = vp + "-" + mode;
      // Palette focus restore
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode);
        await mount(page, "HarnessCommandPaletteComponent", {
          commands: [
            { id: "open-workspace", label: "Open workspace", category: "navigation" },
            { id: "new-chat", label: "New chat", category: "action" },
            { id: "settings", label: "Open settings", category: "settings" },
          ],
        });
        await page.evaluate(() => {
          const btn = document.createElement("button");
          btn.id = "opener";
          btn.textContent = "Open palette";
          btn.style.cssText = "position:fixed;top:8px;left:8px;z-index:9999";
          document.body.append(btn);
          btn.focus();
          window.__probeRef.setInput("open", true);
          ng.getInjector(document.querySelector("[ng-version]")).get(globalThis.__kb.a).tick();
        });
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(out, `${phase}-bug14-palette-${key}.png`) });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        const afterEsc = await page.evaluate(() => ({
          activeIsOpener: document.activeElement?.id === "opener",
          activeTag: document.activeElement?.tagName,
          open: window.__probeRef.instance.open(),
        }));
        // reopen and choose a command
        await page.evaluate(() => {
          document.getElementById("opener").focus();
          window.__probeRef.setInput("open", true);
          ng.getInjector(document.querySelector("[ng-version]")).get(globalThis.__kb.a).tick();
        });
        await page.waitForTimeout(300);
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(300);
        const afterSelect = await page.evaluate(() => ({
          activeIsOpener: document.activeElement?.id === "opener",
          activeTag: document.activeElement?.tagName,
          open: window.__probeRef.instance.open(),
        }));
        results[`palette-${key}`] = { afterEsc, afterSelect, errors };
        await ctx.close();
      }
      // Message actions overflow Escape
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode);
        await mount(page, "DcfChatMessageActionsComponent", {
          role: "user",
          messageId: "m-1",
          copyText: "hello",
          messageActions: [
            { id: "rewind", label: "Rewind", data: { action: "rewind", roles: ["user"], destructive: true } },
            { id: "quote", label: "Quote", data: { action: "quote", roles: ["user"] } },
          ],
        });
        await page.evaluate(() => {
          const btn = document.querySelector("#probe button[data-action='more']");
          btn.click();
          ng.getInjector(document.querySelector("[ng-version]")).get(globalThis.__kb.a).tick();
          btn.focus();
        });
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(out, `${phase}-bug14-message-menu-${key}.png`) });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        const afterEsc = await page.evaluate(() => ({
          menuOpen: window.__probeRef.instance.menuOpen(),
          menuRendered: !!document.querySelector('[data-testid="chat-message-actions-menu"]'),
          activeIsTrigger: document.activeElement?.getAttribute?.("data-action") === "more",
        }));
        results[`messages-${key}`] = { afterEsc, errors };
        await ctx.close();
      }
    }
  }
  fs.writeFileSync(path.join(out, `${phase}-bug14.json`), JSON.stringify(results, null, 2));
  await browser.close();
  console.log("done");
})();
