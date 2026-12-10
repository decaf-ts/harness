const { chromium } = require("playwright");
const path = require("path");

const dir = __dirname;
const shots = path.join(dir, "shots");

const pages = [
  ["workspace.html", "workspace-light.png"],
  ["workspace-dark.html", "workspace-dark.png"],
  ["board.html", "board.png"],
  ["studio.html", "studio.png"],
  ["studio-agents.html", "studio-agents.png"],
  ["extensions.html", "extensions.png"],
  ["usage.html", "usage.png"],
  ["providers.html", "providers.png"],
  ["runners.html", "runners.png"],
  ["integrations.html", "integrations.png"],
  ["projects.html", "projects.png"],
  ["plugin-readme.html", "plugin-readme.png"],
  ["chat-decisions.html", "chat-decisions.png"],
  ["workflow.html", "workflow.png"],
  ["usage-cost.html", "usage-cost.png"],
  ["evals.html", "evals.png"],
  ["eval-execution.html", "eval-execution.png"],
  ["eval-results.html", "eval-results.png"],
  ["prompt-eval.html", "prompt-eval.png"],
];

const darkVariants = [["providers.html", "providers-dark.png"]];

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const opts = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

  for (const [file, out] of pages) {
    const page = await browser.newPage(opts);
    await page.goto("file://" + path.join(dir, file));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shots, out), fullPage: false });
    console.log("shot", out);
    await page.close();
  }

  for (const [file, out] of darkVariants) {
    const page = await browser.newPage(opts);
    await page.goto("file://" + path.join(dir, file));
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shots, out), fullPage: false });
    console.log("shot", out);
    await page.close();
  }

  await browser.close();
})();
