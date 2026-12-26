import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { watch as nodeWatch, type FSWatcher } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Context, Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import {
  FileWatchService,
  normalizeWatchDirs,
  type FileWatchFn,
  type FileWatchStream,
} from "../../../../plugins/files/src/backend/services/FileWatchService";
import { FolderUpdateSource } from "../../../../plugins/files/src/backend/updates/FolderUpdateSource";
import {
  WORKSPACE_FILES_CHANGE_LIMITS,
  WORKSPACE_FOLDER_UPDATES,
  workspaceFolderId,
} from "../../../../plugins/files/src/shared/workspace-files";
import { UpdateSourceService } from "../../../../src/backend/core/updates/UpdateSourceService";
import { updateTopic } from "../../../../src/shared/updates";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, test, expect, beforeEach, afterEach } from "vitest";

function resetService(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextFrame(
  stream: FileWatchStream,
  timeoutMs = 1500
): Promise<readonly string[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error("timed out waiting for a change frame"));
    }, timeoutMs);
    const off = stream.onDirsChanged((dirs) => {
      clearTimeout(timer);
      off();
      resolve(dirs);
    });
  });
}

describe("file watch service", () => {
  const roots: string[] = [];
  let allowedRoot = "";
  let workspaceRoot = "";
  let registry: WorkspaceRegistry;
  let workspaceId = "";
  const streams: FileWatchStream[] = [];
  let service: FileWatchService;
  const context = new Context().accumulate({ logger: Logging.get() });

  type WatchStats = {
    opened: Map<string, number>;
    closed: Map<string, number>;
  };
  let stats: WatchStats;
  let watchFn: FileWatchFn;

  beforeEach(async () => {
    allowedRoot = await tempDir("harness-files-watch-allowed-");
    roots.push(allowedRoot);
    workspaceRoot = join(allowedRoot, "workspace");
    await mkdir(workspaceRoot);
    await mkdir(join(workspaceRoot, "src"));
    await mkdir(join(workspaceRoot, "sub"));
    await mkdir(join(workspaceRoot, "shared"));
    resetService("harness-workspace-registry");
    registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    await registry.initialize(
      {},
      {
        adapter: "ram",
        alias: `harness-files-watch-${randomUUID()}`,
        watch: false,
        allowedRoots: [allowedRoot],
      }
    );
    const created = await registry.create({
      path: workspaceRoot,
      title: "Watch",
    });
    workspaceId = created.workspace.workspaceId;
    stats = { opened: new Map(), closed: new Map() };
    const bump = (map: Map<string, number>, key: string): void => {
      map.set(key, (map.get(key) ?? 0) + 1);
    };
    watchFn = (path, options, listener) => {
      bump(stats.opened, path);
      const watcher: FSWatcher = nodeWatch(path, options, listener);
      const close = watcher.close.bind(watcher);
      watcher.close = () => {
        bump(stats.closed, path);
        close();
      };
      return watcher;
    };
    service = new FileWatchService().configure({ watch: watchFn });
  });

  afterEach(async () => {
    for (const stream of streams) stream.close();
    streams.length = 0;
    service.closeAll(context);
    service.reset();
    await registry.dispose();
    resetService("harness-workspace-registry");
    while (roots.length) await removeDir(roots.pop() as string);
  });

  function open(rawDirs: unknown): Promise<FileWatchStream> {
    return service.openChanges(workspaceId, rawDirs, context).then((stream) => {
      streams.push(stream);
      return stream;
    });
  }

  test("C18 watcher reports named directories only coalesces and closes on last unsubscribe", async () => {
    const rootStream = await open(".");
    const first = nextFrame(rootStream);
    await writeFile(join(workspaceRoot, "a.txt"), "a");
    expect(await first).toEqual(["."]);

    const frames: Array<readonly string[]> = [];
    rootStream.onDirsChanged((dirs) => frames.push(dirs));
    await writeFile(join(workspaceRoot, "sub", "nested.txt"), "nested");
    await wait(350);
    expect(frames).toEqual([]);

    const srcStream = await open(["src"]);
    const srcFrame = nextFrame(srcStream);
    await writeFile(join(workspaceRoot, "src", "b.ts"), "b");
    expect(await srcFrame).toEqual(["src"]);

    await wait(250);
    frames.length = 0;
    const burst = nextFrame(rootStream);
    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        writeFile(join(workspaceRoot, `burst-${index}.txt`), "x")
      )
    );
    expect(await burst).toEqual(["."]);
    await wait(300);
    expect(frames).toEqual([["."]]);

    const sharedPath = join(workspaceRoot, "shared");
    const openedBefore = stats.opened.get(sharedPath) ?? 0;
    const closedBefore = stats.closed.get(sharedPath) ?? 0;
    const sharedA = await open(["shared"]);
    const sharedB = await open(["shared"]);
    expect(stats.opened.get(sharedPath) ?? 0).toBe(openedBefore + 1);

    const sharedFrame = nextFrame(sharedA);
    await writeFile(join(sharedPath, "c.txt"), "c");
    expect(await sharedFrame).toEqual(["shared"]);

    await wait(250);
    sharedA.close();
    expect(stats.closed.get(sharedPath) ?? 0).toBe(closedBefore);
    sharedB.close();
    expect(stats.closed.get(sharedPath) ?? 0).toBe(closedBefore + 1);
  });

  test("C17 a workspace takes 1024 watched folders and 65 pages of one folder count as one", async () => {
    expect(WORKSPACE_FILES_CHANGE_LIMITS.maxStreamsPerWorkspace).toBe(1024);
    const updates = new UpdateSourceService();
    const takeBack = updates.register(new FolderUpdateSource(service, context));
    const topic = updateTopic(WORKSPACE_FOLDER_UPDATES, workspaceFolderId(workspaceId, "."));
    for (let page = 0; page < 65; page++) updates.follow(`page-${page}`, [topic]);
    await wait(200);
    // One stream is taken by the 65 pages, so 1023 more fit.
    for (let index = 0; index < 1023; index++) await open(".");
    await expect(open(".")).rejects.toMatchObject({ code: 429 });
    takeBack();
    updates.stop();
  });

  test("normalizeWatchDirs validates relative directories and caps them at 64", () => {
    expect(normalizeWatchDirs(".")).toEqual(["."]);
    expect(normalizeWatchDirs(["./src/", "src"])).toEqual(["src"]);
    expect(normalizeWatchDirs(["a/b"])).toEqual(["a/b"]);
    expect(() => normalizeWatchDirs(undefined)).toThrow(/At least one/);
    expect(() => normalizeWatchDirs([])).toThrow(/At least one/);
    expect(() => normalizeWatchDirs("")).toThrow(/must not be empty/);
    expect(() => normalizeWatchDirs("/etc")).toThrow(/workspace-relative/);
    expect(() => normalizeWatchDirs("../x")).toThrow(/must not contain/);
    expect(() => normalizeWatchDirs("a\0b")).toThrow(/NUL/);
    expect(() =>
      normalizeWatchDirs(Array.from({ length: 65 }, (_, i) => `d${i}`))
    ).toThrow(/At most 64/);
  });
});
