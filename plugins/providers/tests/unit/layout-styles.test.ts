import { execFileSync } from "node:child_process";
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

describe("the columns of the providers section in the stylesheet of the application", () => {
  // The classes the screen spec finds on the grid and on its two columns.
  const { document } = new JSDOM(
    '<div id="grid" class="dcf-grid dcf-grid-divider dcf-grid-small">' +
      '<div id="list" class="dcf-first-column dcf-width-1-4@m"></div>' +
      '<div id="detail" class="dcf-width-3-4@m"></div></div>'
  ).window;

  /** Every display, width and flex declaration that reaches the element on a 1280px window. */
  const applied = (css: string, id: string): Applied[] => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const postcss = require("postcss");
    const element = document.getElementById(id)!;
    const found: Applied[] = [];
    postcss.parse(css).walkDecls(/^(display|width|max-width|min-width|flex|flex-wrap)$/, (decl: any) => {
      const media: string[] = [];
      for (let node = decl.parent.parent; node && node.type !== "root"; node = node.parent) {
        if (node.type === "atrule") media.push(`@${node.name} ${node.params}`);
      }
      const min = /min-width:\s*([\d.]+)(px|rem)/.exec(media.join());
      if (min && Number(min[1]) * (min[2] === "rem" ? 16 : 1) > 1280) return;
      if (/max-width|print|@keyframes/.test(media.join())) return;
      let matches = false;
      try {
        matches = element.matches(decl.parent.selector);
      } catch {
        // a selector jsdom cannot read names a pseudo element or a vendor state
      }
      if (matches) {
        found.push({ selector: decl.parent.selector, media: media.join(" "), declaration: `${decl.prop}: ${decl.value}` });
      }
    });
    return found;
  };

  it("keeps the two columns side by side, a quarter and three quarters", () => {
    const css = execFileSync(process.execPath, ["-e", COMPILE], {
      cwd: APP,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const rules = Object.fromEntries(["grid", "list", "detail"].map((id) => [id, applied(css, id)]));
    const last = (id: string, property: string) =>
      rules[id].filter((rule) => rule.declaration.startsWith(`${property}:`)).at(-1)?.declaration;

    expect(last("grid", "display")).toBe("display: flex");
    expect(last("list", "width")).toBe("width: 25%");
    expect(last("detail", "width")).toBe("width: 75%");
  }, 90_000);
});
