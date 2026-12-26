import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = join(__dirname, "../../../..");
const PLUGIN = join(ROOT, "plugins/browser");
const TICKET = "TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md";
const EXTERNALS = "<externals>/chromium/<platform>-<arch>/<version>/";
const CONFIG = [
  "BROWSER__EXECUTABLE_PATH",
  "BROWSER__EXTERNALS_DIR",
  "BROWSER__INSTALL_TIMEOUT_MS",
  "BROWSER__INSTALL_MAX_BYTES",
];
const ORDER = [
  "BROWSER__EXECUTABLE_PATH",
  "externals",
  "chromePath",
  "CHROME_PATH",
  "Google Chrome",
  "Chromium",
  "Microsoft Edge",
  "Playwright cache",
];

const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

/** Source files below a folder of the repository, with their text. */
function sources(folder: string): [string, string][] {
  return (readdirSync(join(ROOT, folder), { recursive: true }) as string[])
    .filter((file) => /\.(ts|html)$/.test(file))
    .map((file) => [`${folder}/${file}`, readFileSync(join(ROOT, folder, file), "utf8")]);
}

/** The browser section of the parity map. */
function parity(): string {
  const text = read("PARITY.md");
  const start = text.indexOf("### browser (`@decaf-ts/harness-browser`)");
  return text.slice(start, text.indexOf("\n### ", start + 1));
}

/** Whether the words appear in this order in one place of the text, not further apart than a list. */
function inOrder(text: string, words: readonly string[]): boolean {
  const flat = text.replace(/\s+/g, " ");
  for (let start = flat.indexOf(words[0]!); start !== -1; start = flat.indexOf(words[0]!, start + 1)) {
    let at = start;
    if (words.every((word) => (at = flat.indexOf(word, at)) !== -1) && at - start < 700) return true;
  }
  return false;
}

describe("browser documentation", () => {
  const docs: [string, string][] = [
    ["README.md", read("plugins/browser/README.md")],
    ["AGENTS.md", read("plugins/browser/AGENTS.md")],
    ["PARITY.md", parity()],
  ];

  it.each(docs)(
    "[C46] %s names the routes, the configuration, the download and the deferred carrier",
    (_name, text) => {
      for (const fact of [
        "/browser/view/:viewId/:command",
        "/browser/chrome/install",
        ...CONFIG,
        "pkexec",
        EXTERNALS,
        TICKET,
      ]) {
        expect(text).toContain(fact);
      }
    }
  );

  it("[C46] documents the recall tool and the ported installer", () => {
    expect(docs[0]![1]).toContain("`browser_recall`");
    expect(docs[2]![1]).toContain("`install/**`, `BrowserInstallService`");
  });

  it.each(docs)("[C64] %s tells the discovery order and the seam of the views", (_name, text) => {
    expect(inOrder(text, ORDER)).toBe(true);
    expect(text).toContain("IBrowserViewSource");
  });

  it("[C64] ships no code of the desktop carrier", () => {
    const found = [...sources("plugins/browser/src"), ...sources("src/frontend/src")]
      .filter(([, text]) => /__TAURI__|@tauri-apps|tauri::/i.test(text))
      .map(([path]) => path);
    expect(found).toEqual([]);
    expect(["", ".history/"].some((folder) => existsSync(join(ROOT, "workdocs/ai/artifacts", folder, TICKET)))).toBe(
      true
    );
  });

  it("[C47] depends on playwright-core only, and imports it only in the backend", () => {
    const { dependencies } = JSON.parse(read("plugins/browser/package.json"));
    expect(dependencies["playwright-core"]).toBe("1.65.0");
    expect(Object.keys(dependencies).filter((name) => /puppeteer/.test(name))).toEqual([]);
    const importing = sources("plugins/browser/src")
      .filter(([, text]) => /(from|import\(|require\()\s*["']playwright-core/.test(text))
      .map(([path]) => relative(join(PLUGIN, "src"), join(ROOT, path)));
    expect(importing).toEqual(["backend/browser/playwright-driver.ts"]);
  });
});
