import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import {
  attachmentSessionRoot,
} from "../../../../src/backend/core/attachment/paths";
import { FileSystemError } from "../../../../src/backend/core/tools/FileSystemService";
import { FsReadTool, FsWriteTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

const owner = { headers: { "x-harness-owner": "alice" } } as any;

describe("attachment readable paths and turn cache", () => {
  let root: string;
  let workspace: string;
  let blobRoot: string;
  let service: AttachmentService;
  let dispose: () => void;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-attachment-paths-"));
    workspace = join(root, "workspace");
    blobRoot = join(workspace, ".harness", "attachments");
    mkdirSync(workspace, { recursive: true });
    service = new AttachmentService();
    dispose = await service.initialize(
      {},
      { adapter: "ram", alias: `attachment-paths-${randomUUID()}`, blobRoot }
    );
  });

  afterAll(() => {
    dispose();
    rmSync(root, { recursive: true, force: true });
  });

  it("exposes each conversation's own read-only copy and refuses writes and other conversations", async () => {
    const pdf = await service.upload(
      {
        filename: "paper.pdf",
        contentType: "application/pdf",
        data: Buffer.from("%PDF-1.4 attachment path proof", "utf8"),
      },
      owner
    );
    const pathA = await service.readablePath("session-a", pdf.id, owner);
    const pathB = await service.readablePath("session-b", pdf.id, owner);
    expect(pathA).toBeDefined();
    expect(pathB).toBeDefined();
    expect(pathA).not.toBe(pathB);
    expect(pathA!).toContain(attachmentSessionRoot(blobRoot, "session-a"));
    expect(pathB!).toContain(attachmentSessionRoot(blobRoot, "session-b"));
    expect(readFileSync(pathA!, "utf8")).toBe("%PDF-1.4 attachment path proof");

    const context = (sessionId: string) => ({
      sessionId,
      workspaceRoot: workspace,
      workingDirectory: join(workspace, ".harness", "sessions", sessionId),
    });
    const read = new FsReadTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot });
    const own = await read.execute({ path: pathA! }, context("session-a"));
    expect(own.content).toContain("attachment path proof");

    const foreign = await read
      .execute({ path: pathB! }, context("session-a"))
      .catch((error: unknown) => error);
    expect(foreign).toBeInstanceOf(FileSystemError);
    expect((foreign as FileSystemError).fsCode).toBe("FS_ATTACHMENT_FORBIDDEN");

    const raw = await read
      .execute(
        { path: join(blobRoot, "attachments", pdf.sha256) },
        context("session-a")
      )
      .catch((error: unknown) => error);
    expect(raw).toBeInstanceOf(FileSystemError);
    expect((raw as FileSystemError).fsCode).toBe("FS_ATTACHMENT_FORBIDDEN");

    const write = new FsWriteTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot });
    const blocked = await write
      .execute({ path: pathA!, content: "overwritten" }, context("session-a"))
      .catch((error: unknown) => error);
    expect(blocked).toBeInstanceOf(FileSystemError);
    expect((blocked as FileSystemError).fsCode).toBe("FS_ATTACHMENT_READ_ONLY");
    expect(readFileSync(pathA!, "utf8")).toBe("%PDF-1.4 attachment path proof");
  });

  it("reads a small text file and resolves a handle path once across repeated steps of a turn", async () => {
    const small = await service.upload(
      { filename: "small.txt", contentType: "text/plain", data: Buffer.from("small note") },
      owner
    );
    const large = await service.upload(
      {
        filename: "large.log",
        contentType: "text/plain",
        data: Buffer.from("L".repeat(32 * 1024 + 10)),
      },
      owner
    );
    const composed = await service.composeUserMessage(
      { text: "look", attachmentIds: [small.id, large.id] },
      owner
    );
    const content = vi.spyOn(service, "content");
    const paths = vi.spyOn(service, "readablePath");
    const cache = { content: new Map(), paths: new Map() };
    const first = await service.resolveForRequest(
      [{ ...composed }],
      { sessionId: "session-a", cache },
      owner
    );
    const second = await service.resolveForRequest(
      [{ ...composed }],
      { sessionId: "session-a", cache },
      owner
    );
    expect(JSON.stringify(first)).toContain("small note");
    expect(JSON.stringify(first)).toContain("large.log");
    expect(JSON.stringify(first)).not.toContain("L".repeat(100));
    expect(JSON.stringify(second)).toEqual(JSON.stringify(first));
    expect(content).toHaveBeenCalledTimes(1);
    expect(paths).toHaveBeenCalledTimes(1);
  });
});
