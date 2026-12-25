import "reflect-metadata";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { bootHarness, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = mkdtempSync(join(tmpdir(), "harness-attachment-unavailable-"));
const notDirectory = join(root, "workspace-file");
const harnessHome = join(root, "home");
writeFileSync(notDirectory, "not a directory", "utf8");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = notDirectory;
process.env.HARNESS__HOME = harnessHome;
const savedAttachmentRoot = process.env.HARNESS__ATTACHMENTS__ROOT;
delete process.env.HARNESS__ATTACHMENTS__ROOT;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("attachment HTTP surface without attachment storage", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "attachment-unavailable-http" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      workspaceRoot: notDirectory,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    if (savedAttachmentRoot !== undefined) {
      process.env.HARNESS__ATTACHMENTS__ROOT = savedAttachmentRoot;
    }
    rmSync(root, { recursive: true, force: true });
  });

  it("answers 503 when a message cites an attachment and the service is not ready", async () => {
    const created = await request<{ sessionId: string }>(`${baseUrl}/sessions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(created.status).toBe(201);
    const response = await request(
      `${baseUrl}/sessions/${created.body.sessionId}/messages`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          content: "see this",
          attachments: [{ id: "missing-attachment-id" }],
        }),
      }
    );
    expect(response.status, JSON.stringify(response.body)).toBe(503);
  });
});
