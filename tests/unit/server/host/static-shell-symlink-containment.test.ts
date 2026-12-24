import "reflect-metadata";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveStaticShell } from "../../../../src/backend/server/host/StaticShellService";
import { HostError } from "../../../../src/backend/server/host/errors";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject, but it resolved");
    },
    (error: unknown) => error
  );
}

describe("static shell symlink containment (SAA-2867 F-4)", () => {
  let root: string;
  let outside: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-static-shell-symlink-"));
    outside = await mkdtemp(join(tmpdir(), "harness-static-shell-outside-"));
    await writeFile(
      join(root, "index.html"),
      "<!doctype html><title>shell</title>",
      "utf8"
    );
    await mkdir(join(root, "assets"), { recursive: true });
    await writeFile(
      join(root, "assets", "app.js"),
      "console.log('shell');",
      "utf8"
    );
    await writeFile(join(outside, "secret.txt"), "outside-secret", "utf8");
    await writeFile(
      join(outside, "index.html"),
      "<!doctype html><title>outside</title>",
      "utf8"
    );

    await symlink(join(outside, "secret.txt"), join(root, "escape.txt"), "file");
    await symlink(outside, join(root, "escape-dir"), "dir");
    await symlink(
      join(root, "assets", "app.js"),
      join(root, "alias.js"),
      "file"
    );
    await symlink(join(root, "assets"), join(root, "alias-assets"), "dir");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it("rejects a symlinked file whose realpath escapes the root with 403 HOST_FORBIDDEN", async () => {
    const error = await rejection(
      serveStaticShell({ requestPath: "/escape.txt" }, { root })
    );
    expect(error).toBeInstanceOf(HostError);
    expect((error as HostError).reason).toBe("HOST_FORBIDDEN");
    expect((error as HostError).code).toBe(403);
  });

  it("rejects a symlinked directory index whose realpath escapes the root with 403", async () => {
    for (const requestPath of ["/escape-dir", "/escape-dir/", "/escape-dir/index.html"]) {
      const error = await rejection(
        serveStaticShell({ requestPath }, { root })
      );
      expect(error).toBeInstanceOf(HostError);
      expect((error as HostError).reason).toBe("HOST_FORBIDDEN");
      expect((error as HostError).code).toBe(403);
    }
  });

  it("serves a symlink whose realpath stays inside the root", async () => {
    const file = await serveStaticShell(
      { requestPath: "/alias.js" },
      { root }
    );
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toBe(
      "text/javascript; charset=utf-8"
    );
    expect(file.body?.toString("utf8")).toContain("console.log");

    const nested = await serveStaticShell(
      { requestPath: "/alias-assets/app.js" },
      { root }
    );
    expect(nested.status).toBe(200);
    expect(nested.body?.toString("utf8")).toContain("console.log");
  });

  it("adds x-content-type-options: nosniff to served files", async () => {
    const direct = await serveStaticShell(
      { requestPath: "/assets/app.js" },
      { root }
    );
    expect(direct.status).toBe(200);
    expect(direct.headers["x-content-type-options"]).toBe("nosniff");

    const symlinked = await serveStaticShell(
      { requestPath: "/alias.js" },
      { root }
    );
    expect(symlinked.headers["x-content-type-options"]).toBe("nosniff");

    const index = await serveStaticShell({ requestPath: "/" }, { root });
    expect(index.headers["x-content-type-options"]).toBe("nosniff");
  });
});
