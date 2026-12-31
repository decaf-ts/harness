/**
 * @module tests/unit/plugins/open-in-app/packaging.test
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

describe("open-in-app packaging and boundaries", () => {
  test("C23 packaging and docs list the open-in-app plugin and its boundaries", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["build:plugins"]).toContain("plugins/open-in-app");

    const template = read(".env.template");
    expect(template).toContain("@decaf-ts/harness-open-with");
    const config = read("src/backend/core/config.ts");
    expect(config).toContain("@decaf-ts/harness-open-in-app");

    for (const doc of [
      "plugins/open-in-app/README.md",
      "plugins/open-in-app/AGENTS.md",
    ]) {
      const content = read(doc);
      for (const needle of [
        "GET /open-in-app/apps",
        "GET /open-in-app/apps/:id/icon",
        "POST /open-in-app/launch",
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
    expect(before41).toContain("plugins/open-in-app");
    expect(before41).toContain("@decaf-ts/harness-open-in-app");

    const manifest = JSON.parse(read("plugins/open-in-app/package.json")) as {
      name: string;
      decaf?: { plugin?: Record<string, unknown> };
    };
    expect(manifest.name).toBe("@decaf-ts/harness-open-in-app");
    expect(manifest.decaf?.plugin).toMatchObject({
      apiVersion: 2,
      id: "open-in-app",
      entry: "./dist/index.js",
    });

    for (const file of sourceFiles(join(root, "plugins/open-in-app/src"))) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(
        /from\s+["'][^"']*(src\/backend\/server|src\/frontend|src\/ui)/
      );
      expect(content).not.toMatch(
        /from\s+["']@decaf-ts\/harness(?!\/shared["'])(?:\/|["'])/
      );
    }
  });
});
