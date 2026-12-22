// usage: node probe-21-15.cjs <phase before|after> <outDir>
const R = "/home/demerson/development/pdm/harness";
const { chromium } = require(R + "/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const [,, phase, out] = process.argv;
const WEB = "http://127.0.0.1:4642";
const WS = fs.readFileSync("/home/demerson/tmp-uiq-FUXEo6/wsid.txt", "utf8").trim();
const SID = fs.readFileSync("/home/demerson/tmp-uiq-FUXEo6/sid.txt", "utf8").trim();
const VIEWS = [["wide", 1440, 900], ["narrow390", 390, 844]];

async function openApp(browser, width, height, mode, url) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:(4641|4642))/, (r) => r.abort());
  if (mode === "dark")
    await page.addInitScript(() => {
      try {
        localStorage.setItem("dcf-dark-mode", "true");
      } catch {}
    });
  await page.goto(WEB + url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => globalThis.ng && document.querySelector("[ng-version]"),
    null,
    { timeout: 60000 }
  );
  await page.waitForTimeout(2500);
  await page.evaluate((m) => {
    if (m === "dark") document.documentElement.classList.add("dcf-palette-dark");
    else document.documentElement.classList.remove("dcf-palette-dark");
  }, mode);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}

async function overflowProbe(page) {
  // ensure sidebar expanded; if collapsed, click pin/expand if present
  const list = page.locator('[data-testid="sessions-list"]');
  return list.evaluate((root) => {
    const rootRect = root.getBoundingClientRect();
    const buttons = [...root.querySelectorAll('[data-testid="sessions-list-overflow"], [data-testid^="sessions-list-group-overflow-"]')];
    const rows = [...root.querySelectorAll('[data-testid^="sessions-list-session-"]')];
    const btn = buttons[0];
    const btnInfo = btn ? (() => {
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { text: btn.textContent.trim(), top: r.top, bottom: r.bottom, hitIsButton: btn.contains(hit), hitTag: hit?.tagName, hitClass: hit?.className, hitAria: hit?.getAttribute?.("aria-label") };
    })() : null;
    const rowRows = rows.map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { top: r.top, bottom: r.bottom, clickable: el.contains(hit) };
    });
    const scrollables = [...root.querySelectorAll("*")].filter((el) => {
      const s = getComputedStyle(el);
      return /auto|scroll/.test(s.overflowY);
    }).map((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { cls: (el.className || "").toString().slice(0, 60), clientHeight: el.clientHeight, scrollHeight: el.scrollHeight, overflowY: s.overflowY, top: r.top, bottom: r.bottom };
    });
    const chain = [];
    let el = root;
    for (let i = 0; i < 6 && el; i++) {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      chain.push({ tag: el.tagName.toLowerCase(), cls: (el.className || "").toString().slice(0, 70), top: r.top, bottom: r.bottom, height: r.height, maxHeight: s.maxHeight, overflow: s.overflowY, minHeight: s.minHeight });
      el = el.parentElement;
    }
    return { rootRect: { top: rootRect.top, bottom: rootRect.bottom, height: rootRect.height }, btn: btnInfo, rows: rowRows, scrollables, chain };
  });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const results = {};
  for (const [vp, w, h] of VIEWS) {
    for (const mode of ["light", "dark"]) {
      const key = vp + "-" + mode;
      // Bug 21: long sessions list
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode, `/workspace/${WS}?sessionId=${SID}`);
        await page.waitForSelector('[data-testid="workspace-chat"]', { timeout: 45000 }).catch(() => {});
        await page.waitForTimeout(1500);
        // expand first group if collapsed / click overflow if present
        const overflow = page.locator('[data-testid="sessions-list-overflow"]').first();
        if (await overflow.count()) {
          await overflow.click({ force: true }).catch(() => {});
          await page.waitForTimeout(600);
        }
        const info = await overflowProbe(page);
        await page.screenshot({ path: path.join(out, `${phase}-bug21-${key}.png`) });
        results[`bug21-${key}`] = { ...info, errors };
        await ctx.close();
      }
      // Bug 15: reload with collapsed sidebar
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode, `/workspace/${WS}?sessionId=${SID}`);
        await page.waitForTimeout(1500);
        const beforeText = await page.evaluate(() => document.body.innerText.includes("Hello live proof") || document.body.innerText.includes("Mock response"));
        // collapse with pin
        const pin = page.locator('[data-testid="root-shell-menu-pin"]').first();
        if (await pin.count()) await pin.click({ force: true }).catch(() => {});
        await page.waitForTimeout(600);
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => globalThis.ng && document.querySelector("[ng-version]"), null, { timeout: 60000 });
        await page.waitForTimeout(2500);
        await page.evaluate((m) => {
          if (m === "dark") document.documentElement.classList.add("dcf-palette-dark");
          else document.documentElement.classList.remove("dcf-palette-dark");
        }, mode);
        const info = await page.evaluate(() => {
          const text = document.body.innerText;
          return {
            url: location.href,
            collapsed: document.querySelector('[data-testid="root-shell-menu-header"]')?.className?.includes("Rail") || !!document.querySelector('[data-testid="root-shell-menu-pin"]')?.closest(".items-center"),
            hasReply: text.includes("Hello live proof") || text.includes("Mock response"),
            hasEmptyPrompt: text.includes("What do you want to work on?"),
            tabs: document.querySelectorAll('[data-testid^="workspace-tab-"]').length,
            textSample: text.slice(0, 300),
          };
        });
        await page.screenshot({ path: path.join(out, `${phase}-bug15-${key}.png`) });
        results[`bug15-${key}`] = { beforeText, ...info, errors };
        await ctx.close();
      }
    }
  }
  fs.writeFileSync(path.join(out, `${phase}-bug21-15.json`), JSON.stringify(results, null, 2));
  await browser.close();
  console.log("done");
})();
