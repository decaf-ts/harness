import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const OWNER = "src/backend/core/home";
const ROOTS = ["src/backend", "src/shared", "plugins"];

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory).sort()) {
    if (["node_modules", "dist", "coverage", ".angular"].includes(name)) continue;
    const path = join(directory, name);
    const info = statSync(path);
    if (info.isDirectory()) {
      files.push(...sourceFiles(path));
      continue;
    }
    if (!/\.(ts|mts|cts|js|mjs|cjs)$/.test(name)) continue;
    if (/\.(spec|test)\./.test(name)) continue;
    files.push(path);
  }
  return files;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function candidates(): string[] {
  const out: string[] = [];
  for (const root of ROOTS) {
    const directory = join(ROOT, root);
    for (const file of sourceFiles(directory)) {
      const rel = relative(ROOT, file).split(sep).join("/");
      const scoped =
        root === "plugins"
          ? /^plugins\/[^/]+\/src\//.test(rel)
          : rel.startsWith("src/");
      if (!scoped) continue;
      if (rel.startsWith(`${OWNER}/`)) continue;
      out.push(file);
    }
  }
  return out;
}

describe("the harness home has one owner", () => {
  it("only the home owner builds the path of the harness home or reads HARNESS__HOME", () => {
    const offenders: string[] = [];
    for (const file of candidates()) {
      const text = stripComments(readFileSync(file, "utf8"));
      if (/\.decaf-harness/.test(text) || /HARNESS__HOME/.test(text)) {
        offenders.push(relative(ROOT, file).split(sep).join("/"));
      }
    }
    expect(offenders).toEqual([]);
  });
});
