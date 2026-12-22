// Live scenario driver (AFTER): real Angular app against the scratch harness server
// with the OpenAI-compatible stub model. Usage: node live-after.cjs <api> <web> <workspaceId> <evidenceDir>
const { chromium } = require("/home/demerson/development/pdm/harness/node_modules/playwright");
const fs = require("node:fs");
const path = require("node:path");
const [API, WEB, WS, EVID] = process.argv.slice(2);
const results = {};
const errors = [];
const failedUrls = new Set();
const note = (key, value) => {
  results[key] = value;
  console.log(key, JSON.stringify(value));
};
const ignoreError = (text) =>
  /Failed to load resource: the server responded with a status of 404/.test(text) ||
  /terminal\/interactions/.test(text) ||
  /open-with\/apps/.test(text) ||
  /providers\/default/.test(text) ||
  /sessions\/agent-chat-.*404/.test(text);

async function newPage(browser, { width, height, dark, recordErrors = errors }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? "dark" : "light",
  });
  await ctx.addInitScript(
    ({ api, darkMode }) => {
      globalThis.HARNESS_API_BASE_URL = api;
      try {
        localStorage.setItem("dcf-color-scheme", darkMode ? "dark" : "light");
      } catch {}
    },
    { api: API, darkMode: !!dark }
  );
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text().split("\n")[0];
    if (!ignoreError(text)) recordErrors.push(text.slice(0, 240));
  });
  page.on("pageerror", (e) => recordErrors.push("PAGEERROR " + String(e).split("\n")[0].slice(0, 240)));
  page.on("response", (r) => {
    if (r.status() >= 400) failedUrls.add(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return { ctx, page };
}

async function openWorkspace(page, sessionId) {
  await page.goto(`${WEB}/workspace/${WS}${sessionId ? `?sessionId=${sessionId}` : ""}`);
  await page.locator('[data-testid="workspace-composer"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(2000);
}

async function send(page, text, waitText) {
  const box = page
    .locator('[data-testid="workspace-composer"] textarea, [data-testid="workspace-composer"] [contenteditable=true]')
    .first();
  await box.click();
  await box.fill(text);
  await page.keyboard.press("Enter");
  if (waitText) {
    await page.getByText(waitText).first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(900);
  }
}

const shot = async (page, name) => {
  const file = path.join(EVID, name);
  await page.screenshot({ path: file });
  return file;
};

async function sessionIdOf(page) {
  return new URL(page.url()).searchParams.get("sessionId");
}

async function isDark(page) {
  return page.evaluate(() => document.documentElement.classList.contains("dcf-palette-dark"));
}

async function closeRight(page) {
  if ((await page.locator('[data-testid="root-shell"]').getAttribute("data-right")) === "closed") return;
  const toggle = page
    .locator('[data-testid="root-shell-top-right-toggle"] button, [data-testid="root-shell-right-toggle"] button')
    .first();
  if ((await toggle.count()) > 0) {
    await toggle.click();
    await page.waitForTimeout(500);
  } else {
    // Workspace pages without the header toggle: use the shell shortcut Ctrl+Shift+] only toggles
    // expand; fall back to the region menu is not a close. Report if no toggle exists.
    throw new Error("no right toggle found");
  }
  await page.waitForFunction(
    () => document.querySelector('[data-testid="root-shell"]')?.getAttribute("data-right") === "closed",
    null,
    { timeout: 5000 }
  );
}

(async () => {
  const browser = await chromium.launch();

  // ---------- main wide, light flow ----------
  const { ctx, page } = await newPage(browser, { width: 1440, height: 900, dark: false });
  await openWorkspace(page);
  const rightBefore = await page.locator('[data-testid="root-shell"]').getAttribute("data-right");
  note("rightPanelInitial", rightBefore);

  // Step 1 + 2: hello -> skill tool call -> collapsed row with review-pr outside folded tools.
  await send(page, "hello", "Skill review-pr loaded. Follow its checklist.");
  const row = page.locator('[data-testid="chat-skill-row"]').first();
  await row.waitFor({ timeout: 15000 });
  note("step1.skillRow", {
    count: await page.locator('[data-testid="chat-skill-row"]').count(),
    state: await row.getAttribute("data-state"),
    label: (await row.locator('[data-slot="label"]').innerText()).trim(),
    name: (await row.locator('[data-slot="name"]').innerText()).trim(),
    outsideToolGroup: (await page.locator('[data-slot="tool-group"] [data-testid="chat-skill-row"]').count()) === 0,
    toolGroups: await page.locator('[data-slot="tool-group"]').count(),
  });
  await shot(page, "after-skill-row-collapsed-wide-light.png");

  // Collapsed -> mouse expand -> keyboard Enter/Space.
  const trigger = row.locator('ngx-decaf-button[data-action="trigger"] button');
  await trigger.click();
  await row.locator('[data-slot="instructions"]').waitFor({ timeout: 5000 });
  const card = row.locator('[data-slot="instructions"]');
  const body = row.locator('[data-slot="body"]');
  const expandedInfo = {
    header: (await card.locator('[data-slot="instructions-header"]').innerText()).trim(),
    ariaExpanded: await trigger.getAttribute("aria-expanded"),
    bodyLines: (await body.innerText()).split("\n").length,
    scrolls: await body.evaluate((el) => el.scrollHeight > el.clientHeight),
    outputExact: (await body.innerText()).startsWith("Resources for the skill") || (await body.innerText()).includes("# Review PR"),
    textSample: (await body.innerText()).slice(0, 120),
  };
  note("step2.expanded", expandedInfo);
  await shot(page, "after-skill-row-expanded-wide-light.png");
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  const afterEnter = await trigger.getAttribute("aria-expanded");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const afterSpace = await trigger.getAttribute("aria-expanded");
  note("step2.keyboard", { afterEnter, afterSpace });
  const instructionsVisibleAgain = await row.locator('[data-slot="instructions"]').isVisible();
  note("step2.keyboardExpandedVisible", instructionsVisibleAgain);

  // Step 3: /review-pr now -> chip + one user bubble.
  await send(page, "/review-pr now", "Using the review-pr instructions.");
  const chip = page
    .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
    .last();
  await chip.waitFor({ timeout: 10000 });
  const chipInfo = {
    chipCount: await page
      .locator('[data-testid="workspace-chat"] [data-slot="chip"][data-reference-kind="skill"]')
      .count(),
    interactiveChip: (await chip.count()) > 0,
    ariaLabel: await chip.locator("button").getAttribute("aria-label"),
    text: (await chip.innerText()).trim(),
    userBubblesWithReviewPr: await page
      .locator('[data-testid="workspace-chat"] article[data-role="user"]')
      .filter({ hasText: "/review-pr" })
      .count(),
  };
  note("step3.chip", chipInfo);
  await shot(page, "after-name-chip-wide-light.png");

  // Step 4: close right region, click chip -> opens preview.
  await closeRight(page);
  note("step4.rightClosedBeforeClick", await page.locator('[data-testid="root-shell"]').getAttribute("data-right"));
  await chip.locator("button").click();
  await page.locator("ngx-decaf-harness-skill-source-preview").waitFor({ timeout: 10000 });
  await page
    .locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block")
    .waitFor({ timeout: 10000 });
  const previewText = await page
    .locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block")
    .innerText();
  note("step4.preview", {
    rightAfterClick: await page.locator('[data-testid="root-shell"]').getAttribute("data-right"),
    hasFrontmatter: previewText.includes("name: review-pr"),
    hasBody: previewText.includes("# Review PR"),
    title: (await page.locator("ngx-decaf-harness-skill-source-preview [data-slot='title']").innerText()).trim(),
    textSample: previewText.slice(0, 120),
  });
  await shot(page, "after-preview-text-wide-light.png");

  // Keyboard only: close the tab, close the right region, focus the chip and press Enter.
  const closeTab = page.locator('[data-testid="harness-right-panel-tab-close"]').first();
  await closeTab.click();
  await page.waitForTimeout(400);
  await closeRight(page);
  await chip.locator("button").focus();
  await page.keyboard.press("Enter");
  await page.locator("ngx-decaf-harness-skill-source-preview").waitFor({ timeout: 10000 });
  await page
    .locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block")
    .waitFor({ timeout: 10000 });
  note("step4.keyboard", {
    rightAfterKeyboard: await page.locator('[data-testid="root-shell"]').getAttribute("data-right"),
    previewVisible: await page.locator("ngx-decaf-harness-skill-source-preview").isVisible(),
    focusedIsChip: await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? null),
  });
  await shot(page, "after-preview-keyboard-focus-wide-light.png");

  // Clicking another chip while the tab is open changes its text (use /only-user).
  await send(page, "/only-user", "Using the only-user instructions.");
  const onlyUserChip = page
    .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
    .filter({ hasText: "/only-user" })
    .last();
  const onlyUserIsButton = (await onlyUserChip.count()) > 0;
  let switchedText = null;
  if (onlyUserIsButton) {
    await onlyUserChip.locator("button").click();
    await page.waitForTimeout(1200);
    const text = await page
      .locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block")
      .innerText();
    switchedText = text.includes("# Only user") ? "only-user" : text.slice(0, 80);
  }
  note("step4.anotherChip", { onlyUserIsButton, switchedText });

  // Step 5: /nope -> plain label chip and no skill block.
  await send(page, "/nope", "Model reply: /nope");
  const nopeChip = page
    .locator('[data-testid="workspace-chat"] [data-slot="chip"][data-reference-kind="skill"]')
    .filter({ hasText: "/nope" })
    .last();
  note("step5.nope", {
    chipCount: await nopeChip.count(),
    tag: await nopeChip.evaluate((el) => el.tagName),
    isButton: (await nopeChip.locator("button").count()) > 0,
    text: (await nopeChip.innerText()).trim(),
  });
  const sessionId = await sessionIdOf(page);
  note("session", { url: page.url(), sessionId });
  await shot(page, "after-name-nope-wide-light.png");

  // ---------- dark mode on the same session ----------
  const dark = await newPage(browser, { width: 1440, height: 900, dark: true });
  await openWorkspace(dark.page, sessionId);
  await dark.page.locator("[data-testid='chat-skill-row']").first().waitFor({ timeout: 15000 });
  note("dark.applied", await isDark(dark.page));
  await shot(dark.page, "after-transcript-wide-dark.png");
  const darkRow = dark.page.locator("[data-testid='chat-skill-row']").first();
  await darkRow.locator('ngx-decaf-button[data-action="trigger"] button').click();
  await darkRow.locator('[data-slot="instructions"]').waitFor({ timeout: 5000 });
  await shot(dark.page, "after-skill-row-expanded-wide-dark.png");
  const darkChip = dark.page
    .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
    .filter({ hasText: "/review-pr" })
    .first();
  await closeRight(dark.page);
  await darkChip.locator("button").click();
  await dark.page.locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block").waitFor({ timeout: 10000 });
  await shot(dark.page, "after-preview-text-wide-dark.png");
  await dark.ctx.close();

  // ---------- running and failed row states (wide, light) ----------
  const states = await newPage(browser, { width: 1440, height: 900, dark: false });
  await openWorkspace(states.page);
  await send(states.page, "slow-skill please");
  const slowRow = states.page.locator("[data-testid='chat-skill-row'][data-state='running']").last();
  await slowRow.waitFor({ timeout: 8000 });
  const slowState = await slowRow.getAttribute("data-state");
  note("rowRunning.state", {
    state: slowState,
    runningAttr: await slowRow.locator('[data-slot="name"]').getAttribute("data-running"),
  });
  await shot(states.page, "after-skill-row-running-wide-light.png");
  await states.page.getByText("Skill review-pr loaded. Follow its checklist.").last().waitFor({ timeout: 30000 });
  await states.page.waitForTimeout(600);
  await send(states.page, "fail-skill please");
  const failedRow = states.page.locator("[data-testid='chat-skill-row'][data-state='error']").last();
  await failedRow.waitFor({ timeout: 20000 });
  await states.page.waitForTimeout(500);
  note("rowFailed", {
    state: await failedRow.getAttribute("data-state"),
    name: (await failedRow.locator('[data-slot="name"]').innerText()).trim(),
    status: (await failedRow.locator('[data-slot="status"]').innerText().catch(() => "")).trim(),
    errorAttr: await failedRow.locator('[data-slot="name"]').getAttribute("data-error"),
  });
  await shot(states.page, "after-skill-row-failed-wide-light.png");
  const failedSession = await sessionIdOf(states.page);
  const statesDark = await newPage(browser, { width: 1440, height: 900, dark: true });
  await openWorkspace(statesDark.page, failedSession);
  await statesDark.page.locator("[data-testid='chat-skill-row']").last().waitFor({ timeout: 15000 });
  await shot(statesDark.page, "after-skill-row-failed-wide-dark.png");
  await statesDark.ctx.close();
  await states.ctx.close();

  // ---------- narrow 390 px, light and dark: chip + drawer preview ----------
  for (const darkMode of [false, true]) {
    const narrow = await newPage(browser, { width: 390, height: 844, dark: darkMode });
    await openWorkspace(narrow.page, sessionId);
    const narrowChip = narrow.page
      .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
      .filter({ hasText: "/review-pr" })
      .first();
    await narrowChip.waitFor({ timeout: 15000 });
    await note("narrow." + (darkMode ? "dark" : "light") + ".before", {
      dark: await isDark(narrow.page),
      drawer: await narrow.page.locator('[data-testid="root-shell"]').getAttribute("data-drawer"),
      right: await narrow.page.locator('[data-testid="root-shell"]').getAttribute("data-right"),
    });
    await narrowChip.locator("button").click();
    await narrow.page
      .locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block")
      .waitFor({ timeout: 10000 });
    await narrow.page.waitForTimeout(400);
    await note("narrow." + (darkMode ? "dark" : "light") + ".after", {
      drawer: await narrow.page.locator('[data-testid="root-shell"]').getAttribute("data-drawer"),
      previewVisible: await narrow.page.locator("ngx-decaf-harness-skill-source-preview").isVisible(),
    });
    await shot(narrow.page, `after-preview-drawer-390-${darkMode ? "dark" : "light"}.png`);
    await narrow.ctx.close();
  }

  // ---------- preview loading / failed / truncated (wide, light) ----------
  const load = await newPage(browser, { width: 1440, height: 900, dark: false });
  await load.page.route("**/skills/*/source", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await openWorkspace(load.page, sessionId);
  const loadChip = load.page
    .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
    .filter({ hasText: "/review-pr" })
    .first();
  await closeRight(load.page);
  await loadChip.locator("button").click();
  await load.page.locator('[data-slot="loading"]').waitFor({ timeout: 5000 });
  note("preview.loading", {
    role: await load.page.locator('[data-slot="loading"]').getAttribute("role"),
    busy: await load.page.locator('[data-slot="loading"]').getAttribute("aria-busy"),
    text: (await load.page.locator('[data-slot="loading"]').innerText()).trim(),
  });
  await shot(load.page, "after-preview-loading-wide-light.png");
  await load.page
    .locator("ngx-decaf-harness-skill-source-preview ngx-decaf-chat-code-block")
    .waitFor({ timeout: 10000 });
  await load.ctx.close();

  const fail = await newPage(browser, { width: 1440, height: 900, dark: false });
  await fail.page.route("**/skills/*/source", async (route) => {
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ status: 500, error: "stub failure" }),
    });
  });
  await openWorkspace(fail.page, sessionId);
  const failChip = fail.page
    .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
    .filter({ hasText: "/review-pr" })
    .first();
  await closeRight(fail.page);
  await failChip.locator("button").click();
  await fail.page.locator('[data-slot="failed"]').waitFor({ timeout: 8000 });
  note("preview.failed", {
    role: await fail.page.locator('[data-slot="failed"]').getAttribute("role"),
    text: (await fail.page.locator('[data-slot="failed"]').innerText()).trim(),
  });
  await shot(fail.page, "after-preview-failed-wide-light.png");
  await fail.ctx.close();

  const trunc = await newPage(browser, { width: 1440, height: 900, dark: false });
  await trunc.page.route("**/skills/*/source", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "review-pr",
        path: "/skills/review-pr/SKILL.md",
        content: "# Review PR\n\n" + "Truncated preview line.\n".repeat(40),
        truncated: true,
      }),
    });
  });
  await openWorkspace(trunc.page, sessionId);
  const truncChip = trunc.page
    .locator('[data-testid="workspace-chat"] ngx-decaf-button[data-slot="chip"][data-reference-kind="skill"]')
    .filter({ hasText: "/review-pr" })
    .first();
  await closeRight(trunc.page);
  await truncChip.locator("button").click();
  await trunc.page.locator('[data-slot="truncated"]').waitFor({ timeout: 8000 });
  note("preview.truncated", {
    role: await trunc.page.locator('[data-slot="truncated"]').getAttribute("role"),
    text: (await trunc.page.locator('[data-slot="truncated"]').innerText()).trim(),
  });
  await shot(trunc.page, "after-preview-truncated-wide-light.png");
  await trunc.ctx.close();

  // ---------- Settings -> Skills (normal and invalid) ----------
  for (const darkMode of [false, true]) {
    const settings = await newPage(browser, { width: 1440, height: 900, dark: darkMode });
    await settings.page.goto(`${WEB}/settings/skills`);
    const cap = settings.page.locator('[data-name="catalogDescriptionMaxLength"] input');
    await cap.waitFor({ timeout: 30000 });
    await settings.page.waitForTimeout(800);
    const normal = {
      dark: await isDark(settings.page),
      label: (await settings.page.locator('[data-testid="main-title"]').innerText()).trim(),
      cap: await cap.inputValue(),
      excluded: await settings.page.locator('[data-name="excludedSkills"] input').inputValue(),
      roots: await settings.page.locator('[data-name="customRoots"] input').inputValue(),
      watch: await settings.page.locator('input[name="watch"]').isChecked(),
      fieldText: (await settings.page.locator('[data-testid="main-panel"]').innerText()).slice(0, 400),
    };
    note("settings.normal." + (darkMode ? "dark" : "light"), normal);
    await shot(settings.page, `after-settings-skills-normal-wide-${darkMode ? "dark" : "light"}.png`);
    if (!darkMode) {
      await cap.fill("1");
      await settings.page.locator('[data-testid="main"] button[type="submit"]').click();
      await settings.page.locator('[data-name="catalogDescriptionMaxLength"] ngx-decaf-field-error').waitFor({ timeout: 8000 });
      await settings.page.waitForTimeout(600);
      const invalid = {
        error: (await settings.page.locator('[data-name="catalogDescriptionMaxLength"] ngx-decaf-field-error').innerText()).trim(),
      };
      note("settings.invalid", invalid);
      await shot(settings.page, "after-settings-skills-invalid-wide-light.png");
    } else {
      await cap.fill("1");
      await settings.page.locator('[data-testid="main"] button[type="submit"]').click();
      await settings.page.locator('[data-name="catalogDescriptionMaxLength"] ngx-decaf-field-error').waitFor({ timeout: 8000 });
      await settings.page.waitForTimeout(600);
      await shot(settings.page, "after-settings-skills-invalid-wide-dark.png");
    }
    await settings.ctx.close();
  }

  note("consoleErrors", [...new Set(errors)].slice(0, 20));
  note("failedUrls", [...failedUrls].slice(0, 20));
  fs.writeFileSync(path.join(EVID, "live-after-results.json"), JSON.stringify(results, null, 2));
  await ctx.close();
  await browser.close();
})().catch((err) => {
  console.error("DRIVER ERROR", err);
  fs.writeFileSync(path.join(EVID, "live-after-results.json"), JSON.stringify({ ...results, error: String(err) }, null, 2));
  process.exit(1);
});
