import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarness, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workspace-raw-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-workspace-raw-home-"));
const pngBytes = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03,
]);
const exactLimitBytes = Buffer.alloc(16, 0x41);
const largeBytes = Buffer.alloc(17, 0x42);
mkdirSync(join(workspaceRoot, "nested"), { recursive: true });
writeFileSync(join(workspaceRoot, "image.png"), pngBytes);
writeFileSync(join(workspaceRoot, "UPPER.PNG"), pngBytes);
writeFileSync(join(workspaceRoot, "weird name (1).png"), pngBytes);
writeFileSync(join(workspaceRoot, "exact-limit.png"), exactLimitBytes);
writeFileSync(join(workspaceRoot, "large.png"), largeBytes);
writeFileSync(join(workspaceRoot, "nested", "nested.png"), pngBytes);
writeFileSync(join(workspaceRoot, "vector.svg"), "<svg></svg>", "utf8");
writeFileSync(join(workspaceRoot, "settings.env"), "SECRET=1", "utf8");
writeFileSync(join(workspaceRoot, "notes.txt"), "notes", "utf8");

process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__AUTH__TOKEN = "";
process.env.HARNESS__TOOLS__FS__MAX_READ_BYTES = "16";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("workspace raw file endpoint hardening (B4)", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let workspaceId = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `harness-workspace-raw-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);

    const created = await request<{ workspace: { workspaceId: string } }>(
      `${baseUrl}/workspaces`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: workspaceRoot, title: "Raw files" }),
      }
    );
    expect(created.status).toBe(201);
    workspaceId = created.body.workspace.workspaceId;
  });

  afterAll(async () => {
    await server?.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__TOOLS__FS__MAX_READ_BYTES;
  });

  async function raw(path: string): Promise<Response> {
    return fetch(
      `${baseUrl}/workspaces/${encodeURIComponent(
        workspaceId
      )}/files/raw?path=${encodeURIComponent(path)}`
    );
  }

  it("serves a raster PNG with hardened headers and sanitized disposition", async () => {
    const response = await raw("nested/nested.png");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toContain(
      "default-src 'none'"
    );
    expect(response.headers.get("content-security-policy")).toContain(
      "sandbox"
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const disposition = response.headers.get("content-disposition") ?? "";
    expect(disposition).toBe(
      "inline; filename=\"nested.png\"; filename*=UTF-8''nested.png"
    );
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.equals(pngBytes)).toBe(true);
  });

  it("sanitizes Content-Disposition filenames and accepts uppercase raster extensions", async () => {
    const weird = await raw("weird name (1).png");
    expect(weird.status).toBe(200);
    expect(weird.headers.get("content-type")).toBe("image/png");
    expect(weird.headers.get("content-disposition")).toBe(
      "inline; filename=\"weird_name__1_.png\"; filename*=UTF-8''weird_name__1_.png"
    );

    const upper = await raw("UPPER.PNG");
    expect(upper.status).toBe(200);
    expect(upper.headers.get("content-type")).toBe("image/png");
  });

  it("serves an image at the byte limit and rejects an over-limit image with 413", async () => {
    const exact = await raw("exact-limit.png");
    expect(exact.status).toBe(200);
    expect(exact.headers.get("content-type")).toBe("image/png");
    const exactBody = Buffer.from(await exact.arrayBuffer());
    expect(exactBody.equals(exactLimitBytes)).toBe(true);

    const response = await raw("large.png");
    expect(response.status).toBe(413);
    expect(response.headers.get("content-type") ?? "").not.toContain("image/");
    const body = (await response.json()) as {
      status?: number;
      error?: unknown;
    };
    expect(body.status).toBe(413);
    expect(typeof body.error).toBe("string");
  });

  it("rejects non-raster extensions including svg and .env with 415", async () => {
    for (const candidate of ["vector.svg", "settings.env", "notes.txt", "noext"]) {
      const response = await raw(candidate);
      expect(response.status).toBe(415);
      expect(response.headers.get("content-type") ?? "").not.toContain(
        "image/"
      );
    }
  });
});
