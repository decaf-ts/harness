import "reflect-metadata";
import { Adapter, ModelService } from "@decaf-ts/core";
import {
  FILES_SETTINGS_ID,
  FilesSettings,
} from "../../../../plugins/files/src/shared/models/FilesSettings";
import type { AtFileSettingsUpdate } from "../../../../plugins/files/src/shared/contracts";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import { readdir } from "node:fs/promises";
import { FilesSettingsService } from "../../../../plugins/files/src/services/FilesSettingsService";
import {
  defaultAtFileSettings,
  DEFAULT_IGNORE_FILES,
} from "../../../../plugins/files/src/defaults";
import { FilesValidationError } from "../../../../plugins/files/src/errors";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const MODEL_SERVICE_ALIAS = "FilesSettingsService";

function resetModelServiceInstance(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  const entry = registry.cache[Symbol.for(MODEL_SERVICE_ALIAS)];
  if (entry) entry.instance = undefined;
}

describe("FilesSettingsService over a real filesystem adapter", () => {
  let root = "";
  let adapter: FilesystemAdapter;
  let alias = "";

  beforeEach(async () => {
    root = await tempDir("harness-files-settings-");
    alias = `harness-files-settings-${Date.now()}-${Math.random()
      .toString(16)
      .slice(2)}`;
    adapter = new FilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      alias
    );
    await adapter.initialize();
    Adapter.setCurrent(alias);
    resetModelServiceInstance();
  });

  afterEach(async () => {
    Adapter.unregister(alias);
    resetModelServiceInstance();
    await removeDir(root);
  });

  it("creates the singleton row from defaults on first read", async () => {
    const service = new FilesSettingsService();
    const settings = await service.get();

    expect(settings).toEqual({
      enabled: true,
      ignoreFiles: [...DEFAULT_IGNORE_FILES],
      ignoreFilesConfigured: false,
      workspaceIgnoreFiles: [],
      ignorePastedMentions: true,
      excludedPatterns: [".DS_Store", "Thumbs.db"],
      compactFolders: false,
      gitGutter: true,
      pinnedApps: [],
      openInPlace: false,
      splitView: true,
      askUnsaved: false,
    });
    await expect(service.get()).resolves.toEqual(settings);
    expect(defaultAtFileSettings()).toMatchObject({ enabled: true });
  });

  it("updates enabled and ignorePastedMentions independently", async () => {
    const service = new FilesSettingsService();

    const disabled = await service.update({ field: "enabled", value: false });
    expect(disabled.enabled).toBe(false);
    expect(disabled.ignorePastedMentions).toBe(true);

    const pastedOff = await service.update({
      field: "ignorePastedMentions",
      value: false,
    });
    expect(pastedOff.enabled).toBe(false);
    expect(pastedOff.ignorePastedMentions).toBe(false);

    await expect(new FilesSettingsService().get()).resolves.toMatchObject({
      enabled: false,
      ignorePastedMentions: false,
    });
  });

  it("normalizes configured global filters and marks them configured", async () => {
    const service = new FilesSettingsService();

    const settings = await service.update({
      field: "ignoreFiles",
      value: [
        "  cache.tmp  ",
        { kind: "regex", pattern: "^test-", caseSensitive: true },
        "CACHE.TMP",
        " ",
      ],
    });

    expect(settings.ignoreFilesConfigured).toBe(true);
    expect(settings.ignoreFiles).toEqual([
      "cache.tmp",
      { kind: "regex", pattern: "^test-", caseSensitive: true },
    ]);
  });

  it("merges workspace filters under the normalized workspace key", async () => {
    const service = new FilesSettingsService();

    const first = await service.update({
      field: "workspaceIgnoreFiles",
      value: [{ workspace: "C:\\Work\\App", ignoreFiles: ["a.txt"] }],
    });
    expect(first.workspaceIgnoreFiles).toEqual([
      { workspace: "C:\\Work\\App", ignoreFiles: ["a.txt"] },
    ]);

    const second = await service.update({
      field: "workspaceIgnoreFiles",
      value: [
        { workspace: "C:\\Work\\App", ignoreFiles: ["a.txt"] },
        { workspace: "c:/work/app/", ignoreFiles: ["A.TXT", "b.txt"] },
        { workspace: "/other", ignoreFiles: ["c.txt"] },
      ],
    });
    expect(second.workspaceIgnoreFiles).toEqual([
      { workspace: "C:\\Work\\App", ignoreFiles: ["a.txt", "b.txt"] },
      { workspace: "/other", ignoreFiles: ["c.txt"] },
    ]);
  });

  it("rejects invalid updates with FilesValidationError", async () => {
    const service = new FilesSettingsService();

    await expect(
      service.update(undefined as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({} as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({ field: "enabled", value: "yes" } as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({
        field: "ignorePastedMentions",
        value: 1,
      } as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({ field: "ignoreFiles", value: "a.txt" } as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({
        field: "workspaceIgnoreFiles",
        value: {},
      } as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({ field: "bogus", value: true } as unknown as never)
    ).rejects.toBeInstanceOf(FilesValidationError);
    await expect(
      service.update({
        field: "ignoreFiles",
        value: [{ kind: "regex", pattern: "(a+)+", caseSensitive: false }],
      })
    ).rejects.toBeInstanceOf(FilesValidationError);
  });

  it("persists through the fs adapter so a fresh adapter over the same root reads it back", async () => {
    const service = new FilesSettingsService();
    await service.update({ field: "enabled", value: false });
    await service.update({
      field: "ignoreFiles",
      value: ["persisted.tmp"],
    });

    const entries = await readdir(root, { recursive: true });
    expect(entries.length).toBeGreaterThan(0);

    const secondAlias = `${alias}-reload`;
    const secondAdapter = new FilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      secondAlias
    );
    await secondAdapter.initialize();
    Adapter.setCurrent(secondAlias);
    resetModelServiceInstance();

    await expect(new FilesSettingsService().get()).resolves.toMatchObject({
      enabled: false,
      ignoreFiles: ["persisted.tmp"],
      ignoreFilesConfigured: true,
    });

    Adapter.unregister(secondAlias);
  });

  it("C13 files settings carry patterns folders gutter and pins", async () => {
    const service = new FilesSettingsService();
    // A row written before the four fields existed reads as the defaults.
    await ModelService.forModel(FilesSettings).create(
      new FilesSettings({
        id: FILES_SETTINGS_ID,
        enabled: true,
        ignoreFiles: [],
        ignoreFilesConfigured: false,
        workspaceIgnoreFiles: [],
        ignorePastedMentions: true,
        updatedAt: Date.now(),
      })
    );
    expect(await service.get()).toMatchObject({
      excludedPatterns: [".DS_Store", "Thumbs.db"],
      compactFolders: false,
      gitGutter: true,
      pinnedApps: [],
      openInPlace: false,
      splitView: true,
      askUnsaved: false,
    });

    await service.update({ field: "excludedPatterns", value: [] });
    await service.update({ field: "compactFolders", value: true });
    await service.update({ field: "gitGutter", value: false });
    await service.update({ field: "pinnedApps", value: ["code"] });
    await service.update({ field: "openInPlace", value: true });
    expect(await service.get()).toMatchObject({
      excludedPatterns: [],
      compactFolders: true,
      gitGutter: false,
      pinnedApps: ["code"],
      openInPlace: true,
      splitView: true,
    });

    const refused: unknown[] = [
      { field: "excludedPatterns", value: Array(65).fill("a") },
      { field: "excludedPatterns", value: ["a".repeat(257)] },
      { field: "excludedPatterns", value: ["a", 1] },
      { field: "pinnedApps", value: [1] },
      { field: "gitGutter", value: "yes" },
      { field: "openInPlace", value: "yes" },
      { field: "unknown", value: true },
    ];
    for (const update of refused) {
      await expect(
        service.update(update as AtFileSettingsUpdate)
      ).rejects.toBeInstanceOf(FilesValidationError);
    }
  });
});
