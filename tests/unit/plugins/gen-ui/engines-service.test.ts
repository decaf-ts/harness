import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GenuiAssetService } from "../../../../plugins/gen-ui/src/backend/services/GenuiAssetService";
import { GenuiEngineService } from "../../../../plugins/gen-ui/src/backend/services/GenuiEngineService";
import { GenuiEnginesController } from "../../../../plugins/gen-ui/src/backend/http/GenuiEnginesController";
import { GenuiEngineFailure } from "../../../../plugins/gen-ui/src/shared/errors";
import type { GenuiEngine, GenuiEngineJob } from "../../../../plugins/gen-ui/src/shared/engines";
import { archive, archiveHost, integrityOf } from "../files/extras-support";
import { removeDir } from "../../core/tools/support";
import { afterEach, beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";

const good = archive({
  "package/dist/a.js": "export default 1;",
  "package/dist/a.css": "body { color: red; }",
  "package/other": "no",
});
const hostile = archive(
  {
    "package/dist/a.js": "export default 1;",
    "package/dist/a.css": "body { color: red; }",
    "package/../escape.js": "escaped",
    "package/../../outside.js": "escaped",
  },
  ["package/dist/link.js", "package/dist/a.js"]
);
const linkOnly = archive({ "package/other": "no" }, ["package/dist/a.js", "package/dist/a.css"]);

describe("genui engines", () => {
  const service = new GenuiEngineService();
  let base = "";
  let directory = "";
  let slowDownloads = 0;
  let host: Awaited<ReturnType<typeof archiveHost>>;

  beforeAll(async () => {
    host = await archiveHost({
      "/good": (response) => response.end(good),
      "/slow": (response) => {
        slowDownloads += 1;
        setTimeout(() => response.end(good), 60);
      },
      "/changed": (response) => response.end(Buffer.concat([good, Buffer.from("x")])),
      "/missing": (response) => response.writeHead(404).end(),
      "/hostile": (response) => response.end(hostile),
      "/link-only": (response) => response.end(linkOnly),
    });
  });
  afterAll(() => host.close());
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "harness-genui-engines-"));
    directory = join(base, "externals", "genui");
    slowDownloads = 0;
  });
  afterEach(async () => {
    await service.dispose();
    await removeDir(base);
  });

  const engine = (
    route: string,
    id = "maplibre",
    bytes: Buffer = good
  ): GenuiEngine => ({
    id: id as GenuiEngine["id"],
    version: "1",
    bytes: bytes.length,
    host: "127.0.0.1",
    licence: "MIT",
    packages: [
      {
        name: "pkg",
        version: "1.0.0",
        url: `${host.url}${route}`,
        integrity: integrityOf(bytes),
        files: [
          { name: "a.js", path: "dist/a.js" },
          { name: "a.css", path: "dist/a.css" },
        ],
      },
    ],
  });

  async function install(
    route: string,
    options = {},
    bytes: Buffer = good
  ): Promise<GenuiEngineJob> {
    service.configure({ directory, engines: [engine(route, "maplibre", bytes)], ...options });
    const done = new Promise<GenuiEngineJob>((resolve) => {
      const off = service.subscribe((job) => {
        if (job.state === "ready" || job.state === "failed") {
          queueMicrotask(() => off());
          resolve(job);
        }
      });
    });
    expect((await service.install("maplibre")).started).toBe(true);
    return done;
  }
  const state = async () => (await service.list())[0].state;

  it("verifies an engine before serving and keeps only the listed files", async () => {
    expect((await install("/good")).state).toBe("ready");
    expect(await state()).toBe("installed");
    expect((await service.file("maplibre", "a.js")).toString()).toBe("export default 1;");
    expect((await service.file("maplibre", "a.css")).toString()).toBe("body { color: red; }");
    expect(readdirSync(join(directory, "maplibre", "1")).sort()).toEqual(["INSTALLED.json", "a.css", "a.js"]);

    expect(await install("/changed")).toEqual({ id: "maplibre", state: "failed", code: "integrity" });
    expect(await state()).toBe("installed");
    expect(await install("/missing")).toEqual({ id: "maplibre", state: "failed", code: "network" });
    expect(await install("/good", { maxBytes: 10 })).toEqual({ id: "maplibre", state: "failed", code: "too-large" });
  });

  it("serves the installed files through the asset route, CSS included, and refuses a damaged one", async () => {
    await install("/good");
    const assets = new GenuiAssetService();
    assets.configure(join(base, "absent"));
    assets.useEngines(service);

    expect((await assets.read("a.js")).contentType).toBe("text/javascript; charset=utf-8");
    const css = await assets.read("a.css");
    expect(css.contentType).toBe("text/css; charset=utf-8");
    expect(css.body.toString()).toBe("body { color: red; }");

    writeFileSync(join(directory, "maplibre", "1", "a.js"), "tampered");
    expect(await state()).toBe("damaged");
    await expect(assets.read("a.js")).rejects.toThrow();
    await expect(service.file("maplibre", "a.js")).rejects.toBeInstanceOf(GenuiEngineFailure);

    expect(await service.remove("maplibre")).toEqual({ id: "maplibre", state: "absent" });
    expect(await state()).toBe("absent");
  });

  it("keeps a package-folder engine when the installed copy is still absent", async () => {
    const legacy = join(base, "legacy");
    mkdirSync(legacy, { recursive: true });
    writeFileSync(join(legacy, "a.js"), "export default 2;");
    service.configure({ directory, engines: [engine("/good")] });
    const assets = new GenuiAssetService();
    assets.configure(legacy);
    assets.useEngines(service);

    expect((await assets.read("a.js")).body.toString()).toBe("export default 2;");
    expect((await service.list())[0].state).toBe("absent");
  });

  it("never keeps a path out of the folder or a link from a hostile archive", async () => {
    expect(await install("/hostile", {}, hostile)).toEqual({ id: "maplibre", state: "ready" });
    expect(readdirSync(join(directory, "maplibre", "1")).sort()).toEqual(["INSTALLED.json", "a.css", "a.js"]);
    for (const path of [
      join(directory, "maplibre", "escape.js"),
      join(directory, "maplibre", "link.js"),
      join(base, "escape.js"),
      join(base, "outside.js"),
    ]) {
      expect(existsSync(path), path).toBe(false);
    }

    await service.remove("maplibre");
    expect(await install("/link-only", {}, linkOnly)).toEqual({
      id: "maplibre",
      state: "failed",
      code: "failed",
    });
    expect(await state()).toBe("absent");
    expect(existsSync(join(directory, "maplibre", "1"))).toBe(false);
  });

  it("ensure installs only the engine asked for, once for concurrent callers", async () => {
    service.configure({
      directory,
      engines: [engine("/slow", "maplibre"), engine("/slow", "three")],
    });
    const [first, second] = await Promise.all([
      service.ensure("maplibre"),
      service.ensure("maplibre"),
    ]);
    expect([first.state, second.state]).toEqual(["ready", "ready"]);
    expect(slowDownloads).toBe(1);
    expect((await service.list()).map((entry) => entry.state)).toEqual(["installed", "absent"]);

    expect(await service.ensure("maplibre")).toEqual({ id: "maplibre", state: "ready" });
    expect(slowDownloads).toBe(1);
  });

  it("ensure shares one download between two services on the same folder", async () => {
    const other = new GenuiEngineService();
    const options = { directory, engines: [engine("/slow")] };
    service.configure(options);
    other.configure(options);
    try {
      const [first, second] = await Promise.all([
        service.ensure("maplibre"),
        other.ensure("maplibre"),
      ]);
      expect([first.state, second.state]).toEqual(["ready", "ready"]);
      expect(slowDownloads).toBe(1);
      expect((await service.list())[0].state).toBe("installed");
    } finally {
      await other.dispose();
    }
  });

  it("ensure reports an offline failure and installs on a later try", async () => {
    service.configure({ directory, engines: [engine("/missing")] });
    expect(await service.ensure("maplibre")).toEqual({
      id: "maplibre",
      state: "failed",
      code: "network",
    });
    expect(await state()).toBe("absent");

    service.configure({ directory, engines: [engine("/good")] });
    expect(await service.ensure("maplibre")).toEqual({ id: "maplibre", state: "ready" });
    expect(await state()).toBe("installed");
  });

  it("settings install, cancel and remove stay local-machine only", async () => {
    const controller = new GenuiEnginesController({} as any);
    const peer = { socket: { remoteAddress: "10.0.0.7" } };
    const response = { status: () => response } as any;
    await expect(controller.install("nope", peer, response)).rejects.toThrow(
      /local machine only/
    );
    expect(() => controller.cancel("nope", peer)).toThrow(/local machine only/);
    expect(() => controller.remove("nope", peer)).toThrow(/local machine only/);
  });
});
