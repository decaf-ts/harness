import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(process.cwd(), "../..");
const sprite = readFileSync(join(repo, "node_modules/@decaf-ts/for-angular/assets/icons-sprites.svg"), "utf8");
const root = join(repo, "plugins/git/src/ui");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    if (!/\.(html|ts)$/.test(name) || /\.spec\.ts$/.test(name)) return [];
    return [path];
  });
}

function literals(expression: string): string[] {
  const cleaned = expression.replace(/[!=]==?\s*['"][^'"]*['"]/g, "");
  return Array.from(cleaned.matchAll(/['"]([a-z0-9-]+)['"]/g), (match) => match[1]);
}

function names(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of files(root)) {
    const text = readFileSync(file, "utf8");
    const where = relative(root, file);
    for (const tag of text.matchAll(/<ngx-decaf-icon\b[^>]*>/gs)) {
      const staticName = /\bname="([^"]+)"/.exec(tag[0]);
      if (staticName) found.set(staticName[1], where);
      const bound = /\[name\]="([^"]+)"/.exec(tag[0]);
      if (bound) for (const name of literals(bound[1])) found.set(name, where);
    }
    for (const match of text.matchAll(/\bicon:\s*["']([a-z0-9-]+)["']/g)) found.set(match[1], where);
    if (file.endsWith(".ts")) {
      for (const match of text.matchAll(/\biconOf\([^)]*\)[^{]*\{([\s\S]*?)\n {2}\}/g)) {
        for (const name of literals(match[1])) found.set(name, where);
      }
    }
  }
  return found;
}

describe("git panel icons", () => {
  it("uses only icon names the library sprite ships", () => {
    const found = names();
    expect(found.size).toBeGreaterThan(5);
    const missing = [...found.entries()]
      .map(([name, where]) => [name.replace(/^ti-/, ""), where] as const)
      .filter(([name]) => !sprite.includes(`id="tabler-${name}"`));
    expect(missing).toEqual([]);
  });
});
