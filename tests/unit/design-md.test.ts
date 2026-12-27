import {
  lstatSync,
  readFileSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../..");
const DESIGN = join(ROOT, "workdocs/ai/design/DESIGN.md");
const TOKENS = join(ROOT, "plugins/core/src/ui/styles/tokens.css");

/** Collapse declaration whitespace so multi-line CSS values match YAML strings. */
function normalize(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}

/** Read the YAML front matter of a Markdown document. */
function frontMatter(markdown: string): Record<string, any> {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) throw new Error("DESIGN.md has no front matter");
  return parseYaml(match[1]) as Record<string, any>;
}

/** Every token value declared in tokens.css, normalized. */
function tokenValues(): Set<string> {
  const css = readFileSync(TOKENS, "utf8");
  const values = new Set<string>();
  const declaration = /--dcf-harness-[a-z0-9_-]+\s*:\s*([^;]+);/gi;
  for (const match of css.matchAll(declaration)) {
    values.add(normalize(match[1]));
  }
  return values;
}

describe("DESIGN.md", () => {
  it("is a symlink resolving to workdocs/ai/design/DESIGN.md", () => {
    const link = join(ROOT, "DESIGN.md");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe("workdocs/ai/design/DESIGN.md");
    expect(realpathSync(link)).toBe(realpathSync(DESIGN));
  });

  it("has the alpha spec front matter keys", () => {
    const meta = frontMatter(readFileSync(DESIGN, "utf8"));
    expect(meta.version).toBe("alpha");
    expect(typeof meta.name).toBe("string");
    expect(meta.name.length).toBeGreaterThan(0);
    expect(meta.colors).toBeTruthy();
    expect(meta.typography).toBeTruthy();
    expect(meta.rounded).toBeTruthy();
    expect(meta.spacing).toBeTruthy();
  });

  it("uses only color values that exist in tokens.css", () => {
    const meta = frontMatter(readFileSync(DESIGN, "utf8"));
    const values = tokenValues();
    const colors = Object.entries(meta.colors as Record<string, string>);
    expect(colors.length).toBeGreaterThan(0);
    for (const [name, value] of colors) {
      expect({ name, value, found: values.has(normalize(String(value))) }).toEqual(
        { name, value, found: true }
      );
    }
    const hexes = colors
      .map(([, value]) => String(value))
      .filter((value) => value.startsWith("#"));
    expect(hexes.length).toBeGreaterThan(0);
    for (const hex of hexes) {
      expect({ hex, found: values.has(normalize(hex)) }).toEqual({
        hex,
        found: true,
      });
    }
  });

  it("does not name the external design reference repository or product", () => {
    const markdown = readFileSync(DESIGN, "utf8");
    expect(markdown).not.toMatch(/agent[-_ ]?orchestrator/i);
    expect(markdown).not.toMatch(/--ao-|\.ao-|data-ao-/i);
  });
});
