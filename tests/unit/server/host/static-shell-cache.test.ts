import "reflect-metadata";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  serveStaticShell,
  staticCacheControl,
} from "../../../../src/backend/server/host/StaticShellService";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const IMMUTABLE = "public, max-age=31536000, immutable";
const INDEX = "no-cache, no-store, must-revalidate";
const REVALIDATE = "no-cache";

async function makeShellRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "harness-static-cache-"));
  await writeFile(join(root, "index.html"), "<!doctype html><title>shell</title>", "utf8");
  await writeFile(join(root, "main-ESRGM5AS.js"), "console.log('main');", "utf8");
  await writeFile(join(root, "chunk-ABCD1234.js"), "console.log('chunk');", "utf8");
  await writeFile(join(root, "styles-1234ABCD.css"), "body{}", "utf8");
  await writeFile(join(root, "polyfills-ESRGM5AS.js"), "console.log('polyfills');", "utf8");
  await mkdir(join(root, "media"), { recursive: true });
  await writeFile(join(root, "media", "font-AB12CD34.woff2"), "font", "utf8");
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(root, "assets", "app.js"), "console.log('asset');", "utf8");
  await writeFile(join(root, "assets", "main-ESRGM5AS.js"), "console.log('hashed asset');", "utf8");
  await mkdir(join(root, "desktop"), { recursive: true });
  await writeFile(join(root, "desktop", "main-ESRGM5AS.js"), "console.log('desktop');", "utf8");
  return root;
}

describe("harness static shell cache headers", () => {
  let root = "";

  beforeEach(async () => {
    root = await makeShellRoot();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("marks content-hashed bundle names immutable", async () => {
    for (const requestPath of [
      "/main-ESRGM5AS.js",
      "/chunk-ABCD1234.js",
      "/styles-1234ABCD.css",
      "/polyfills-ESRGM5AS.js",
      "/media/font-AB12CD34.woff2",
    ]) {
      const served = await serveStaticShell({ requestPath }, { root });
      expect(served.status, requestPath).toBe(200);
      expect(served.headers["cache-control"], requestPath).toBe(IMMUTABLE);
    }
  });

  it("never marks the index file or the SPA fallback immutable", async () => {
    for (const requestPath of ["/", "/index.html", "/dashboard/settings"]) {
      const served = await serveStaticShell({ requestPath }, { root });
      expect(served.status, requestPath).toBe(200);
      expect(served.headers["cache-control"], requestPath).toBe(INDEX);
      expect(served.headers["content-type"], requestPath).toContain("text/html");
    }
  });

  it("revalidates every other file, including hashed names under assets/ and desktop/", async () => {
    for (const requestPath of [
      "/assets/app.js",
      "/assets/main-ESRGM5AS.js",
      "/desktop/main-ESRGM5AS.js",
    ]) {
      const served = await serveStaticShell({ requestPath }, { root });
      expect(served.status, requestPath).toBe(200);
      expect(served.headers["cache-control"], requestPath).toBe(REVALIDATE);
    }
  });

  it("keeps the ETag and 304 behaviour with the cache header of the file", async () => {
    const first = await serveStaticShell(
      { requestPath: "/main-ESRGM5AS.js" },
      { root }
    );
    expect(first.headers["cache-control"]).toBe(IMMUTABLE);
    const cached = await serveStaticShell(
      { requestPath: "/main-ESRGM5AS.js", ifNoneMatch: first.headers.etag },
      { root }
    );
    expect(cached.status).toBe(304);
    expect(cached.body).toBeUndefined();
    expect(cached.headers.etag).toBe(first.headers.etag);
    expect(cached.headers["cache-control"]).toBe(IMMUTABLE);

    const page = await serveStaticShell(
      { requestPath: "/dashboard/settings" },
      { root }
    );
    const pageCached = await serveStaticShell(
      { requestPath: "/dashboard/settings", ifNoneMatch: page.headers.etag },
      { root }
    );
    expect(pageCached.status).toBe(304);
    expect(pageCached.headers["cache-control"]).toBe(INDEX);
  });

  it("computes the cache class from a root-relative path", () => {
    expect(staticCacheControl("index.html")).toBe(INDEX);
    expect(staticCacheControl("main-ESRGM5AS.js")).toBe(IMMUTABLE);
    expect(staticCacheControl("assets/main-ESRGM5AS.js")).toBe(REVALIDATE);
    expect(staticCacheControl("desktop/main-ESRGM5AS.js")).toBe(REVALIDATE);
    expect(staticCacheControl("main-esrgm5as.js")).toBe(REVALIDATE);
    expect(staticCacheControl("main-ESRGM5A.js")).toBe(REVALIDATE);
  });
});
