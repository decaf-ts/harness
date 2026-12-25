import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  bootHarness,
  request,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-attachment-http-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-attachment-http-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_BYTES = Buffer.from(PNG_BASE64, "base64");

interface AttachmentBody {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  createdAt: number;
  url: string;
}

function ownedHeaders(owner: string): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-harness-owner": owner,
  };
}

describe("attachment HTTP surface (server controller + request-context owner BOLA)", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-2645-attachment-http" },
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

  it("uploads, reads, enforces owner BOLA, and serves content bytes over HTTP", async () => {
    const attachments = Service.get("harness-attachments") as any;
    expect(attachments).toBeDefined();

    const created = await request<AttachmentBody>(`${baseUrl}/attachments`, {
      method: "POST",
      headers: ownedHeaders("alice"),
      body: JSON.stringify({
        filename: "pixel.png",
        contentType: "image/png",
        data: PNG_BASE64,
      }),
    });
    expect(created.status).toBe(201);
    const uploaded = created.body;
    expect(uploaded.id).toHaveLength(36);
    expect(uploaded.filename).toBe("pixel.png");
    expect(uploaded.contentType).toBe("image/png");
    expect(uploaded.size).toBe(PNG_BYTES.length);
    expect(uploaded.url).toBe(`/attachments/${uploaded.id}/content`);
    expect("storageKey" in uploaded).toBe(false);
    expect("owner" in uploaded).toBe(false);

    const read = await request<AttachmentBody>(
      `${baseUrl}/attachments/${uploaded.id}`,
      { headers: { "x-harness-owner": "alice" } }
    );
    expect(read.status).toBe(200);
    expect(read.body).toEqual(uploaded);

    const otherOwner = await request(`${baseUrl}/attachments/${uploaded.id}`, {
      headers: { "x-harness-owner": "bob" },
    });
    expect(otherOwner.status).toBe(403);

    const content = await fetch(`${baseUrl}/attachments/${uploaded.id}/content`, {
      headers: { "x-harness-owner": "alice" },
    });
    expect(content.status).toBe(200);
    expect(content.headers.get("content-type")).toContain("image/png");
    expect(Buffer.from(await content.arrayBuffer()).equals(PNG_BYTES)).toBe(true);

    const foreignContent = await fetch(
      `${baseUrl}/attachments/${uploaded.id}/content`,
      { headers: { "x-harness-owner": "bob" } }
    );
    expect(foreignContent.status).toBe(403);

    const foreignDelete = await request(
      `${baseUrl}/attachments/${uploaded.id}`,
      { method: "DELETE", headers: { "x-harness-owner": "bob" } }
    );
    expect(foreignDelete.status).toBe(403);

    const aliceList = await request<AttachmentBody[]>(`${baseUrl}/attachments`, {
      headers: { "x-harness-owner": "alice" },
    });
    expect(aliceList.status).toBe(200);
    expect(aliceList.body.map((entry) => entry.id)).toEqual([uploaded.id]);

    const bobList = await request<AttachmentBody[]>(`${baseUrl}/attachments`, {
      headers: { "x-harness-owner": "bob" },
    });
    expect(bobList.status).toBe(200);
    expect(bobList.body).toEqual([]);

    const removed = await request(`${baseUrl}/attachments/${uploaded.id}`, {
      method: "DELETE",
      headers: { "x-harness-owner": "alice" },
    });
    expect(removed.status).toBe(204);

    const gone = await request(`${baseUrl}/attachments/${uploaded.id}`, {
      headers: { "x-harness-owner": "alice" },
    });
    expect(gone.status).toBe(404);
  });

  it("accepts a 20 MiB file on /attachments and refuses a larger one", async () => {
    const maxBytes = 20 * 1024 * 1024;
    const accepted = await request<AttachmentBody>(`${baseUrl}/attachments`, {
      method: "POST",
      headers: ownedHeaders("alice"),
      body: JSON.stringify({
        filename: "max.txt",
        contentType: "text/plain",
        data: Buffer.alloc(maxBytes, 0x41).toString("base64"),
      }),
    });
    expect(accepted.status).toBe(201);
    expect(accepted.body.size).toBe(maxBytes);

    const refused = await request(`${baseUrl}/attachments`, {
      method: "POST",
      headers: ownedHeaders("alice"),
      body: JSON.stringify({
        filename: "over.txt",
        contentType: "text/plain",
        data: Buffer.alloc(maxBytes + 1, 0x41).toString("base64"),
      }),
    });
    expect(refused.status).toBe(413);
  });

  it("refuses a malformed attachment list with 400 before queueing", async () => {
    const created = await request<{ sessionId: string }>(`${baseUrl}/sessions`, {
      method: "POST",
      headers: ownedHeaders("alice"),
      body: JSON.stringify({}),
    });
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;
    for (const attachments of ["not-an-array", [{}], [{ id: "" }]]) {
      const response = await request(
        `${baseUrl}/sessions/${sessionId}/messages`,
        {
          method: "POST",
          headers: ownedHeaders("alice"),
          body: JSON.stringify({ content: "hello", attachments }),
        }
      );
      expect(response.status).toBe(400);
    }
  });

  it("stores uploaded attachments as references on the user message and refuses another owner", async () => {
    const note = "FILE-CONTENT-THAT-STAYS-OUT-OF-THE-LOG";
    const uploaded = await request<AttachmentBody>(`${baseUrl}/attachments`, {
      method: "POST",
      headers: ownedHeaders("alice"),
      body: JSON.stringify({
        filename: "note.txt",
        contentType: "text/plain",
        data: Buffer.from(note, "utf8").toString("base64"),
      }),
    });
    expect(uploaded.status).toBe(201);

    const created = await request<{ sessionId: string }>(`${baseUrl}/sessions`, {
      method: "POST",
      headers: ownedHeaders("alice"),
      body: JSON.stringify({}),
    });
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;

    const foreign = await request<unknown>(`${baseUrl}/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: ownedHeaders("bob"),
      body: JSON.stringify({
        content: "",
        attachments: [{ id: uploaded.body.id }],
      }),
    });
    expect(foreign.status).toBe(403);

    const accepted = await request<{ messageId: string }>(
      `${baseUrl}/sessions/${sessionId}/messages`,
      {
        method: "POST",
        headers: ownedHeaders("alice"),
        body: JSON.stringify({
          content: "see this",
          attachments: [{ id: uploaded.body.id }],
        }),
      }
    );
    expect(accepted.status).toBe(201);

    let events: Array<Record<string, any>> = [];
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const history = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`,
        { headers: ownedHeaders("alice") }
      );
      events = Array.isArray(history.body) ? history.body : [];
      if (events.some((event) => event.type === "user/message")) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const userEvent = events.find((event) => event.type === "user/message");
    expect(userEvent).toBeDefined();
    const payload = userEvent!.payload;
    expect(payload.content).toEqual([
      { type: "text", text: "see this" },
      {
        type: "file",
        attachment: {
          id: uploaded.body.id,
          filename: "note.txt",
          contentType: "text/plain",
          size: Buffer.byteLength(note),
          sha256: uploaded.body.sha256,
        },
      },
    ]);
    expect(JSON.stringify(userEvent)).not.toContain(note);
    expect(JSON.stringify(userEvent)).not.toContain(Buffer.from(note).toString("base64"));
  });
});
