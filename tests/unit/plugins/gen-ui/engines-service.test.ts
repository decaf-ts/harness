import "reflect-metadata";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GenuiAssetService } from "../../../../plugins/gen-ui/src/backend/services/GenuiAssetService";
import { GenuiEngineService } from "../../../../plugins/gen-ui/src/backend/services/GenuiEngineService";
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

describe("genui engines", () => {
  const service = new GenuiEngineService();
  let base = "";
  let directory = "";
  let host: Awaited<ReturnType<typeof archiveHost>>;

  beforeAll(async () => {
    host = await archiveHost({
      "/good": (response) => response.end(good),
      "/changed": (response) => response.end(Buffer.concat([good, Buffer.from("x")])),
      "/missing": (response) => response.writeHead(404).end(),
    });
  });
  afterAll(() => host.close());
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "harness-genui-engines-"));
    directory = join(base, "externals", "genui");
  });
  afterEach(async () => {
    await service.dispose();
    await removeDir(base);
  });

  const engine = (route: string, id = "maplibre"): GenuiEngine => ({
    id: id as GenuiEngine["id"],
    version: "1",
    bytes: good.length,
    host: "127.0.0.1",
    licence: "MIT",
    packages: [
      {
        name: "pkg",
        version: "1.0.0",
        url: `${host.url}${route}`,
        integrity: integrityOf(good),
        files: [
          { name: "a.js", path: "dist/a.js" },
          { name: "a.css", path: "dist/a.css" },
        ],
      },
    ],
  });

  async function install(route: string, options = {}): Promise<GenuiEngineJob> {
    service.configure({ directory, engines: [engine(route)], ...options });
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

  it("installs every missing engine one after the other", async () => {
    service.configure({
      directory,
      engines: [engine("/good", "three"), engine("/good", "maplibre")],
    });
    await service.installMissing();
    expect((await service.list()).map((entry) => entry.state)).toEqual(["installed", "installed"]);
  });
});
