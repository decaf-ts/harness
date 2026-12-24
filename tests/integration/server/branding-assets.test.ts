import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  putJson,
  request,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-branding-assets-ws-"));
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-branding-assets-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function base64OfSize(size: number): string {
  return Buffer.alloc(size, 1).toString("base64");
}

describe("branding asset routes", () => {
  let server: HarnessServer;
  let baseUrl = "";

  async function upload(
    target: string,
    contentType: string,
    data: string
  ): Promise<{ status: number; body: { version?: number }; text: string }> {
    return putJson(`${baseUrl}/branding/${target}`, { contentType, data });
  }

  async function remove(target: string): Promise<Response> {
    return fetch(`${baseUrl}/branding/${target}`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
    });
  }

  async function brandingSettings(): Promise<Record<string, any>> {
    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    return read.body.values?.branding ?? {};
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "branding-assets-routes" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  test("C28 a logo at the cap is stored and bumps logoVersion", async () => {
    const data = base64OfSize(524288);
    const result = await upload("logo", "image/png", data);
    expect(result.status).toBe(200);
    expect(result.body.version).toBeGreaterThan(0);
    const settings = await brandingSettings();
    expect(settings.logoVersion).toBe(result.body.version);
    const served = await fetch(`${baseUrl}/branding/logo`);
    expect(served.status).toBe(200);
    expect(Buffer.from(await served.arrayBuffer())).toEqual(
      Buffer.alloc(524288, 1)
    );
  });

  test("C29 a favicon upload bumps faviconVersion", async () => {
    const before = (await brandingSettings()).faviconVersion ?? 0;
    const result = await upload("favicon", "image/png", base64OfSize(64));
    expect(result.status).toBe(200);
    expect(result.body.version).toBeGreaterThan(before);
    const settings = await brandingSettings();
    expect(settings.faviconVersion).toBe(result.body.version);
  });

  test("C30 each target accepts only its media types", async () => {
    const png = base64OfSize(32);
    expect((await upload("logo", "image/png", png)).status).toBe(200);
    expect((await upload("logo", "image/x-icon", png)).status).toBe(400);
    expect((await upload("favicon", "image/x-icon", png)).status).toBe(200);
    expect((await upload("favicon", "image/gif", png)).status).toBe(400);
    expect((await upload("logo", "text/html", png)).status).toBe(400);
  });

  test("C32 uploads over the cap answer 413 and store nothing", async () => {
    expect((await upload("logo", "image/png", base64OfSize(524288))).status).toBe(
      200
    );
    expect((await upload("logo", "image/png", base64OfSize(524289))).status).toBe(
      413
    );
    expect(
      (await upload("favicon", "image/png", base64OfSize(262144))).status
    ).toBe(200);
    expect(
      (await upload("favicon", "image/png", base64OfSize(262145))).status
    ).toBe(413);

    const settings = await brandingSettings();
    const logo = await fetch(`${baseUrl}/branding/logo`);
    expect(Buffer.from(await logo.arrayBuffer()).length).toBe(524288);
    const favicon = await fetch(`${baseUrl}/branding/favicon`);
    expect(Buffer.from(await favicon.arrayBuffer()).length).toBe(262144);
    expect(settings.logoVersion).toBeGreaterThan(0);
    expect(settings.faviconVersion).toBeGreaterThan(0);
  });

  test("C33 deleting the favicon resets faviconVersion to 0", async () => {
    expect((await upload("favicon", "image/png", base64OfSize(48))).status).toBe(
      200
    );
    expect((await brandingSettings()).faviconVersion).toBeGreaterThan(0);
    const deleted = await remove("favicon");
    expect(deleted.status).toBe(204);
    expect((await brandingSettings()).faviconVersion).toBe(0);
    expect((await fetch(`${baseUrl}/branding/favicon`)).status).toBe(404);
    // Deleting an unset target stays idempotent.
    expect((await remove("favicon")).status).toBe(204);
    expect((await brandingSettings()).faviconVersion).toBe(0);
  });

  test("C34 deleting the logo resets logoVersion to 0", async () => {
    expect((await upload("logo", "image/png", base64OfSize(48))).status).toBe(
      200
    );
    expect((await brandingSettings()).logoVersion).toBeGreaterThan(0);
    const deleted = await remove("logo");
    expect(deleted.status).toBe(204);
    expect((await brandingSettings()).logoVersion).toBe(0);
    expect((await fetch(`${baseUrl}/branding/logo`)).status).toBe(404);
  });

  test("C35 a stored image is served with its type nosniff and sandbox csp", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
      "utf8"
    ).toString("base64");
    expect((await upload("logo", "image/svg+xml", svg)).status).toBe(200);
    const served = await fetch(`${baseUrl}/branding/logo`);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toContain("image/svg+xml");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    );
  });

  test("an empty upload is refused and the stored asset stays", async () => {
    expect((await upload("logo", "image/png", base64OfSize(16))).status).toBe(200);
    expect((await upload("logo", "image/png", "")).status).toBe(400);
    expect((await fetch(`${baseUrl}/branding/logo`)).status).toBe(200);
  });

  test("C36 unknown or unset branding targets answer 404", async () => {
    expect((await remove("logo")).status).toBe(204);
    expect((await remove("favicon")).status).toBe(204);
    expect((await fetch(`${baseUrl}/branding/logo`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/branding/favicon`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/branding/unknown`)).status).toBe(404);
    expect(
      (await upload("unknown", "image/png", base64OfSize(16))).status
    ).toBe(404);
    expect((await remove("unknown")).status).toBe(404);
  });

  test("C37 client-sent asset versions never overwrite the stored ones", async () => {
    let previous = (await brandingSettings()).logoVersion ?? 0;
    for (let index = 0; index < 5; index += 1) {
      const upload = await putJson<{ version: number }>(
        `${baseUrl}/branding/logo`,
        { contentType: "image/png", data: base64OfSize(32) }
      );
      expect(upload.status).toBe(200);
      expect(upload.body.version).toBeGreaterThan(previous);
      previous = upload.body.version as number;
    }
    const before = await brandingSettings();
    expect(before.logoVersion).toBe(previous);

    const updated = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: {
        branding: {
          logoVersion: 0,
          faviconVersion: 0,
        },
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.values?.branding?.logoVersion).toBe(previous);
    expect(updated.body.values?.branding?.faviconVersion).toBe(0);
  });

  test("branding image GET is anonymous while every other REST route still requires the bearer token", async () => {
    const { createRestAuthGuard } = await import(
      "../../../src/backend/server/bootstrap"
    );
    const guard = createRestAuthGuard("127.0.0.1", "review-token");
    const call = (
      method: string,
      url: string,
      authorization?: string
    ): { status: number | undefined; next: boolean } => {
      const req = {
        method,
        url,
        headers: authorization ? { authorization } : {},
      } as any;
      const res = {
        statusCode: 200,
        body: "",
        setHeader() {},
        end(body: string) {
          res.body = body;
        },
      } as any;
      let next = false;
      guard(req, res, () => {
        next = true;
      });
      return { status: next ? 200 : res.statusCode, next };
    };

    expect(call("GET", "/branding/logo")).toEqual({ status: 200, next: true });
    expect(call("GET", "/branding/favicon?v=3")).toEqual({
      status: 200,
      next: true,
    });
    expect(call("GET", "/branding/unknown")).toEqual({
      status: 401,
      next: false,
    });
    expect(call("GET", "/settings")).toEqual({ status: 401, next: false });
    expect(call("PUT", "/branding/logo")).toEqual({
      status: 401,
      next: false,
    });
    expect(call("DELETE", "/branding/logo")).toEqual({
      status: 401,
      next: false,
    });
    expect(
      call("PUT", "/branding/logo", "Bearer review-token")
    ).toEqual({ status: 200, next: true });
    expect(
      call("GET", "/settings", "Bearer review-token")
    ).toEqual({ status: 200, next: true });
  });

  test("C38 a foreign origin cannot upload branding", async () => {
    await remove("logo");
    const before = await brandingSettings();
    const response = await fetch(`${baseUrl}/branding/logo`, {
      method: "PUT",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example",
      },
      body: JSON.stringify({
        contentType: "image/png",
        data: base64OfSize(16),
      }),
    });
    expect(response.status).toBe(403);
    expect((await fetch(`${baseUrl}/branding/logo`)).status).toBe(404);
    expect((await brandingSettings()).logoVersion ?? 0).toBe(
      before.logoVersion ?? 0
    );
  });
});
