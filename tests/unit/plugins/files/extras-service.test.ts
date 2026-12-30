import "reflect-metadata";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FilesExtrasController } from "../../../../plugins/files/src/backend/http/FilesExtrasController";
import { FilesExtrasService } from "../../../../plugins/files/src/backend/services/FilesExtrasService";
import {
  FilesConflictError,
  FilesForbiddenError,
  FilesNotFoundError,
} from "../../../../plugins/files/src/shared/errors";
import type { FilesExtra, FilesExtraJob } from "../../../../plugins/files/src/shared/extras";
import { removeDir, tempDir } from "../../core/tools/support";
import { archive, archiveHost, testExtra } from "./extras-support";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

const good = archive(
  { "package/dist/a.js": "export default 1;", "package/../x": "no", "package/other": "no" },
  ["package/dist/link"]
);

describe("files extras", () => {
  const service = new FilesExtrasService();
  let base = "";
  let directory = "";
  let host: Awaited<ReturnType<typeof archiveHost>>;

  beforeAll(async () => {
    host = await archiveHost({
      "/good": (response) => response.end(good),
      "/changed": (response) => response.end(Buffer.concat([good, Buffer.from("x")])),
      "/moved": (response) => response.writeHead(302, { location: "/good" }).end(),
      "/stall": (response) => void response.writeHead(200).write(good.subarray(0, 5)),
    });
  });
  afterAll(() => host.close());
  beforeEach(async () => {
    base = await tempDir("harness-files-extras-");
    directory = join(base, "externals", "files");
  });
  afterEach(async () => {
    await service.dispose();
    await removeDir(base);
  });

  const extra = (route: string, id = "pdf"): FilesExtra => testExtra(`${host.url}${route}`, good, id);

  /** Installs one extra from `route` and returns the final job state. */
  async function install(route: string, options = {}): Promise<FilesExtraJob> {
    service.configure({ directory, extras: [extra(route)], ...options });
    const done = new Promise<FilesExtraJob>((resolve) => {
      const off = service.subscribe((job) => {
        if (job.state === "ready" || job.state === "failed") {
          queueMicrotask(() => off());
          resolve(job);
        }
      });
    });
    expect((await service.install("pdf")).started).toBe(true);
    return done;
  }
  const state = async () => (await service.list())[0].state;

  it("C58 an extra is verified before it is opened", async () => {
    expect((await install("/good")).state).toBe("ready");
    // Listed at once: the job is over when it says so.
    expect(await state()).toBe("installed");
    expect((await service.file("pdf", "a.js")).toString()).toBe("export default 1;");
    // Only the listed file and the marker exist, nothing outside the extras folder.
    expect((await readdir(join(directory, "pdf", "1"))).sort()).toEqual(["INSTALLED.json", "a.js"]);
    expect(await readdir(base)).toEqual(["externals"]);
    expect(await readdir(join(directory, "pdf"))).toEqual(["1"]);

    for (const [route, options, code] of [
      ["/changed", {}, "integrity"],
      ["/moved", {}, "network"],
      ["/missing", {}, "network"],
      ["/good", { maxBytes: 10 }, "too-large"],
      ["/stall", { timeoutMs: 100 }, "timeout"],
    ] as const) {
      expect([route, await install(route, options)]).toEqual([route, { id: "pdf", state: "failed", code }]);
      expect(await state()).toBe("installed");
      expect(await readdir(join(directory, "pdf"))).toEqual(["1"]);
    }

    service.configure({ directory, extras: [extra("/stall"), extra("/good", "word")] });
    expect((await service.install("pdf")).started).toBe(true);
    expect((await service.install("pdf")).started).toBe(false);
    await expect(service.install("word")).rejects.toBeInstanceOf(FilesConflictError);
    await expect(service.remove("pdf")).rejects.toBeInstanceOf(FilesConflictError);
    expect(await state()).toBe("installing");
    expect(await service.cancel("pdf")).toEqual({ id: null, state: "idle" });
    expect(await readdir(join(directory, "pdf"))).toEqual(["1"]);

    await writeFile(join(directory, "pdf", "1", "a.js"), "changed");
    expect(await state()).toBe("damaged");
    await expect(service.file("pdf", "a.js")).rejects.toBeInstanceOf(FilesConflictError);
    await expect(service.file("pdf", "INSTALLED.json")).rejects.toBeInstanceOf(FilesNotFoundError);
    await expect(service.install("nope")).rejects.toBeInstanceOf(FilesNotFoundError);
    expect(await service.remove("pdf")).toEqual({ id: "pdf", state: "absent" });
    await expect(service.file("pdf", "a.js")).rejects.toBeInstanceOf(FilesNotFoundError);
    await expect(readFile(join(directory, "pdf", "1", "a.js"))).rejects.toThrow();
  });

  it("C59 extras routes keep installs local before any lookup", async () => {
    const controller = new FilesExtrasController({} as any);
    const peer = { socket: { remoteAddress: "10.0.0.7" } };
    const response = { status: () => undefined } as any;
    await expect(controller.install("nope", peer, response)).rejects.toBeInstanceOf(FilesForbiddenError);
    expect(() => controller.cancel("nope", peer)).toThrow(FilesForbiddenError);
    expect(() => controller.remove("nope", peer)).toThrow(FilesForbiddenError);
  });
});
