/**
 * @module harness/tests/unit/structure/terminal-plugin-structure.test
 * @summary Guards the layout of the terminal plugin, the first plugin that owns its UI
 * (spec `terminal-plugin-owned-ui`): the exact source tree, the import rules of each layer, the
 * package manifest and the client build wiring.
 */
import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import * as ts from "typescript";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import { TerminalEnvironment } from "../../../plugins/terminal/src/backend/config";
import { TERMINAL_DEFAULTS } from "../../../plugins/terminal/src/shared/constants";
import { TerminalSettings } from "../../../plugins/terminal/src/shared/models/TerminalSettings";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const PLUGIN = join(ROOT, "plugins/terminal");
const SRC = join(PLUGIN, "src");
const FRONTEND = join(ROOT, "src/frontend");

const TREE = [
  "backend/bundle.ts",
  "backend/config.ts",
  "backend/http/TerminalController.ts",
  "backend/http/TerminalSettingsController.ts",
  "backend/index.ts",
  "backend/pty/NodePtyBackend.ts",
  "backend/pty/TerminalPtyService.ts",
  "backend/pty/environment.ts",
  "backend/pty/index.ts",
  "backend/pty/node-pty.d.ts",
  "backend/pty/reap.ts",
  "backend/pty/shell.ts",
  "backend/pty/transcript.ts",
  "backend/pty/types.ts",
  "backend/services/TerminalApprovalService.ts",
  "backend/services/TerminalInteractionService.ts",
  "backend/services/TerminalLiveService.ts",
  "backend/services/TerminalQuestionsService.ts",
  "backend/services/TerminalSettingsService.ts",
  "backend/services/TerminalSurfaceService.ts",
  "backend/tools/ask-user-question.tool.ts",
  "backend/tools/terminal.tools.ts",
  "backend/tools/types.ts",
  "index.ts",
  "shared/constants/defaults.ts",
  "shared/constants/index.ts",
  "shared/constants/tables.ts",
  "shared/contracts.ts",
  "shared/errors.ts",
  "shared/index.ts",
  "shared/interactions.ts",
  "shared/live.ts",
  "shared/models/TerminalInteraction.ts",
  "shared/models/TerminalSettings.ts",
  "shared/settings.ts",
  "ui/README.md",
  "ui/components/terminal/README.md",
  "ui/components/terminal/terminal.component.html",
  "ui/components/terminal/terminal.component.scss",
  "ui/components/terminal/terminal.component.spec.ts",
  "ui/components/terminal/terminal.component.ts",
  "ui/components/terminal/theme.ts",
  "ui/helpers/emulator-access.spec.ts",
  "ui/helpers/emulator-access.ts",
  "ui/helpers/font-list.spec.ts",
  "ui/helpers/font-list.ts",
  "ui/helpers/terminal-colors.spec.ts",
  "ui/helpers/terminal-colors.ts",
  "ui/helpers/terminal-font.spec.ts",
  "ui/helpers/terminal-font.ts",
  "ui/helpers/terminal-keys.spec.ts",
  "ui/helpers/terminal-keys.ts",
  "ui/helpers/terminal-links.spec.ts",
  "ui/helpers/terminal-links.ts",
  "ui/i18n/en.json",
  "ui/i18n/pt.json",
  "ui/ng-package.json",
  "ui/panel/terminal-panel.service.spec.ts",
  "ui/panel/terminal-panel.service.ts",
  "ui/panel/terminal-tabs.ts",
  "ui/panels.ts",
  "ui/plugin.spec.ts",
  "ui/plugin.ts",
  "ui/public-api.spec.ts",
  "ui/public-api.ts",
  "ui/shell.ts",
  "ui/testing/xterm.stub.ts",
  "ui/transport/terminal-live.connection.spec.ts",
  "ui/transport/terminal-live.connection.ts",
  "ui/transport/terminal-pty.client.spec.ts",
  "ui/transport/terminal-pty.client.ts",
  "ui/transport/terminal-pty.transport.ts",
];

const UI_ALLOWED =
  /^(@decaf-ts\/harness\/shared|@decaf-ts\/harness-plugin-sdk\/sse|@decaf-ts\/ui-decorators\/plugin|@harness\/[^/]+|@decaf-ts\/harness-[^/]+\/ui(\/shell)?|@angular\/.+|@ngx-translate\/core|@decaf-ts\/for-angular(\/.+)?)$/;
const SHARED_FORBIDDEN = /^(node:|@nestjs\/|@angular\/|@decaf-ts\/logging(\/|$))/;
const XTERM = ["@xterm/addon-fit", "@xterm/xterm"];

const DOCUMENTS = {
  "AGENTS.md": "plugins/terminal/src/ui",
  "PARITY.md": "plugins/terminal/src/ui",
  "workdocs/ai/skills/harness-ui-components/SKILL.md": "plugins/terminal/src/ui",
  "workdocs/ai/skills/harness-plugin/SKILL.md": "plugins/terminal/src/ui",
  "plugins/terminal/AGENTS.md": "`src/ui/`",
  "plugins/terminal/README.md": "source in `src/ui`",
};

/** One import found in a plugin source file. */
interface SourceImport {
  /** Source file, relative to `plugins/terminal/src`. */
  file: string;
  /** Module specifier as written. */
  specifier: string;
  /** Resolved path relative to `plugins/terminal/src`, for a relative specifier. */
  target?: string;
}

/**
 * List every file of the plugin source tree.
 *
 * @returns {string[]} sorted paths relative to `plugins/terminal/src`.
 */
function sourceTree(): string[] {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(SRC, join(entry.parentPath, entry.name)))
    .sort();
}

/**
 * Collect the static, type-only, re-exported and dynamic imports of one layer.
 *
 * @param {string} layer - folder under `plugins/terminal/src`.
 * @returns {SourceImport[]} every import of the layer.
 */
function importsOf(layer: string): SourceImport[] {
  return sourceTree()
    .filter((file) => file.startsWith(`${layer}/`) && file.endsWith(".ts"))
    .flatMap((file) =>
      ts
        .preProcessFile(readFileSync(join(SRC, file), "utf8"), true, true)
        .importedFiles.map(({ fileName: specifier }) => ({
          file,
          specifier,
          ...(specifier.startsWith(".")
            ? { target: relative(SRC, resolve(SRC, dirname(file), specifier)) }
            : {}),
        }))
    );
}

/**
 * Name the npm packages a layer needs at runtime (specs and `@harness/*` source aliases excluded).
 *
 * @param {string} layer - folder under `plugins/terminal/src`.
 * @returns {string[]} sorted unique package names.
 */
function packagesOf(layer: string): string[] {
  const names = importsOf(layer)
    .filter(
      ({ file, specifier, target }) =>
        target === undefined &&
        !file.endsWith(".spec.ts") &&
        !specifier.startsWith("@harness/") &&
        !isNodeBuiltin(specifier)
    )
    .map(({ specifier }) =>
      specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/")
    );
  return [...new Set(names)].sort();
}

/**
 * Tell whether a specifier is a Node built-in, with or without the `node:` prefix.
 *
 * @param {string} specifier - module specifier.
 * @returns {boolean} `true` for a Node built-in.
 */
function isNodeBuiltin(specifier: string): boolean {
  return specifier.startsWith("node:") || builtinModules.includes(specifier);
}

/**
 * Read a JSON file.
 *
 * @param {string} path - absolute path.
 * @returns {Record<string, any>} the parsed content.
 */
function json(path: string): Record<string, any> {
  return JSON.parse(readFileSync(path, "utf8"));
}

describe("terminal plugin structure", () => {
  it("the plugin source tree is exactly the target tree", () => {
    expect(sourceTree()).toEqual([...TREE].sort());
  });

  it("nothing is left in src/ui/terminal and no live file references it", () => {
    expect(existsSync(join(ROOT, "src/ui/terminal"))).toBe(false);
    const search = spawnSync(
      "git",
      [
        "grep",
        "--untracked",
        "-nE",
        "@harness/terminal|ui/terminal",
        "--",
        ".",
        ...["analisys", "artifacts", "reports", "specs"].map(
          (folder) => `:(exclude)workdocs/ai/${folder}`
        ),
        `:(exclude)${relative(ROOT, __filename)}`,
      ],
      { cwd: ROOT, encoding: "utf8" }
    );
    expect(search.stdout).toBe("");
    // `git grep` exits 1 when it ran and found nothing; any other status is a failed search.
    expect(search.status).toBe(1);
  });

  it("ui imports only shared, core aliases, Angular and for-angular", () => {
    const imports = importsOf("ui");
    expect(imports.length).toBeGreaterThan(0);
    const violations = imports.filter(({ file, specifier, target }) => {
      if (target !== undefined) return !/^(ui|shared)\//.test(target);
      if (specifier === "vitest" && file.endsWith(".spec.ts")) return false;
      return !UI_ALLOWED.test(specifier);
    });
    expect(violations).toEqual([]);
  });

  it("shared imports no Node, Nest, Angular, logging, ui or backend module", () => {
    const imports = importsOf("shared");
    expect(imports.length).toBeGreaterThan(0);
    const violations = imports.filter(({ specifier, target }) =>
      target !== undefined
        ? !target.startsWith("shared/")
        : SHARED_FORBIDDEN.test(specifier) || isNodeBuiltin(specifier)
    );
    expect(violations).toEqual([]);
  });

  it("dependencies hold only what shared imports and the rest are optional peers", () => {
    const manifest = json(join(PLUGIN, "package.json"));
    const dependencies = Object.keys(manifest.dependencies).sort();
    const peers = Object.keys(manifest.peerDependencies);
    expect(dependencies).toEqual(packagesOf("shared"));
    const others = [...packagesOf("backend"), ...packagesOf("ui"), ...XTERM].filter(
      (name) => !dependencies.includes(name)
    );
    expect(peers).toEqual(expect.arrayContaining(others));
    expect(peers.filter((name) => dependencies.includes(name))).toEqual([]);
    for (const name of peers) {
      expect(manifest.peerDependenciesMeta[name]).toEqual({ optional: true });
    }
    const locked = json(join(ROOT, "package-lock.json")).packages["plugins/terminal"];
    expect(locked.dependencies).toEqual(manifest.dependencies);
    expect(locked.peerDependencies).toEqual(manifest.peerDependencies);
    expect(locked.peerDependenciesMeta).toEqual(manifest.peerDependenciesMeta);
    expect(manifest.peerDependencies["node-pty"]).toBe("^1.1.0");
    expect(manifest.peerDependenciesMeta["node-pty"]).toEqual({ optional: true });
  });

  it("every package export maps to a source file the plugin compiles", () => {
    const compiled = ts
      .parseJsonConfigFileContent(
        ts.readConfigFile(join(PLUGIN, "tsconfig.json"), ts.sys.readFile).config,
        ts.sys,
        PLUGIN
      )
      .fileNames.map((file) => relative(SRC, file));
    expect(compiled.filter((file) => file.startsWith("ui/"))).toEqual([]);

    const sources = Object.fromEntries(
      Object.entries(json(join(PLUGIN, "package.json")).exports)
        .filter(([subpath]) => subpath !== "./package.json")
        .map(([subpath, target]) => {
          const files = JSON.stringify(target).match(/\.\/lib\/[^"]+/g) ?? [];
          expect(files).toHaveLength(5);
          const mapped = files.map((file) =>
            file.replace(/^\.\/lib\/(esm|cjs|types)\//, "").replace(/(\.d)?\.[cm]?[jt]s$/, ".ts")
          );
          return [subpath, [...new Set(mapped)]];
        })
    );
    expect(sources).toEqual({
      ".": ["index.ts"],
      "./bundle": ["backend/bundle.ts"],
      "./shared": ["shared/index.ts"],
      "./backend": ["backend/index.ts"],
      "./ui": ["shared/index.ts"],
    });
    expect(compiled).toEqual(expect.arrayContaining(Object.values(sources).flat()));
  });

  it("the settings model and the environment share the same defaults", () => {
    expect(TERMINAL_DEFAULTS).toEqual({
      questions: { enabled: true, timeoutMs: 300_000 },
      approval: { enabled: true, timeoutMs: 300_000 },
      surface: { enabled: true },
      live: {
        maxPerSession: 3,
        graceMs: 30_000,
        transcriptBytes: 1 << 20,
        cols: { default: 80, min: 2, max: 1024 },
        rows: { default: 24, min: 2, max: 1024 },
        fontSize: { default: 12, min: 10, max: 20 },
      },
    });
    const environment = () => {
      const { questions, approval, surface, live } =
        TerminalEnvironment.terminal;
      return {
        questions: { enabled: questions.enabled, timeoutMs: questions.timeoutMs },
        approval: { enabled: approval.enabled, timeoutMs: approval.timeoutMs },
        surface: { enabled: surface.enabled },
        live,
      };
    };
    expect(environment()).toEqual(TERMINAL_DEFAULTS);
    const settings = () => {
      const model = new TerminalSettings();
      return {
        questions: { enabled: model.questionsEnabled, timeoutMs: model.questionTimeoutMs },
        approval: { enabled: model.approvalEnabled, timeoutMs: model.approvalTimeoutMs },
        surface: { enabled: model.surfaceEnabled },
        agentTools: model.agentTools,
        shell: model.shell,
        shellArgs: model.shellArgs,
        fontFamily: model.fontFamily,
        fontSize: model.fontSize,
      };
    };
    expect(settings()).toEqual({
      questions: TERMINAL_DEFAULTS.questions,
      approval: TERMINAL_DEFAULTS.approval,
      surface: TERMINAL_DEFAULTS.surface,
      agentTools: false,
      shell: "",
      shellArgs: "",
      fontFamily: "",
      fontSize: TERMINAL_DEFAULTS.live.fontSize.default,
    });

    process.env.TERMINAL__APPROVAL__TIMEOUT_MS = "80";
    try {
      expect(environment().approval.timeoutMs).toBe(80);
      expect(settings().questions).toEqual(TERMINAL_DEFAULTS.questions);
      expect(settings().approval).toEqual(TERMINAL_DEFAULTS.approval);
      expect(settings().fontSize).toBe(TERMINAL_DEFAULTS.live.fontSize.default);
      expect(TERMINAL_DEFAULTS.approval.timeoutMs).toBe(300_000);
    } finally {
      delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
    }
  });

  it("the manifest repeats the texts and the order of the settings panel", () => {
    const [{ id, title, description, order }] = getPluginContributions(TerminalSettings, "panel");
    expect(json(join(PLUGIN, "package.json")).decaf.plugin.settings).toEqual({ id, title, description, order });
  });

  it("every plugin whose settings page is a form declares it in the manifest", () => {
    for (const folder of readdirSync(join(ROOT, "plugins"))) {
      const file = join(ROOT, "plugins", folder, "src/ui/plugin.ts");
      const source = existsSync(file) ? readFileSync(file, "utf8") : "";
      if (!/readonly settings\b/.test(source) || /readonly layout\b/.test(source)) continue;
      const { settings } = json(join(ROOT, "plugins", folder, "package.json")).decaf.plugin;
      expect({ folder, settings }).toEqual({ folder, settings: expect.objectContaining({ title: expect.any(String) }) });
    }
  });

  it("the frontend configs and Tailwind point at the plugin ui entry", () => {
    const entry = join(SRC, "ui/public-api.ts");
    for (const config of [
      "tsconfig.json",
      "tsconfig.spec.json",
      "src/app/plugins/tsconfig.browser-app.json",
    ]) {
      const { paths } = ts.readConfigFile(join(FRONTEND, config), ts.sys.readFile).config
        .compilerOptions;
      const mapped = paths["@decaf-ts/harness-terminal/ui"]?.map((path: string) =>
        resolve(FRONTEND, path)
      );
      expect({ config, mapped }).toEqual({ config, mapped: [entry] });
    }
    const css = readFileSync(join(FRONTEND, "src/tailwind.css"), "utf8");
    const scanned = [...css.matchAll(/^@source "([^"*]+)/gm)].map(([, path]) =>
      resolve(FRONTEND, "src", path)
    );
    expect(scanned).toContain(join(SRC, "ui"));
  });

  it("C18 the root package declares xterm", () => {
    const { dependencies } = json(join(ROOT, "package.json"));
    expect(dependencies["@xterm/xterm"]).toBe("^6.0.0");
    expect(dependencies["@xterm/addon-fit"]).toBe("^0.11.0");
  });

  it("the light entry reaches no component", () => {
    const static_ = (file: string) =>
      [...readFileSync(join(SRC, file), "utf8").matchAll(/^(?:import|export|\})[^;(]*?from "(\.[^"]+)";/gm)].map(([, path]) => {
        const target = relative(SRC, resolve(SRC, dirname(file), path));
        return target.endsWith(".json") ? target : `${target}.ts`;
      });
    const light = new Set<string>();
    const visit = (file: string): void => {
      const path = existsSync(join(SRC, file)) ? file : file.replace(/\.ts$/, "/index.ts");
      if (light.has(path)) return;
      light.add(path);
      if (path.endsWith(".ts")) static_(path).forEach(visit);
    };
    visit("ui/shell.ts");
    expect([...light]).toEqual(
      expect.arrayContaining(["ui/plugin.ts", "ui/panels.ts", "ui/panel/terminal-panel.service.ts", "ui/i18n/en.json", "shared/settings.ts"])
    );
    expect([...light].filter((file) => file.startsWith("ui/components/"))).toEqual([]);
  });

  it("the documents describe the plugin-owned terminal ui", () => {
    for (const [document, folder] of Object.entries(DOCUMENTS)) {
      const text = readFileSync(join(ROOT, document), "utf8");
      expect({
        document,
        folder: text.includes(folder),
        import: text.includes("@decaf-ts/harness-terminal/ui"),
      }).toEqual({ document, folder: true, import: true });
    }
  });
});
