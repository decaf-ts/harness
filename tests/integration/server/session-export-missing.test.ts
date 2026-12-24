import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request, serverUrl, type JsonResponse } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { SESSION_EXPORT_UNAVAILABLE_MESSAGE } from "../../../src/backend/core/session/export";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("fflate", () => {
  throw new Error("Cannot find module 'fflate'");
});

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-session-export-missing-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-session-export-missing-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface SessionView {
  sessionId: string;
}

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("session export without the optional fflate package (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof import("./server-support").bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    const { bootHarness } = await import("./server-support");
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `session-export-missing-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
  });

  it("boots without the optional fflate package", async () => {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Boots without fflate",
    });
    expect(created.status).toBe(201);
    const listed = await send<SessionView[]>("GET", `${baseUrl}/sessions`);
    expect(listed.status).toBe(200);
    expect(
      listed.body.find((entry) => entry.sessionId === created.body.sessionId)
    ).toBeDefined();
  });

  it("answers 501 on export and a clear /export message when fflate is missing", async () => {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Missing fflate",
    });
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;

    const exported = await request(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/export`
    );
    expect(exported.status).toBe(501);
    expect(exported.text).toContain("fflate");
    expect(exported.text).toContain("install");

    const command = await send<{
      commandId: string;
      result: { kind: string; text?: string };
    }>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { line: "/export" }
    );
    expect(command.status).toBe(200);
    expect(command.body.result).toEqual({
      kind: "error",
      text: SESSION_EXPORT_UNAVAILABLE_MESSAGE,
    });
    expect(command.body.result.text).toContain("install the optional `fflate` package");
  });
});
