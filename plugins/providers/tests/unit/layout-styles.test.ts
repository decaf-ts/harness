import { beforeAll, describe, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";

const APP = join(__dirname, "../../../../src/frontend");

// The files `angular.json` lists as styles, in its order, compiled as the build does. Tailwind
// registers Node module hooks, which Jest refuses: all of it runs in a process of its own.
const COMPILE = `
const { readFileSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");
const sass = require("sass");
const postcss = require("postcss");
const modules = resolve("../../node_modules");
const scss = (file) => sass.compile(file, { loadPaths: [modules], silenceDeprecations: ["import"] }).css;
const styles = JSON.parse(readFileSync("angular.json", "utf8")).projects;
const build = Object.values(styles)[0].architect.build.options.styles;
const load = async (file) => {
  if (file.endsWith(".scss")) return scss(file);
  const source = readFileSync(file, "utf8");
  if (file.endsWith("tailwind.css")) {
    return (await postcss([require("@tailwindcss/postcss")()]).process(source, { from: file })).css;
  }
  const parts = [];
  for (const node of postcss.parse(source).nodes) {
    const target = node.type === "atrule" && node.name === "import" && /["']([^"']+)["']/.exec(node.params)?.[1];
    if (!target) parts.push(node.toString());
    else parts.push(await load(target.startsWith(".") ? join(dirname(file), target) : join(modules, target)));
  }
  return parts.join("\\n");
};
(async () => {
  const sheets = [];
  for (const file of build) sheets.push(await load(file));
  process.stdout.write(sheets.join("\\n"));
})();
`;

/** One declaration that reaches an element, as the sheet orders it. */
interface Applied {
  selector: string;
  media: string;
  declaration: string;
}

// The model imports Angular components, so it is read as text.
const MODEL = readFileSync(join(__dirname, "../../src/ui/layout/ProvidersLayoutModel.ts"), "utf8");
const declared = (pattern: RegExp): string => pattern.exec(MODEL)![1]!;

const COLUMNS = declared(/@uislot\(ProvidersBodyModel, \{[^}]*?\bcols: (\d+),/);
const LIST = declared(/@uislot\(DcfHarnessProvidersListComponent, \{\}, \{ layout: (\d+) \}/);
const DETAIL = declared(/@uislot\(ProviderDetailModel, \{[^}]*?\bcol: (\d+)/);
const THEME = declared(/layout: "([^"]*dcf-grid-divider[^"]*)"/);

// jsdom misreads class names that hold `::` and the like, so the page and the selectors both write
// every such sign as `_`.
const plain = (name: string): string => name.replace(/[^\w\s-]/g, "_");

describe("the columns of the providers section in the stylesheet of the application", () => {
  // The classes the screen spec finds on the grid and on its two columns.
  const { document } = new JSDOM(
    `<div id="grid" class="dcf-grid dcf-grid-small ${plain(THEME)}">` +
      `<div id="list" class="dcf-first-column dcf-width-${LIST}-${COLUMNS}_m"></div>` +
      `<div id="detail" class="dcf-width-${DETAIL}-${COLUMNS}_m"></div></div>`
  ).window;

  let css = "";
  beforeAll(() => {
    css = execFileSync(process.execPath, ["-e", COMPILE], { cwd: APP, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  }, 90_000);

  /** Whether a media query holds on a window of that width. */
  const holds = (query: string, width: number): boolean => {
    if (/print|prefers/.test(query)) return false;
    return [...query.matchAll(/(min-width:|max-width:|width >=|width <)\s*([\d.]+)(px|rem)/g)].every(([, test, size, unit]) => {
      const px = Number(size) * (unit === "rem" ? 16 : 1);
      if (test === "width <") return width < px;
      return test === "max-width:" ? width <= px : width >= px;
    });
  };

  /**
   * The layout declarations that reach the element, or its `::before`, on a window of that width.
   * Tailwind writes its variants as nested rules, so the selector is resolved through the parents.
   */
  const applied = (width: number, id: string, pseudo = ""): Applied[] => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const postcss = require("postcss");
    const element = document.getElementById(id)!;
    const found: Applied[] = [];
    postcss.parse(css).walkDecls(/^(display|width|row-gap|border-left)$/, (decl: any) => {
      let selector = "";
      const media: string[] = [];
      for (let node = decl.parent; node && node.type !== "root"; node = node.parent) {
        if (node.type === "atrule") {
          if (node.name === "keyframes") return;
          if (node.name === "media") media.push(node.params);
        } else {
          selector = !selector
            ? node.selector
            : selector.includes("&")
              ? selector.replace(/&/g, `:is(${node.selector})`)
              : `${node.selector} ${selector}`;
        }
      }
      if (!media.every((query) => holds(query, width))) return;
      const before = /::?before$/;
      if (before.test(selector) !== (pseudo === "::before")) return;
      let matches = false;
      try {
        // `> ::before` is left as `>` without the pseudo element. Each class is written as
        // the page writes it.
        const host = selector
          .replace(before, "")
          .replace(/([>+~ ])$/, "$1*")
          .replace(/\.((?:\\.|[\w-])+)/g, (_, name: string) => `.${plain(name.replace(/\\(.)/g, "$1"))}`);
        matches = element.matches(host);
      } catch {
        // a selector jsdom cannot read names a pseudo element or a vendor state
      }
      if (matches) found.push({ selector, media: media.join(" "), declaration: `${decl.prop}: ${decl.value}` });
    });
    return found;
  };

  const last = (width: number, id: string, property: string, pseudo = ""): string | undefined =>
    applied(width, id, pseudo)
      .filter((rule) => rule.declaration.startsWith(`${property}:`))
      .at(-1)?.declaration;

  it.each([1280, 700])("keeps the two columns side by side, a quarter and three quarters, at %ipx", (width) => {
    expect(last(width, "grid", "display")).toBe("display: flex");
    expect(last(width, "list", "width")).toBe("width: 25%");
    expect(last(width, "detail", "width")).toBe("width: 75%");
    expect(last(width, "detail", "border-left", "::before")).toBeDefined();
    expect(last(width, "detail", "display", "::before")).toBeUndefined();
  });

  it("stacks the columns with a gap and no line at 500px", () => {
    expect(last(500, "list", "width")).toBe("width: 100%");
    expect(last(500, "detail", "width")).toBe("width: 100%");
    expect(last(500, "grid", "row-gap")).toContain("* 3");
    expect(last(500, "detail", "display", "::before")).toBe("display: none");
  });
});
