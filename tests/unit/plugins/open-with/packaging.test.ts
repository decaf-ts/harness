/**
 * @module tests/unit/plugins/open-with/packaging.test
 * @description Packaging, documentation and plugin boundary proofs (C23).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";

const root = process.cwd();

function read(relative: string): string {
  return readFileSync(join(root, relative), "utf8");
}

function sourceFiles(directory: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(directory)) {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (entry.endsWith(".ts")) out.push(full);
  }
  return out;
}

describe("open-with packaging and boundaries", () => {
  test("C23 packaging and docs list the open-with plugin and its boundaries", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["build:plugins"]).toContain("plugins/open-with");

    const template = read(".env.template");
    expect(template).toContain("@decaf-ts/harness-open-with");
    const config = read("src/backend/core/config.ts");
    expect(config).toContain("@decaf-ts/harness-open-with");

    for (const doc of [
      "plugins/open-with/README.md",
      "plugins/open-with/AGENTS.md",
    ]) {
      const content = read(doc);
      for (const needle of [
        "GET /open-with/apps",
        "GET /open-with/apps/:id/icon",
        "POST /open-with/launch",
        "XDG",
        "flatpak",
        "snap",
        "JetBrains Toolbox",
        "Start Menu",
        "App Paths",
        "file-manager",
        "terminal",
        "editor",
        "workspace.defaultEditor",
        "loopback",
      ]) {
        expect(content).toContain(needle);
      }
    }

    const parity = read("PARITY.md");
    const section4 = parity.slice(parity.indexOf("## 4. Added by the port"));
    const before41 = section4.slice(0, section4.indexOf("## 4.1"));
    expect(before41).toContain("plugins/open-with");
    expect(before41).toContain("@decaf-ts/harness-open-with");

    const manifest = JSON.parse(read("plugins/open-with/package.json")) as {
      name: string;
      decaf?: { plugin?: Record<string, unknown> };
    };
    expect(manifest.name).toBe("@decaf-ts/harness-open-with");
    expect(manifest.decaf?.plugin).toMatchObject({
      apiVersion: 2,
      id: "open-with",
      entry: "./dist/index.js",
    });

    for (const file of sourceFiles(join(root, "plugins/open-with/src"))) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(
        /from\s+["'][^"']*(src\/backend\/server|src\/frontend|src\/ui)/
      );
      expect(content).not.toMatch(
        /from\s+["']@decaf-ts\/harness(?:\/|["'])/
      );
    }
  });
});
