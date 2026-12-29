import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const PLUGINS = join(ROOT, "plugins");
const SOURCE = (file: string): string => readFileSync(file, "utf8");

/** The text of every source file that may hold the handler of a declared shortcut. */
function handlerSources(): string[] {
  const roots = [join(ROOT, "src/frontend/src/app"), ...readdirSync(PLUGINS).map((folder) => join(PLUGINS, folder, "src/ui"))];
  return roots
    .filter((root) => existsSync(root))
    .flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((name) => /\.(ts|html)$/.test(name) && !name.endsWith(".spec.ts"))
        .map((name) => join(root, name))
    )
    .map(SOURCE);
}

/** The text of the `shortcuts` array of one plugin, from `readonly shortcuts` to its closing `]`. */
function shortcutsArray(source: string): string {
  const start = source.search(/readonly shortcuts\s*=/);
  if (start < 0) return "";
  const open = source.indexOf("[", start);
  if (open < 0) return "";
  let depth = 0;
  let quote = "";
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "[") depth += 1;
    else if (char === "]" && --depth === 0) return source.slice(open, index + 1);
  }
  return source.slice(open);
}

describe("declared shortcuts", () => {
  it("every changeable shortcut has a run or a handler that matches it", () => {
    const handlers = handlerSources();
    const missing: string[] = [];
    for (const folder of readdirSync(PLUGINS)) {
      const file = join(PLUGINS, folder, "src/ui/plugin.ts");
      if (!existsSync(file)) continue;
      const source = SOURCE(file);
      const array = shortcutsArray(source);
      if (!array) continue;
      const ids = [...array.matchAll(/id:\s*["']([a-zA-Z0-9.-]+)["']/g)];
      ids.forEach((match, index) => {
        const id = match[1];
        const end = ids[index + 1]?.index ?? array.length;
        const entry = array.slice(match.index, end);
        if (/fixed:/.test(entry) || /\brun:/.test(entry)) return;
        const handled = handlers.some(
          (text) => text.includes(`matches("${id}"`) || text.includes(`matches('${id}'`)
        );
        if (!handled) missing.push(`${folder}:${id}`);
      });
    }
    expect(missing).toEqual([]);
  });
});
