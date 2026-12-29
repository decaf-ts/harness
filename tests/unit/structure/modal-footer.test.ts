/**
 * @module harness/tests/unit/structure/modal-footer.test
 * @description The buttons of every window sit on the right: a `div` projected with `dcfModalFooter` and no
 * class of its own becomes the footer row (`contents`), so its buttons are the items of that row. A class
 * on the footer makes the caller arrange it alone, and only the windows that need it take one. The list
 * goes down; a file that drops its class leaves the list.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** Footers that arrange themselves: a class of their own, each with the reason. */
const SELF_ARRANGED: Readonly<Record<string, string>> = {
  "plugins/agents/src/ui/components/picker/picker.component.html": "count on the left, buttons on the right",
  "plugins/git/src/ui/components/branch/branch.component.html": "the graph dialog's one centred button",
  "plugins/commands/src/ui/components/import/import.component.html": "delivery 4 rebuilds the window",
  "plugins/skills/src/ui/components/list/list.component.html": "delivery 4 rebuilds the window",
};

/** Attributes that make the footer arrange itself. */
const CLASS_ATTRIBUTE = /^(class|\[class\]|\[ngClass\]|\[className\])$/;

/** An opening tag, quoted values kept whole, so `>` inside a value does not end it. */
const OPENING_TAG = /<[a-zA-Z][\w:-]*((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

/** Every `.html` of the plugins' sources, outside `node_modules`, `dist` and `lib`. */
function htmlFiles(): string[] {
  const files: string[] = [];
  for (const plugin of readdirSync(join(ROOT, "plugins"), { withFileTypes: true })) {
    if (!plugin.isDirectory()) continue;
    const src = join(ROOT, "plugins", plugin.name, "src");
    if (!existsSync(src)) continue;
    for (const name of readdirSync(src, { recursive: true, encoding: "utf8" })) {
      const file = `plugins/${plugin.name}/src/${name}`;
      if (!name.endsWith(".html")) continue;
      if (/\/(node_modules|dist|lib)\//.test(`/${name}`)) continue;
      files.push(file);
    }
  }
  return files.sort();
}

/** The names of the attributes of an opening tag's body, without their quoted values. */
function attributeNames(body: string): string[] {
  const names: string[] = [];
  let quote: string | null = null;
  let token = "";
  const push = (): void => {
    const name = token.split("=")[0].trim();
    if (name) names.push(name);
    token = "";
  };
  for (const char of body) {
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      push();
      continue;
    }
    token += char;
  }
  push();
  return names;
}

/** The files with a `dcfModalFooter` opening tag that has a class of its own. */
function selfArranged(): string[] {
  const found: string[] = [];
  for (const file of htmlFiles()) {
    const html = readFileSync(join(ROOT, file), "utf8").replace(/<!--[\s\S]*?-->/g, "");
    const holds = [...html.matchAll(OPENING_TAG)].some(([, body]) => {
      const names = attributeNames(body);
      return names.includes("dcfModalFooter") && names.some((name) => CLASS_ATTRIBUTE.test(name));
    });
    if (holds) found.push(file);
  }
  return found;
}

describe("a modal footer takes no class unless it arranges itself", () => {
  it("lists exactly the footers that arrange themselves", () => {
    expect(selfArranged()).toEqual(Object.keys(SELF_ARRANGED).sort());
  });

  it("reads the templates of the plugins", () => {
    expect(htmlFiles().length).toBeGreaterThan(100);
  });
});
