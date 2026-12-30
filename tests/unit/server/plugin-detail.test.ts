/**
 * @module harness/tests/unit/server/plugin-detail.test
 * @summary Unit coverage for the SAA-3423 plugin-detail redaction: the
 * description, README, CHANGELOG, and status error assembled by
 * `buildPluginDetail` must redact token-shaped strings while preserving the
 * surrounding documentation text.
 */

import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { REDACTED } from "@decaf-ts/harness-plugin-sdk";
import { buildPluginDetail } from "../../../src/backend/server/controllers/plugin-detail";
import type { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const SK_TOKEN = `sk-${"tokenredaction0123456789abcdef".slice(0, 24)}`;

function fakeLoader(status: PluginStatus): PluginLoaderService {
  return {
    async status() {
      return [status];
    },
  } as unknown as PluginLoaderService;
}

function fakeContributions(): ContributionRegistry {
  return {
    contributions() {
      return [];
    },
  } as unknown as ContributionRegistry;
}

describe("buildPluginDetail redaction (SAA-3423)", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), "plugin-detail-redaction-"));
  });

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  async function writePluginFiles(): Promise<void> {
    await fs.writeFile(
      join(directory, "package.json"),
      `${JSON.stringify(
        {
          name: "redaction-demo",
          version: "1.0.0",
          description: `A demo plugin that authenticates with ${SK_TOKEN} for access`,
          decaf: {
            plugin: {
              id: "redaction-demo",
              apiVersion: 2,
              capabilities: ["tools"],
            },
          },
        },
        null,
        2
      )}\n`
    );
    await fs.writeFile(
      join(directory, "README.md"),
      `# Redaction Demo\n\nPaste your key ${SK_TOKEN} to configure the plugin.\n`
    );
    await fs.writeFile(
      join(directory, "CHANGELOG.md"),
      `## 1.0.0\n\n- Rotated ${SK_TOKEN} in the config example.\n`
    );
  }

  function detailFor(): Promise<Awaited<ReturnType<typeof buildPluginDetail>>> {
    const status: PluginStatus = {
      name: "redaction-demo",
      version: "1.0.0",
      directory,
      bundles: ["./dist/index.js"],
      enabled: false,
      trustModel: "process",
      error: `failed to load plugin with ${SK_TOKEN} in its manifest`,
    };
    return buildPluginDetail(
      fakeLoader(status),
      fakeContributions(),
      "redaction-demo",
      undefined
    );
  }

  it("redacts the description while keeping the surrounding text", async () => {
    await writePluginFiles();
    const detail = await detailFor();

    expect(detail.description).toContain(REDACTED);
    expect(detail.description).toContain("A demo plugin that authenticates with");
    expect(detail.description).toContain("for access");
    expect(detail.description).not.toContain(SK_TOKEN);
  });

  it("redacts the README while keeping the surrounding text", async () => {
    await writePluginFiles();
    const detail = await detailFor();

    expect(detail.readme).toContain(REDACTED);
    expect(detail.readme).toContain("# Redaction Demo");
    expect(detail.readme).toContain("to configure the plugin.");
    expect(detail.readme).not.toContain(SK_TOKEN);
  });

  it("redacts the CHANGELOG while keeping the surrounding text", async () => {
    await writePluginFiles();
    const detail = await detailFor();

    expect(detail.changelog).toContain(REDACTED);
    expect(detail.changelog).toContain("Rotated");
    expect(detail.changelog).toContain("in the config example.");
    expect(detail.changelog).not.toContain(SK_TOKEN);
  });

  it("redacts the status error while keeping the surrounding text", async () => {
    await writePluginFiles();
    const detail = await detailFor();

    expect(detail.error).toContain(REDACTED);
    expect(detail.error).toContain("failed to load plugin with");
    expect(detail.error).toContain("in its manifest");
    expect(detail.error).not.toContain(SK_TOKEN);
  });
});

describe("board plugin detail (SAA-3552)", () => {
  it("serves the checked-in board README for the extensions detail page", async () => {
    const status: PluginStatus = {
      name: "@decaf-ts/harness-board",
      id: "board",
      version: "0.2.1",
      directory: resolve(__dirname, "../../../plugins/board"),
      bundles: ["base", "web-app"],
      enabled: true,
      trustModel: "process",
    };

    const detail = await buildPluginDetail(
      fakeLoader(status),
      fakeContributions(),
      "@decaf-ts/harness-board",
      undefined
    );

    expect(detail.id).toBe("board");
    expect(detail.readme).toContain("# @decaf-ts/harness-board");
    expect(detail.readme).toContain("Agent board");
    expect(detail.readmeTruncated).toBe(false);
  });
});
