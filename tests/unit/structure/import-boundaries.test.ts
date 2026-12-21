import { resolve } from "node:path";
import { ESLint } from "eslint";

const ROOT = resolve(__dirname, "../../..");
// ESLint 10 resolves the config from each file's directory, so the frontend
// probes would otherwise load src/frontend/eslint.config.mjs; pin the root
// config, which owns the folder boundary blocks under test.
const eslint = new ESLint({
  cwd: ROOT,
  overrideConfigFile: resolve(ROOT, "eslint.config.js"),
});

/**
 * Lint one synthetic import and report whether the folder boundary rule fired.
 *
 * @param {string} filePath - repository-relative path the config matches against.
 * @param {string} source - synthetic TypeScript source.
 * @returns {Promise<boolean>} true when `no-restricted-imports` reported it.
 */
async function restricted(filePath: string, source: string): Promise<boolean> {
  const [result] = await eslint.lintText(source, {
    filePath: resolve(ROOT, filePath),
  });
  return result.messages.some(
    (message) => message.ruleId === "no-restricted-imports"
  );
}

describe("src-boundaries import rules", () => {
  it("C3 src/shared rejects node, Nest, Angular and paths leaving the folder", async () => {
    expect(
      await restricted(
        "src/shared/probe.ts",
        'import { readFile } from "node:fs";'
      )
    ).toBe(true);
    expect(
      await restricted(
        "src/shared/probe.ts",
        'import { Module } from "@nestjs/common";'
      )
    ).toBe(true);
    expect(
      await restricted(
        "src/shared/probe.ts",
        'import { Component } from "@angular/core";'
      )
    ).toBe(true);
    expect(
      await restricted(
        "src/shared/probe.ts",
        'import { HarnessError } from "../core/errors";'
      )
    ).toBe(true);
    expect(
      await restricted(
        "src/shared/session/probe.ts",
        'import { HarnessError } from "../../core/errors";'
      )
    ).toBe(true);
    expect(
      await restricted("src/shared/probe.ts", 'import * as x from "..";')
    ).toBe(true);
    expect(
      await restricted("src/shared/session/probe.ts", 'import * as x from "../..";')
    ).toBe(true);
    expect(
      await restricted(
        "src/shared/probe.ts",
        'import { Model } from "@decaf-ts/decorator-validation";'
      )
    ).toBe(false);
    expect(
      await restricted(
        "src/shared/session/probe.ts",
        'import { HarnessError } from "../errors";'
      )
    ).toBe(false);
  });

  it("C5 src/core rejects sibling folders and harness packages", async () => {
    for (const specifier of [
      "../server/env",
      "../../server/bootstrap",
      "../plugins/types",
      "../sdk/server",
      "../acp/server",
      "../cli/index",
      "../server",
      "../plugins",
      "../sdk",
      "../acp",
      "../cli",
      "../../src/server/bootstrap",
      "@decaf-ts/harness-genui",
    ]) {
      expect(
        await restricted("src/core/probe.ts", `import * as x from "${specifier}";`)
      ).toBe(true);
    }
    expect(
      await restricted("src/core/probe.ts", 'import * as x from "../shared/errors";')
    ).toBe(false);
    expect(
      await restricted(
        "src/core/probe.ts",
        'import * as x from "@decaf-ts/decorator-validation";'
      )
    ).toBe(false);
  });

  it("C6 src/plugins rejects server, sdk, acp and cli", async () => {
    for (const specifier of [
      "../server/env",
      "../../server/bootstrap",
      "../sdk/server",
      "../acp/server",
      "../cli/index",
      "../server",
    ]) {
      expect(
        await restricted(
          "src/plugins/probe.ts",
          `import * as x from "${specifier}";`
        )
      ).toBe(true);
    }
    expect(
      await restricted(
        "src/plugins/probe.ts",
        'import * as x from "../core/agent/AgentLoopService";'
      )
    ).toBe(false);
    expect(
      await restricted(
        "src/plugins/probe.ts",
        'import * as x from "@decaf-ts/harness-plugin-sdk";'
      )
    ).toBe(false);
  });

  it("C7 src/server rejects sdk, acp and cli", async () => {
    for (const specifier of [
      "../sdk/server",
      "../acp/server",
      "../cli/index",
      "../sdk",
    ]) {
      expect(
        await restricted(
          "src/server/probe.ts",
          `import * as x from "${specifier}";`
        )
      ).toBe(true);
    }
    expect(
      await restricted("src/server/probe.ts", 'import * as x from "../plugins/types";')
    ).toBe(false);
    expect(
      await restricted("src/server/probe.ts", 'import * as x from "../core/config";')
    ).toBe(false);
    expect(
      await restricted("src/server/probe.ts", 'import * as x from "../shared/errors";')
    ).toBe(false);
  });

  it("C8 src/sdk rejects acp and cli", async () => {
    for (const specifier of ["../acp/server", "../cli/index", "../acp"]) {
      expect(
        await restricted("src/sdk/probe.ts", `import * as x from "${specifier}";`)
      ).toBe(true);
    }
    expect(
      await restricted(
        "src/sdk/probe.ts",
        'import * as x from "../server/bootstrap";'
      )
    ).toBe(false);
    expect(
      await restricted("src/sdk/probe.ts", 'import * as x from "../core/agent/AgentLoopService";')
    ).toBe(false);
    expect(
      await restricted("src/sdk/probe.ts", 'import * as x from "../shared/errors";')
    ).toBe(false);
  });

  it("C9 src/acp rejects core, server and plugins", async () => {
    for (const specifier of [
      "../core/errors",
      "../server/bootstrap",
      "../plugins/types",
      "../server",
      "../plugins",
    ]) {
      expect(
        await restricted("src/acp/probe.ts", `import * as x from "${specifier}";`)
      ).toBe(true);
    }
    expect(
      await restricted("src/acp/probe.ts", 'import * as x from "../sdk/server";')
    ).toBe(false);
    expect(
      await restricted("src/acp/probe.ts", 'import * as x from "../shared/errors";')
    ).toBe(false);
  });

  it("C10 src/cli rejects plugins and core", async () => {
    for (const specifier of [
      "../plugins/PluginLoaderService",
      "../core/agent/AgentLoopService",
      "../plugins",
    ]) {
      expect(
        await restricted("src/cli/probe.ts", `import * as x from "${specifier}";`)
      ).toBe(true);
    }
    for (const specifier of [
      "../server/bootstrap",
      "../sdk/server",
      "../acp/server",
      "../shared/errors",
    ]) {
      expect(
        await restricted("src/cli/probe.ts", `import * as x from "${specifier}";`)
      ).toBe(false);
    }
  });

  it("C11 frontend rejects runtime folders and plugin backends", async () => {
    for (const specifier of [
      "../../../../src/core/agent/Agent",
      "../../../../src/core/errors",
      "../../../../src/plugins/types",
      "../../../../src/server/bootstrap",
      "../../../../src/sdk/server",
      "../../../../src/acp/server",
      "../../../../src/cli/index",
      "../../../../src/plugins",
      "../../../../src/server",
      "@decaf-ts/harness-genui/backend",
    ]) {
      expect(
        await restricted(
          "src/frontend/src/app/probe.ts",
          `import * as x from "${specifier}";`
        )
      ).toBe(true);
    }
    expect(
      await restricted(
        "src/frontend/src/app/probe.ts",
        'import * as x from "@decaf-ts/harness/shared";'
      )
    ).toBe(false);
    expect(
      await restricted(
        "src/frontend/src/app/probe.ts",
        'import * as x from "@decaf-ts/harness-genui/ui";'
      )
    ).toBe(false);
  });

  it("C11b frontend rejects short climbs to runtime folders from real app depths", async () => {
    const probes: Array<[string, string[]]> = [
      [
        "src/frontend/src/app/probe.ts",
        [
          "../../../core/errors",
          "../../../core",
          "../../../server/bootstrap",
          "../../../server",
          "../../../sdk/server",
          "../../../sdk",
          "../../../acp/server",
          "../../../acp",
          "../../../cli/index",
          "../../../cli",
        ],
      ],
      [
        "src/frontend/src/app/pages/chat/probe.ts",
        [
          "../../../../../core/errors",
          "../../../../../core",
          "../../../../../server/bootstrap",
          "../../../../../server",
          "../../../../../sdk/server",
          "../../../../../sdk",
          "../../../../../acp/server",
          "../../../../../acp",
          "../../../../../cli/index",
          "../../../../../cli",
        ],
      ],
    ];
    for (const [filePath, specifiers] of probes) {
      for (const specifier of specifiers) {
        expect(
          await restricted(filePath, `import * as x from "${specifier}";`)
        ).toBe(true);
      }
    }
    expect(
      await restricted(
        "src/frontend/src/app/pages/chat/probe.ts",
        'import * as x from "../../plugins/contribution-registry";'
      )
    ).toBe(false);
    expect(
      await restricted(
        "src/frontend/src/app/pages/plugins/probe.ts",
        'import * as x from "../../../../../../plugins/creator/src/shared/models/CreatorSettingsModel";'
      )
    ).toBe(false);
  });
});
