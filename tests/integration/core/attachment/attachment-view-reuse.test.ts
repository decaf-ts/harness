import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

const copies = vi.hoisted(() => ({ count: 0 }));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    copyFile: vi.fn(async (...args: Parameters<typeof actual.copyFile>) => {
      copies.count += 1;
      return actual.copyFile(...args);
    }),
  };
});

const owner = { headers: { "x-harness-owner": "alice" } } as any;

describe("attachment view copy reuse", () => {
  let root: string;
  let blobRoot: string;
  let service: AttachmentService;
  let dispose: () => void;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-attachment-reuse-"));
    blobRoot = join(root, "workspace", ".harness", "attachments");
    mkdirSync(join(root, "workspace"), { recursive: true });
    service = new AttachmentService();
    dispose = await service.initialize(
      {},
      { adapter: "ram", alias: `attachment-reuse-${randomUUID()}`, blobRoot }
    );
  });

  afterAll(() => {
    dispose();
    rmSync(root, { recursive: true, force: true });
  });

  it("copies once and keeps the same view copy across turns while it is unchanged", async () => {
    copies.count = 0;
    const record = await service.upload(
      {
        filename: "notes.txt",
        contentType: "text/plain",
        data: Buffer.from("stable attachment content", "utf8"),
      },
      owner
    );

    const first = await service.readablePath("session-a", record.id, owner);
    const firstStat = statSync(first!);
    for (let turn = 0; turn < 4; turn += 1) {
      const again = await service.readablePath("session-a", record.id, owner);
      expect(again).toBe(first);
    }
    const afterTurns = statSync(first!);

    expect(copies.count).toBe(1);
    expect(afterTurns.ino).toBe(firstStat.ino);
    expect(afterTurns.mtimeMs).toBe(firstStat.mtimeMs);
    expect(afterTurns.mode & 0o777).toBe(0o444);
    expect(readFileSync(first!, "utf8")).toBe("stable attachment content");
  });

  it("copies again only when the view copy was changed or removed", async () => {
    copies.count = 0;
    const record = await service.upload(
      {
        filename: "report.txt",
        contentType: "text/plain",
        data: Buffer.from("original bytes", "utf8"),
      },
      owner
    );
    const path = await service.readablePath("session-b", record.id, owner);
    expect(copies.count).toBe(1);

    await service.readablePath("session-b", record.id, owner);
    expect(copies.count).toBe(1);

    chmodSync(path!, 0o644);
    writeFileSync(path!, "MUTATED-CONTENT");
    const restored = await service.readablePath("session-b", record.id, owner);
    expect(copies.count).toBe(2);
    expect(readFileSync(restored!, "utf8")).toBe("original bytes");
    expect(statSync(restored!).mode & 0o777).toBe(0o444);

    rmSync(path!);
    await service.readablePath("session-b", record.id, owner);
    expect(copies.count).toBe(3);
    expect(readFileSync(path!, "utf8")).toBe("original bytes");
  });
});
