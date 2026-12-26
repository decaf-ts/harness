import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RipgrepSearch } from "@decaf-ts/integrations";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import {
  attachmentSessionRoot,
} from "../../../../src/backend/core/attachment/paths";
import { FileSystemError } from "../../../../src/backend/core/tools/FileSystemService";
import {
  FsListTool,
  FsMetaTool,
  FsReadTool,
  FsWriteTool,
} from "../../../../src/backend/core/tools/builtin/fs.tool";
import { GlobTool } from "../../../../src/backend/core/tools/builtin/glob.tool";
import { GrepTool } from "../../../../src/backend/core/tools/builtin/grep.tool";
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

    const rawPath = join(blobRoot, "attachments", pdf.sha256);
    const rawBefore = statSync(rawPath);
    expect(statSync(pathA!).ino).not.toBe(rawBefore.ino);
    expect(statSync(rawPath).mode).toBe(rawBefore.mode);

    // Changing or removing the conversation copy never changes the stored blob.
    chmodSync(pathA!, 0o644);
    writeFileSync(pathA!, "MUTATED-THROUGH-COPY");
    expect(readFileSync(rawPath, "utf8")).toBe("%PDF-1.4 attachment path proof");
    expect((await service.content(pdf.id, owner)).data.toString("utf8")).toBe(
      "%PDF-1.4 attachment path proof"
    );
    const remade = await service.readablePath("session-a", pdf.id, owner);
    expect(remade).toBe(pathA);
    expect(readFileSync(pathA!, "utf8")).toBe("%PDF-1.4 attachment path proof");
    rmSync(pathA!);
    await service.readablePath("session-a", pdf.id, owner);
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
      .execute({ path: rawPath }, context("session-a"))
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

    await service.removeSessionView("session-a");
    expect(existsSync(attachmentSessionRoot(blobRoot, "session-a"))).toBe(false);
    expect(readFileSync(rawPath, "utf8")).toBe("%PDF-1.4 attachment path proof");
    await service.readablePath("session-a", pdf.id, owner);
    expect(readFileSync(pathA!, "utf8")).toBe("%PDF-1.4 attachment path proof");
  });

  it("keeps search tools and ancestor listings out of the attachment tree", async () => {
    const secret = await service.upload(
      {
        filename: "secret-b.txt",
        contentType: "text/plain",
        data: Buffer.from("SECRET-B-CONTENT", "utf8"),
      },
      owner
    );
    const pathB = await service.readablePath("session-b", secret.id, owner);
    const context = {
      sessionId: "session-a",
      workspaceRoot: workspace,
      workingDirectory: join(workspace, ".harness", "sessions", "session-a"),
    };
    const backend = new RipgrepSearch({ cwd: workspace });
    const glob = new GlobTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot, backend });
    const grep = new GrepTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot, backend });
    const list = new FsListTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot });

    for (const args of [
      { pattern: "**/*" },
      { pattern: "**/*", path: ".harness" },
      { pattern: "**/secret-b.txt", path: "." },
    ]) {
      const result = await glob.execute(args, context);
      expect(result.content).not.toContain("attachments");
      expect(result.content).not.toContain("secret-b.txt");
    }
    for (const args of [
      { pattern: "SECRET-B-CONTENT" },
      { pattern: "SECRET-B-CONTENT", path: ".harness" },
    ]) {
      const result = await grep.execute(args, context);
      expect(result.content).not.toContain("SECRET-B-CONTENT");
      expect(result.content).not.toContain("secret-b.txt");
    }
    for (const path of [".", ".harness"]) {
      const result = await list.execute({ path, depth: 4 }, context);
      expect(result.content).not.toContain("attachments");
      expect(result.content).not.toContain("secret-b.txt");
    }
    expect(pathB).toBeDefined();
  });

  it("checks the real target of read, list and meta so workspace links cannot bypass the attachment policy", async () => {
    const secret = await service.upload(
      {
        filename: "secret-other.txt",
        contentType: "text/plain",
        data: Buffer.from("SECRET-OTHER-CONTENT", "utf8"),
      },
      owner
    );
    const otherPath = await service.readablePath("session-b", secret.id, owner);
    const rawPath = join(blobRoot, "attachments", secret.sha256);
    const linkOther = join(workspace, "link-other");
    const linkRaw = join(workspace, "link-raw-file");
    const linkRoot = join(workspace, "link-attachment-root");
    symlinkSync(attachmentSessionRoot(blobRoot, "session-b"), linkOther);
    symlinkSync(rawPath, linkRaw);
    symlinkSync(blobRoot, linkRoot);
    const context = {
      sessionId: "session-a",
      workspaceRoot: workspace,
      workingDirectory: join(workspace, ".harness", "sessions", "session-a"),
    };
    const read = new FsReadTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot });
    const list = new FsListTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot });
    const meta = new FsMetaTool({ workspaceRoot: workspace, attachmentsRoot: blobRoot });
    const relativeOther = otherPath!.slice(attachmentSessionRoot(blobRoot, "session-b").length + 1);
    for (const path of [
      "link-other/" + relativeOther,
      "link-raw-file",
      "link-attachment-root/attachments/" + secret.sha256,
    ]) {
      const result = await read.execute({ path }, context).catch((error: unknown) => error);
      expect(result).toBeInstanceOf(FileSystemError);
      expect((result as FileSystemError).fsCode).toBe("FS_ATTACHMENT_FORBIDDEN");
    }
    for (const path of ["link-other", "link-attachment-root"]) {
      const result = await list.execute({ path }, context).catch((error: unknown) => error);
      expect(result).toBeInstanceOf(FileSystemError);
      expect((result as FileSystemError).fsCode).toBe("FS_ATTACHMENT_FORBIDDEN");
    }
    for (const path of ["link-other/" + relativeOther, "link-raw-file"]) {
      const result = await meta.execute({ path }, context).catch((error: unknown) => error);
      expect(result).toBeInstanceOf(FileSystemError);
      expect((result as FileSystemError).fsCode).toBe("FS_ATTACHMENT_FORBIDDEN");
    }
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
