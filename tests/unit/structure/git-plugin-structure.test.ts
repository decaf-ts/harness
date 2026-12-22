import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const PLUGIN = join(ROOT, "plugins/git");
const SRC = join(PLUGIN, "src");
const FILES = join(ROOT, "plugins/files");

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name));
}

function importsOf(source: string): string[] {
  return [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
}

describe("C2 git and files keep their boundaries", () => {
  it("C2 plugins/git/src/ui imports neither backend nor another plugin", () => {
    for (const file of sourceFiles(join(SRC, "ui"))) {
      const source = read(file);
      for (const specifier of importsOf(source)) {
        expect(specifier).not.toMatch(/^\.\.\/\.\.\/backend/);
        expect(specifier).not.toMatch(/^\.\.\/backend/);
        expect(specifier).not.toMatch(/^@decaf-ts\/harness-(?!git)/);
      }
    }
  });

  it("C2 files imports the git shared contracts as types only", () => {
    const filesSources = [
      ...sourceFiles(join(FILES, "src/shared")),
      ...sourceFiles(join(FILES, "src/ui")),
      ...sourceFiles(join(FILES, "src/backend")),
    ];
    const mentions = filesSources
      .map((file) => ({ file, source: read(file) }))
      .filter(({ source }) => source.includes("@decaf-ts/harness-git/shared"));
    expect(mentions.length).toBeGreaterThan(0);
    for (const { file, source } of mentions) {
      const remaining = source.replace(
        /(?:^|\n)\s*(?:import|export)\s+type[\s\S]*?from\s+["']@decaf-ts\/harness-git\/shared["'];?/g,
        "\n"
      );
      expect({ file, remaining: remaining.includes("@decaf-ts/harness-git/shared") }).toEqual({
        file,
        remaining: false,
      });
    }
    const pkg = JSON.parse(read(join(FILES, "package.json")));
    expect(pkg.peerDependencies["@decaf-ts/harness-git"]).toBeDefined();
    expect(pkg.peerDependenciesMeta["@decaf-ts/harness-git"]).toEqual({
      optional: true,
    });
  });

  it("C2 build:plugins builds git before files", () => {
    const pkg = JSON.parse(read(join(ROOT, "package.json")));
    const script: string = pkg.scripts["build:plugins"];
    const gitAt = script.indexOf("plugins/git ");
    const filesAt = script.indexOf("plugins/files ");
    expect(gitAt).toBeGreaterThan(-1);
    expect(filesAt).toBeGreaterThan(-1);
    expect(gitAt).toBeLessThan(filesAt);
  });

  it("C2 wires the git plugin into the frontend build", () => {
    const tsconfig = read(join(ROOT, "src/frontend/tsconfig.json"));
    expect(tsconfig).toContain('"@decaf-ts/harness-git/ui"');
    expect(tsconfig).toContain('"@decaf-ts/harness-git/shared"');
    expect(read(join(ROOT, "src/frontend/src/tailwind.css"))).toContain(
      "plugins/git/src/ui"
    );
  });
});
