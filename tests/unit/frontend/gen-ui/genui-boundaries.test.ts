/**
 * Where the generated UI may be imported from: the core UI imports nothing of it, and what the application reads at
 * start from the plugin brings no component.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = resolve(__dirname, "../../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const sources = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|html)$/.test(file))
    .map((file) => `${folder}/${file}`);

/** The files of the repository an entry reaches by relative imports. */
function reached(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, from] of read(file).matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
    const next = `${relative(ROOT, resolve(ROOT, dirname(file), from!))}.ts`;
    if (existsSync(join(ROOT, next))) reached(next, seen);
  }
  return seen;
}

/** The links that are meant. */
const LINKS = [
  // A message of the chat draws the generated UI blocks and fences it holds.
  "plugins/chat/src/ui/components/message/message.component.ts",
  // The files preview takes the engine token from the light `ui/shell` entry (GU10 asks for it).
  "plugins/files/src/ui/provide.ts",
  "plugins/files/src/ui/plugin.spec.ts",
];

describe("the generated UI and its readers", () => {
  it("GU6: src/ui/agent and the other plugins import nothing of the generated UI", () => {
    const others = uiFolders().filter((folder) => !folder.startsWith("src/ui") && folder !== "plugins/gen-ui/src/ui");
    const found = ["src/ui/agent", ...others].flatMap(sources).filter((file) => !LINKS.includes(file)).filter((file) =>
      /['"](@harness\/gen-ui|@decaf-ts\/harness-genui)|['"](\.\.\/)+gen-ui\//.test(read(file)),
    );
    expect(found).toEqual([]);
  });

  it("GU10: the shell entry exports the providers and reaches no component", () => {
    const shell = read("plugins/gen-ui/src/ui/shell.ts");
    expect(shell).toMatch(/export \{ provideGenui \}/);
    expect(shell).toMatch(/export \{ GENUI_ENGINE_SOURCE \}/);
    const files = [...reached("plugins/gen-ui/src/ui/shell.ts")];
    expect(files).toContain("plugins/gen-ui/src/ui/helpers/genui.config.ts");
    expect(files.filter((file) => /\.component\.ts$|\/components\//.test(file))).toEqual([]);
    expect(shell).not.toMatch(/from "@harness\/gen-ui"/);
    for (const [file, name] of [
      ["src/frontend/src/app/app.config.ts", "provideGenui"],
      ["plugins/files/src/ui/provide.ts", "GENUI_ENGINE_SOURCE"],
    ] as const) {
      expect(read(file)).toMatch(new RegExp(`import \\{ ${name} \\} from ['"]@decaf-ts/harness-genui/ui/shell['"]`));
    }
  });
});
