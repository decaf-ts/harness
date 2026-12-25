import "reflect-metadata";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  STATIC_SHELL_MIME,
  StaticShellService,
  decodeStaticPath,
  resolveStaticTarget,
  serveStaticShell,
  staticEtag,
} from "../../../../src/backend/server/host/StaticShellService";
import { HostError } from "../../../../src/backend/server/host/errors";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function makeShellRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "harness-static-shell-"));
  await writeFile(join(root, "index.html"), "<!doctype html><title>shell</title>", "utf8");
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(root, "assets", "app.js"), "console.log('shell');", "utf8");
  await writeFile(join(root, "assets", "theme.css"), "body{color:#123}", "utf8");
  await writeFile(join(root, "assets", "logo.svg"), "<svg />", "utf8");
  return root;
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject, but it resolved");
    },
    (error: unknown) => error
  );
}

describe("harness static shell service", () => {
  let root = "";

  beforeEach(async () => {
    root = await makeShellRoot();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("serves the index at / and nested assets with their MIME type", async () => {
    const index = await serveStaticShell({ requestPath: "/" }, { root });
    expect(index.status).toBe(200);
    expect(index.headers["content-type"]).toBe(STATIC_SHELL_MIME[".html"]);
    expect(index.body?.toString("utf8")).toContain("<title>shell</title>");

    const script = await serveStaticShell(
      { requestPath: "/assets/app.js" },
      { root }
    );
    expect(script.status).toBe(200);
    expect(script.headers["content-type"]).toBe(
      "text/javascript; charset=utf-8"
    );
    expect(script.body?.toString("utf8")).toContain("console.log");

    const css = await serveStaticShell(
      { requestPath: "/assets/theme.css" },
      { root }
    );
    expect(css.headers["content-type"]).toBe("text/css; charset=utf-8");

    const svg = await serveStaticShell(
      { requestPath: "/assets/logo.svg" },
      { root }
    );
    expect(svg.headers["content-type"]).toBe("image/svg+xml");
  });

  it("serves the SPA fallback for extensionless deep links but 404s missing extension assets", async () => {
    const fallback = await serveStaticShell(
      { requestPath: "/dashboard/settings" },
      { root }
    );
    expect(fallback.status).toBe(200);
    expect(fallback.headers["content-type"]).toBe(STATIC_SHELL_MIME[".html"]);
    expect(fallback.body?.toString("utf8")).toContain("<title>shell</title>");

    const missing = await serveStaticShell(
      { requestPath: "/assets/missing.js" },
      { root }
    );
    expect(missing.status).toBe(404);
    expect(missing.body).toBeUndefined();
  });

  it("rejects encoded path traversal with 403 without reading outside the root", async () => {
    const traversal = await rejection(
      serveStaticShell(
        { requestPath: "/%2e%2e%2f%2e%2e%2fpackage.json" },
        { root }
      )
    );
    expect(traversal).toBeInstanceOf(HostError);
    expect((traversal as HostError).reason).toBe("HOST_FORBIDDEN");
    expect((traversal as HostError).code).toBe(403);
  });

  it("serves a folder whose name starts with two dots and still refuses traversal", async () => {
    await mkdir(join(root, "..a"), { recursive: true });
    await writeFile(join(root, "..a", "asset.js"), "console.log('dotdot');", "utf8");
    const served = await serveStaticShell(
      { requestPath: "/..a/asset.js" },
      { root }
    );
    expect(served.status).toBe(200);
    expect(served.body?.toString("utf8")).toContain("dotdot");

    for (const requestPath of [
      "/..",
      "/../x",
      "/%2e%2e",
      "/%2e%2e/x",
      "/..%2fx",
      "/%2e%2e%2fpackage.json",
    ]) {
      const refused = await rejection(
        serveStaticShell({ requestPath }, { root })
      );
      expect(refused, requestPath).toBeInstanceOf(HostError);
      expect((refused as HostError).reason, requestPath).toBe("HOST_FORBIDDEN");
    }
  });

  it("rejects malformed encodings and NUL bytes with 400", async () => {
    const malformed = await rejection(
      serveStaticShell({ requestPath: "/%E0%A4%A" }, { root })
    );
    expect((malformed as HostError).reason).toBe("HOST_BAD_REQUEST");

    const nul = await rejection(
      serveStaticShell({ requestPath: "/%00index.html" }, { root })
    );
    expect((nul as HostError).reason).toBe("HOST_BAD_REQUEST");
  });

  it("emits a weak ETag and answers a matching If-None-Match with 304 and no body", async () => {
    const first = await serveStaticShell(
      { requestPath: "/assets/app.js" },
      { root }
    );
    const etag = first.headers.etag;
    expect(etag.startsWith('W/"')).toBe(true);
    expect(etag.endsWith('"')).toBe(true);
    expect(etag).toBe(staticEtag(first.body!));

    const cached = await serveStaticShell(
      {
        requestPath: "/assets/app.js",
        ifNoneMatch: etag,
      },
      { root }
    );
    expect(cached.status).toBe(304);
    expect(cached.body).toBeUndefined();
    expect(cached.headers.etag).toBe(etag);

    const stale = await serveStaticShell(
      {
        requestPath: "/assets/app.js",
        ifNoneMatch: 'W/"different"',
      },
      { root }
    );
    expect(stale.status).toBe(200);
    expect(stale.body?.toString("utf8")).toContain("console.log");
  });

  it("answers HEAD with headers and no body and rejects non-GET/HEAD methods", async () => {
    const head = await serveStaticShell(
      { requestPath: "/assets/app.js", method: "HEAD" },
      { root }
    );
    expect(head.status).toBe(200);
    expect(head.body).toBeUndefined();
    expect(head.headers["content-length"]).toBe(
      String((await serveStaticShell({ requestPath: "/assets/app.js" }, { root })).body!.byteLength)
    );

    const post = await rejection(
      serveStaticShell(
        { requestPath: "/assets/app.js", method: "POST" },
        { root }
      )
    );
    expect((post as HostError).reason).toBe("HOST_METHOD_NOT_ALLOWED");
    expect((post as HostError).code).toBe(405);
  });

  it("decodes paths, strips query/hash and resolves targets inside the root", () => {
    expect(decodeStaticPath("/assets/app.js?v=1#hash")).toBe("/assets/app.js");
    expect(decodeStaticPath("assets/app.js")).toBe("/assets/app.js");
    expect(decodeStaticPath("")).toBe("/");

    const resolved = resolveStaticTarget(root, "/assets/app.js");
    expect(resolved.root).toBe(root);
    expect(resolved.target.startsWith(root)).toBe(true);
    expect(resolved.target).toBe(join(root, "assets", "app.js"));
  });

  it("raises HOST_UNAVAILABLE (503) when no static root can be resolved", async () => {
    const originalCwd = process.cwd();
    const originalRoot = process.env.HARNESS__HOST__STATIC_ROOT;
    const emptyCwd = await mkdtemp(join(tmpdir(), "harness-static-empty-"));
    delete process.env.HARNESS__HOST__STATIC_ROOT;
    try {
      process.chdir(emptyCwd);
      const service = new StaticShellService();
      const ctx = new Context().accumulate({ logger: Logging.get() });
      const error = await rejection(
        service.serve({ requestPath: "/" }, ctx)
      );
      expect(error).toBeInstanceOf(HostError);
      expect((error as HostError).reason).toBe("HOST_UNAVAILABLE");
      expect((error as HostError).code).toBe(503);
    } finally {
      process.chdir(originalCwd);
      if (originalRoot === undefined) {
        delete process.env.HARNESS__HOST__STATIC_ROOT;
      } else {
        process.env.HARNESS__HOST__STATIC_ROOT = originalRoot;
      }
      await rm(emptyCwd, { recursive: true, force: true });
    }
  });
});

describe("static shell root at the filesystem root", () => {
  it("resolves targets below a root of / instead of refusing them all", () => {
    expect(resolveStaticTarget("/", "/index.html")).toEqual({
      target: "/index.html",
      root: "/",
    });
  });
});
