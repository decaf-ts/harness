import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { request, serverUrl, type JsonResponse } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-session-export-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-session-export-home-"));
const SECRET_TOKEN = `sk-${"a".repeat(24)}`;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface SessionView {
  sessionId: string;
}

interface AttachmentBody {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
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

const ENTRY_NAME = /^(session\.jsonl|subagents\/[A-Za-z0-9_-]+\.jsonl|attachments\/[a-f0-9]{64})$/;

describe("session export route (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof import("./server-support").bootHarness>>;
  let baseUrl = "";

  async function createSession(title: string): Promise<string> {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title,
    });
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  async function uploadAttachment(
    filename: string,
    text: string
  ): Promise<AttachmentBody> {
    const created = await send<AttachmentBody>(
      "POST",
      `${baseUrl}/attachments`,
      {
        filename,
        contentType: "text/plain",
        data: Buffer.from(text, "utf8").toString("base64"),
      }
    );
    expect(created.status).toBe(201);
    return created.body;
  }

  async function sessionLog(): Promise<any> {
    const { Service } = await import("@decaf-ts/core");
    return Service.get("harness-sessions");
  }

  beforeAll(async () => {
    const { bootHarness } = await import("./server-support");
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `session-export-${randomUUID()}`,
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

  it("C33 export returns a zip with the session subagents and attachments", async () => {
    const sessions = await sessionLog();
    const rootId = await createSession("Export root");
    const attachment = await uploadAttachment("note.txt", "attachment body");
    await sessions.append(rootId, "user/message", {
      id: "user-att",
      role: "user",
      content: `token ${SECRET_TOKEN}`,
      attachments: [attachment],
    });
    const child = await sessions.createSession({ title: "subagent child" });
    await sessions.append(rootId, "subagent/child", {
      childSessionId: child.sessionId,
      kind: "spawn",
    });
    await sessions.append(child.sessionId, "user/message", {
      id: "child-msg",
      role: "user",
      content: "child content",
    });
    const fork = await send<{ sessionId: string }>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(rootId)}/fork`,
      { messageId: "user-att" }
    );
    expect(fork.status).toBe(200);

    const response = await fetch(
      `${baseUrl}/sessions/${encodeURIComponent(rootId)}/export`
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/zip");
    expect(response.headers.get("content-disposition")).toContain(
      `harness-session-${rootId}.zip`
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    const archive = unzipSync(bytes);
    const entries = Object.keys(archive);

    expect(entries).toEqual(
      expect.arrayContaining([
        "session.jsonl",
        `subagents/${child.sessionId}.jsonl`,
        `attachments/${attachment.sha256}`,
      ])
    );
    expect(entries.some((entry) => entry.includes(fork.body.sessionId))).toBe(
      false
    );
    for (const entry of entries) {
      expect(entry).toMatch(ENTRY_NAME);
    }

    const decoder = new TextDecoder();
    const rootText = decoder.decode(archive["session.jsonl"]);
    expect(rootText).not.toContain(SECRET_TOKEN);
    expect(rootText).toContain("[REDACTED]");
    const rootLines = rootText
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(
      rootLines.some((event) => event.type === "user/message")
    ).toBe(true);
    expect(
      rootLines.some((event) => event.type === "subagent/child")
    ).toBe(true);

    const childText = decoder.decode(
      archive[`subagents/${child.sessionId}.jsonl`]
    );
    expect(childText).toContain("child content");
    expect(decoder.decode(archive[`attachments/${attachment.sha256}`])).toBe(
      "attachment body"
    );

    const missing = await fetch(`${baseUrl}/sessions/session-missing/export`);
    expect(missing.status).toBe(404);
  });

  it("C36 export enforces the cap and confines entry names", async () => {
    const { SessionExportService } = await import(
      "../../../src/backend/server/services/SessionExportService"
    );
    const sessions = await sessionLog();
    const sessionId = await createSession("Export cap");
    await sessions.append(sessionId, "user/message", {
      id: "cap-user",
      role: "user",
      content: "x".repeat(500),
    });

    const exporter = server.app.get(SessionExportService) as InstanceType<
      typeof SessionExportService
    >;
    const previousCap = exporter.maxBytes;
    try {
      exporter.maxBytes = 64;
      const tooLarge = await fetch(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/export`
      );
      expect(tooLarge.status).toBe(413);
      expect(await tooLarge.text()).toContain("uncompressed");
    } finally {
      exporter.maxBytes = previousCap;
    }

    const attachment = await uploadAttachment("../x", "crafted name body");
    const craftedId = await createSession("Export crafted");
    await sessions.append(craftedId, "user/message", {
      id: "crafted-user",
      role: "user",
      content: "crafted",
      attachments: [
        { ...attachment, filename: "../x" },
        { id: "missing-attachment", sha256: "../../x", filename: "../x" },
      ],
    });
    const response = await fetch(
      `${baseUrl}/sessions/${encodeURIComponent(craftedId)}/export`
    );
    expect(response.status).toBe(200);
    const archive = unzipSync(new Uint8Array(await response.arrayBuffer()));
    const entries = Object.keys(archive);
    expect(entries).toEqual(
      expect.arrayContaining([
        "session.jsonl",
        `attachments/${attachment.sha256}`,
      ])
    );
    for (const entry of entries) {
      expect(entry).toMatch(ENTRY_NAME);
      expect(entry).not.toContain("..");
      expect(entry).not.toContain("../x");
    }
  });
});
