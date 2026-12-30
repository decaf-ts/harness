import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { getPluginContributions, type PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import { GitSettings } from "../../../plugins/git/src/shared/models/GitSettings";
import { describe, it, expect } from "vitest";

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
  it("C2 plugins/git/src/ui imports no backend", () => {
    for (const file of sourceFiles(join(SRC, "ui"))) {
      const source = read(file);
      for (const specifier of importsOf(source)) {
        expect(specifier).not.toMatch(/^\.\.\/\.\.\/backend/);
        expect(specifier).not.toMatch(/^\.\.\/backend/);
        expect(specifier).not.toMatch(/^@decaf-ts\/harness-[^/]+\/backend/);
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

  it("the light entry reaches no component, and no component reaches the host of the application", () => {
    /** Files a module imports statically, itself included. */
    function closure(file: string, seen = new Set<string>()): Set<string> {
      if (seen.has(file)) return seen;
      seen.add(file);
      for (const specifier of importsOf(read(file))) {
        if (!specifier.startsWith(".")) continue;
        const target = resolve(dirname(file), specifier.replace(/\.js$/, ""));
        const found = [`${target}.ts`, target].find((path) => existsSync(path) && !path.endsWith(".json"));
        if (found) closure(found, seen);
      }
      return seen;
    }
    const light = [...closure(join(SRC, "ui/shell.ts"))];
    expect(light).toContain(join(SRC, "ui/panels.ts"));
    expect(light.filter((file) => file.endsWith(".component.ts"))).toEqual([]);
    const screens = sourceFiles(join(SRC, "ui/components")).filter((file) => file.endsWith(".component.ts"));
    expect(screens.length).toBeGreaterThan(5);
    for (const screen of screens) {
      const reached = [...closure(screen)];
      expect(reached).not.toContain(join(SRC, "ui/helpers/host.service.ts"));
      expect(reached).not.toContain(join(SRC, "ui/plugin.ts"));
    }
  });

  it("manifest repeats the @panel", () => {
    const { capabilities, settings } = JSON.parse(read(join(PLUGIN, "package.json"))).decaf.plugin;
    const [{ id, title, description, order }] = getPluginContributions(GitSettings, "panel") as PanelContribution[];
    expect(settings).toEqual({ id, title, description, order });
    expect(capabilities).toContain("panels");
  });

  it("PR21 the agent gets no tool for a pull request", () => {
    const bundle = read(join(SRC, "backend/bundle.ts"));
    const registrations = [...bundle.matchAll(/tools\.register\(/g)];
    expect(registrations).toHaveLength(1);
    expect(bundle).toContain("new GitWorktreeTool()");
    expect(bundle).toContain("if (agentTool)");
    for (const file of sourceFiles(join(SRC, "backend"))) {
      const source = read(file);
      expect({ file, login: /gh auth login/.test(source) }).toEqual({
        file,
        login: false,
      });
      expect({ file, token: /gh auth token|--show-token/.test(source) }).toEqual({
        file,
        token: false,
      });
    }
    const parsers = read(join(SRC, "backend/git-parsers.ts"));
    const pushBuilder = /export const pushArgv[\s\S]*?\n\];/.exec(parsers)?.[0] ?? "";
    expect(pushBuilder).toContain("`${head}:refs/heads/${branch}`");
    expect(pushBuilder).not.toMatch(/--force|"-f"|"\+/);
    const service = read(join(SRC, "backend/services/GitPullRequestService.ts"));
    expect(service).not.toMatch(/--force|--force-with-lease/);
    expect(service).not.toMatch(/gh pr create/);
    expect(service).toContain("repos/${owner}/${name}/pulls");
    const ghRunner = read(join(SRC, "backend/gh-runner.ts"));
    expect(ghRunner).not.toMatch(/auth token|--show-token|--force/);
  });

  it("the application names git nowhere and imports no screen of it", () => {
    const app = sourceFiles(join(ROOT, "src/frontend/src/app")).filter(
      (file) => !file.endsWith(".spec.ts") && !file.endsWith("plugins.generated.ts")
    );
    expect(app.filter((file) => /["']@decaf-ts\/harness-git(\/[^"']*)?["']/.test(read(file)))).toEqual([]);
  });
});
