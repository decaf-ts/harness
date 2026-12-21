import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { TerminalEmulatorComponent } from "@decaf-ts/for-angular/terminal";

const TERMINAL_KEYS = [
  "label",
  "description",
  "starting",
  "connected",
  "disconnected",
  "exited",
  "failed",
  "new",
  "reconnect",
  "emulatorLabel",
] as const;

function repoRoot(): string {
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest)) {
      try {
        const pkg = JSON.parse(readFileSync(manifest, "utf8")) as {
          name?: string;
        };
        if (pkg.name === "@decaf-ts/harness") return dir;
      } catch {
        // Ignore non-JSON package files while walking up.
      }
    }
    const parent = dirname(dir);
    if (parent === dir) throw new Error("repository root not found");
  }
}

function catalogue(language: "en" | "pt"): Record<string, unknown> {
  const path = join(
    repoRoot(),
    "src",
    "frontend",
    "src",
    "assets",
    "i18n",
    `${language}.json`
  );
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function terminalSection(
  root: Record<string, unknown>
): Record<string, unknown> {
  let node: unknown = root;
  for (const key of ["harness", "workspace", "rightPanel", "terminal"]) {
    node =
      node && typeof node === "object"
        ? (node as Record<string, unknown>)[key]
        : undefined;
  }
  return (node ?? {}) as Record<string, unknown>;
}

describe("workspace terminal catalogues and dependency contract", () => {
  it("C17 every terminal panel string is translated in en and pt", () => {
    const en = terminalSection(catalogue("en"));
    const pt = terminalSection(catalogue("pt"));
    for (const key of TERMINAL_KEYS) {
      expect(typeof en[key], `en ${key}`).toBe("string");
      expect(typeof pt[key], `pt ${key}`).toBe("string");
      expect((en[key] as string).trim().length, `en ${key}`).toBeGreaterThan(0);
      expect((pt[key] as string).trim().length, `pt ${key}`).toBeGreaterThan(0);
    }
  });

  it("C18 declares xterm dependencies and resolves the terminal emulator", () => {
    const root = repoRoot();
    const pkg = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8")
    ) as { dependencies?: Record<string, string> };
    expect(pkg.dependencies?.["@xterm/xterm"]).toBe("^6.0.0");
    expect(pkg.dependencies?.["@xterm/addon-fit"]).toBe("^0.11.0");

    const linked = realpathSync(join(root, "node_modules", "@decaf-ts", "for-angular"));
    expect(linked.endsWith("angular-lib")).toBe(true);
    const declarations = readFileSync(
      join(linked, "types", "decaf-ts-for-angular-terminal.d.ts"),
      "utf8"
    );
    expect(declarations).toContain("class TerminalEmulatorComponent");
    expect(declarations).toContain("TerminalEmulatorComponent");

    expect(typeof TerminalEmulatorComponent).toBe("function");
  });
});
