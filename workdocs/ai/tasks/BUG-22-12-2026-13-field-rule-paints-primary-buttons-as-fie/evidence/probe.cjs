// usage: node probe.cjs <phase before|after> <outDir>
const R="/home/demerson/development/pdm/harness";
const { chromium } = require(R+"/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const [,,phase,out] = process.argv;
const WEB = "http://127.0.0.1:4632";
const VIEWS = [["wide",1440,900],["narrow390",390,844]];

const OLD = '[class~="cursor-pointer"][class~="min-h-9"][class~="border"]';

async function openApp(browser, width, height, mode) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:(4631|4632))/, r => r.abort());
  await page.goto(WEB + "/login", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => globalThis.__kb && globalThis.ng && document.querySelector("[ng-version]"), null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.evaluate(mode => {
    document.body.style.position = "static";
    document.body.style.height = "auto";
    document.body.style.maxHeight = "none";
    document.body.style.overflow = "visible";
    document.documentElement.style.height = "auto";
    document.documentElement.classList.toggle("dcf-palette-dark", mode === "dark");
  }, mode);
  return { ctx, page, errors };
}

async function mount(page, name) {
  await page.evaluate((name) => {
    const k = globalThis.__kb;
    const app = ng.getInjector(document.querySelector("[ng-version]")).get(k.a);
    document.querySelector("ngx-harness-root").style.display = "none";
    document.querySelector("#probe")?.remove();
    const o = document.createElement("div");
    o.id = "probe";
    o.style.cssText = "min-height:100vh;background:var(--dcf-harness-bg);padding:0";
    const h = document.createElement("div");
    o.append(h);
    document.body.append(o);
    const Comp = k.ui[name];
    if (!Comp) throw new Error("component not found " + name);
    const r = k.c(Comp, { environmentInjector: app.injector, hostElement: h });
    app.attachView(r.hostView);
    app.tick();
  }, name);
}

async function setDark(page, mode) {
  await page.evaluate(m => document.documentElement.classList.toggle("dcf-palette-dark", m === "dark"), mode);
  await page.waitForTimeout(350);
}

async function measureMatches(page) {
  return page.evaluate((oldSel) => {
    const info = el => {
      const s = getComputedStyle(el);
      const testId = el.getAttribute("data-testid") || el.closest("[data-testid]")?.getAttribute("data-testid") || "";
      const cls = el.getAttribute("class") || "";
      return {
        tag: el.tagName.toLowerCase(),
        testid: testId,
        classes: cls.split(/\s+/).filter(c => /^(dcf-harness|min-h-9$|border$|cursor-pointer$|bg-|text-|border-)/.test(c)).slice(0, 14).join(" "),
        matchesNotButton: el.matches(oldSel + ':not(button, a)'),
        background: s.backgroundColor,
        color: s.color,
        borderTop: s.borderTopColor,
        borderLeftWidth: s.borderLeftWidth,
      };
    };
    return [...document.querySelectorAll("#probe " + oldSel)].filter(el => el.getClientRects().length).map(info);
  }, OLD);
}

async function measureButton(page, testId) {
  return page.locator(`[data-testid="${testId}"] button`).first().evaluate(el => {
    const s = getComputedStyle(el);
    return {
      background: s.backgroundColor,
      color: s.color,
      borderTop: s.borderTopColor,
      classes: (el.getAttribute("class") || "").split(/\s+/).filter(c => /^(min-h-9|cursor-pointer|border$|bg-|text-white)/.test(c)).join(" "),
    };
  });
}

function selectBoxInfo(el) {
  const s = getComputedStyle(el);
  return { background: s.backgroundColor, borderTop: s.borderTopColor, color: s.color, boxShadow: s.boxShadow };
}

async function readField(page, pickerSel) {
  return page.evaluate((pickerSel) => {
    const root = document.querySelector(pickerSel);
    if (!root) return null;
    const combo = root.querySelector('[role="combobox"]');
    const box = combo ? combo.parentElement : null;
    const s = box ? getComputedStyle(box) : null;
    const c = combo ? getComputedStyle(combo) : null;
    return {
      box: s ? { background: s.backgroundColor, borderTop: s.borderTopColor, boxShadow: s.boxShadow } : null,
      combo: c ? { borderTop: c.borderTopColor, background: c.backgroundColor, ariaInvalid: combo.getAttribute("aria-invalid") } : null,
      invalidHint: Boolean(root.querySelector('[data-testid$="-invalid"]')),
    };
  }, pickerSel);
}

async function selectOption(page, hostTestId, text) {
  const host = page.locator(`[data-testid="${hostTestId}"]`);
  await host.locator('[role="combobox"]').first().click();
  await host.locator('[role="option"]', { hasText: text }).first().click();
  await page.waitForTimeout(400);
}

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
        await page.waitForSelector('[data-testid^="project-card-"]', { timeout: 30000 });
        await page.waitForTimeout(500);
        await setDark(page, mode);
        const r = {
          matches: await measureMatches(page),
          newButton: await measureButton(page, "projects-new"),
          cardEditLinks: await page.locator('[data-testid^="project-edit-"] button').count().then(async n => {
            const out = [];
            for (let i = 0; i < n; i++) {
              const b = page.locator('[data-testid^="project-edit-"] button').nth(i);
              out.push(await b.evaluate(el => { const s = getComputedStyle(el); return { background: s.backgroundColor, color: s.color, borderTop: s.borderTopColor }; }));
            }
            return out;
          }),
        };
        await page.screenshot({ path: path.join(out, `${phase}-projects-${key}.png`), fullPage: true });
        results[`projects-${key}`] = { ...r, errors };
        await ctx.close();
      }

      // Project settings
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode);
        await mount(page, "HarnessProjectSettings");
        await page.waitForSelector('[data-testid="settings-fact-branch"]', { timeout: 30000 });
        await page.waitForTimeout(500);
        await setDark(page, mode);
        const r = {
          matches: await measureMatches(page),
          editButton: await measureButton(page, "settings-edit"),
        };
        await page.screenshot({ path: path.join(out, `${phase}-project-settings-${key}.png`), fullPage: true });

        // Field states on the workspace picker select box (real field on this screen).
        const picker = '[data-testid="settings-workspace-picker"]';
        const fields = {};
        // Normal: Beta Healthy (registered workspace)
        await selectOption(page, "settings-project-select", "Beta Healthy (BETA)");
        await page.locator('[data-testid="settings-edit"] button').first().click();
        await page.waitForSelector('[data-testid="settings-edit-panel"]:not([hidden])');
        await page.waitForTimeout(400);
        fields.normal = await readField(page, picker);
        await page.locator(picker).screenshot({ path: path.join(out, `${phase}-field-normal-${key}.png`) });
        results[`settings-${key}`] = { ...r, fields };
        await ctx.close();
      }

      // Field focused + invalid in same context (needs fresh mount for narrow/dark matrix)
      {
        const { ctx, page, errors } = await openApp(browser, w, h, mode);
        await mount(page, "HarnessProjectSettings");
        await page.waitForSelector('[data-testid="settings-fact-branch"]', { timeout: 30000 });
        await page.waitForTimeout(500);
        await setDark(page, mode);
        const picker = '[data-testid="settings-workspace-picker"]';
        const fields = results[`settings-${key}`].fields;
        // Focused
        await selectOption(page, "settings-project-select", "Beta Healthy (BETA)");
        await page.locator('[data-testid="settings-edit"] button').first().click();
        await page.waitForSelector('[data-testid="settings-edit-panel"]:not([hidden])');
        await page.locator(`${picker} [role="combobox"]`).focus();
        await page.waitForTimeout(350);
        fields.focused = await readField(page, picker);
        await page.locator(picker).screenshot({ path: path.join(out, `${phase}-field-focused-${key}.png`) });
        // Invalid: Alpha Broken references a workspace deleted from the registry
        await page.locator('[data-testid="settings-edit"] button').first().click();
        await page.waitForTimeout(300);
        await selectOption(page, "settings-project-select", "Alpha Broken (ALPHA)");
        await page.locator('[data-testid="settings-edit"] button').first().click();
        await page.waitForSelector('[data-testid="settings-workspace-picker-invalid"]', { timeout: 30000 });
        await page.waitForTimeout(350);
        fields.invalid = await readField(page, picker);
        await page.locator(picker).screenshot({ path: path.join(out, `${phase}-field-invalid-${key}.png`) });
        results[`settings-${key}`].fieldErrors = errors;
        await ctx.close();
      }
    }
  }
  fs.writeFileSync(path.join(out, `${phase}-measurements.json`), JSON.stringify(results, null, 2) + "\n");
  await browser.close();
  for (const [k, v] of Object.entries(results)) {
    const m = v.matches || [];
    console.log(k, "matches:", m.map(x => `${x.tag}${x.testid ? "[" + x.testid + "]" : ""}`).join(", "));
    if (v.newButton) console.log("  projects-new", JSON.stringify(v.newButton));
    if (v.editButton) console.log("  settings-edit", JSON.stringify(v.editButton));
    if (v.fields) console.log("  fields", JSON.stringify(v.fields));
  }
})().catch(e => { console.error(e); process.exit(1); });
