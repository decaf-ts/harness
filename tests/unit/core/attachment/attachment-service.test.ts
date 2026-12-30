import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { MemoryBlobStoreService } from "@decaf-ts/integrations/blob/memory";
import { AttachmentService } from "../../../../src/backend/core/attachment/AttachmentService";
import { AttachmentStore } from "../../../../src/backend/core/attachment/AttachmentStore";
import {
  AttachmentForbiddenError,
  AttachmentNotFoundError,
  AttachmentTypeError,
} from "../../../../src/backend/core/attachment/errors";
import type { AttachmentView } from "../../../../src/backend/core/attachment/types";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function ownerContext(owner: string): any {
  return { headers: { "x-harness-owner": owner } };
}

interface Harness {
  service: AttachmentService;
  blob: MemoryBlobStoreService;
  dispose: () => void;
}

async function createHarness(): Promise<Harness> {
  const blob = new MemoryBlobStoreService();
  await blob.initialize({ provider: "memory", sourceId: "attachment-test", prefix: "" });
  const service = new AttachmentService();
  const dispose = await service.initialize(
    { store: blob },
    { adapter: "ram", alias: `attachment-unit-${randomUUID()}` }
  );
  return { service, blob, dispose };
}

function keysOf(view: AttachmentView): string[] {
  return Object.keys(view).sort();
}

describe("AttachmentService (unit, injected memory blob store)", () => {
  let harness: Harness;
  let service: AttachmentService;
  let blob: MemoryBlobStoreService;

  beforeEach(async () => {
    harness = await createHarness();
    service = harness.service;
    blob = harness.blob;
  });

  afterEach(() => {
    harness.dispose();
  });

  it("round-trips uploaded bytes through get()/content()", async () => {
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const alice = ownerContext("alice");

    const uploaded = await service.upload(
      { filename: "pixel.png", contentType: "image/png", data },
      alice
    );

    const expectedSha = createHash("sha256").update(data).digest("hex");
    expect(uploaded.sha256).toBe(expectedSha);
    expect(uploaded.size).toBe(data.length);
    expect(uploaded.id).toHaveLength(36);

    const metadata = await service.get(uploaded.id, alice);
    expect(metadata).toEqual(uploaded);

    const read = await service.content(uploaded.id, alice);
    expect(read.attachment).toEqual(uploaded);
    expect(read.data.equals(data)).toBe(true);
  });

  it("normalizes filename and content type and records the buffer size", async () => {
    const alice = ownerContext("alice");

    const normalized = await service.upload(
      {
        filename: "  ../../tmp/ My Photo.PNG  ",
        contentType: "IMAGE/PNG",
        data: Buffer.from("abcdef"),
      },
      alice
    );
    expect(normalized.filename).toBe("My Photo.PNG");
    expect(normalized.contentType).toBe("image/png");
    expect(normalized.size).toBe(6);

    const backslash = await service.upload(
      {
        filename: "C:\\Users\\me\\notes.txt",
        data: Buffer.from("hello world"),
      },
      alice
    );
    expect(backslash.filename).toBe("notes.txt");
    expect(backslash.contentType).toBe("text/plain");
    expect(backslash.size).toBe(11);
  });

  it("stores identical bytes exactly once (content-addressed dedupe)", async () => {
    const data = Buffer.from("identical attachment payload");
    const alice = ownerContext("alice");

    const first = await service.upload(
      { filename: "one.png", contentType: "image/png", data },
      alice
    );
    const second = await service.upload(
      { filename: "two.png", contentType: "image/png", data },
      alice
    );

    expect(first.id).not.toBe(second.id);
    expect(first.sha256).toBe(second.sha256);

    const listed = await blob.list({ prefix: "attachments" });
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]!.key).toBe(
      new AttachmentStore(blob).storageKeyFor(first.sha256)
    );
  });

  it("rejects denied extensions, denied declared MIME types, and MIME/extension mismatches", async () => {
    const alice = ownerContext("alice");
    const data = Buffer.from("payload");

    const deniedExtension = await service
      .upload({ filename: "evil.exe", data }, alice)
      .catch((error: unknown) => error);
    expect(deniedExtension).toBeInstanceOf(AttachmentTypeError);
    expect((deniedExtension as any).code).toBe(415);

    const deniedMime = await service
      .upload(
        { filename: "payload.dat", contentType: "application/x-msdownload", data },
        alice
      )
      .catch((error: unknown) => error);
    expect(deniedMime).toBeInstanceOf(AttachmentTypeError);

    const mismatch = await service
      .upload({ filename: "photo.png", contentType: "image/jpeg", data }, alice)
      .catch((error: unknown) => error);
    expect(mismatch).toBeInstanceOf(AttachmentTypeError);
  });

  it("enforces owner isolation (BOLA) on get/content/delete/list", async () => {
    const alice = ownerContext("alice");
    const bob = ownerContext("bob");

    const aliceAttachment = await service.upload(
      { filename: "alice.png", contentType: "image/png", data: Buffer.from("alice-bytes") },
      alice
    );
    const bobAttachment = await service.upload(
      { filename: "bob.png", contentType: "image/png", data: Buffer.from("bob-bytes") },
      bob
    );

    await expect(service.get(aliceAttachment.id, bob)).rejects.toBeInstanceOf(
      AttachmentForbiddenError
    );
    await expect(service.content(aliceAttachment.id, bob)).rejects.toBeInstanceOf(
      AttachmentForbiddenError
    );
    await expect(service.delete(aliceAttachment.id, bob)).rejects.toBeInstanceOf(
      AttachmentForbiddenError
    );

    const aliceList = await service.list(alice);
    expect(aliceList.map((view) => view.id)).toEqual([aliceAttachment.id]);
    const bobList = await service.list(bob);
    expect(bobList.map((view) => view.id)).toEqual([bobAttachment.id]);

    const stillThere = await service.get(aliceAttachment.id, alice);
    expect(stillThere.id).toBe(aliceAttachment.id);
  });

  it("projects only request-safe fields and never leaks owner or storageKey", async () => {
    const alice = ownerContext("alice");
    const uploaded = await service.upload(
      { filename: "safe.png", contentType: "image/png", data: Buffer.from("safe") },
      alice
    );
    const expectedKeys = [
      "contentType",
      "createdAt",
      "filename",
      "id",
      "sha256",
      "size",
      "url",
    ].sort();

    expect(keysOf(uploaded)).toEqual(expectedKeys);
    expect(uploaded.url).toBe(`/attachments/${encodeURIComponent(uploaded.id)}/content`);

    const fetched = await service.get(uploaded.id, alice);
    expect(keysOf(fetched)).toEqual(expectedKeys);

    const [listed] = await service.list(alice);
    expect(keysOf(listed!)).toEqual(expectedKeys);

    for (const view of [uploaded, fetched, listed!]) {
      expect("storageKey" in view).toBe(false);
      expect("owner" in view).toBe(false);
    }
  });

  it("keeps shared bytes until the last referencing row is deleted", async () => {
    const alice = ownerContext("alice");
    const data = Buffer.from("shared attachment bytes");

    const first = await service.upload(
      { filename: "first.png", contentType: "image/png", data },
      alice
    );
    const second = await service.upload(
      { filename: "second.png", contentType: "image/png", data },
      alice
    );
    expect(first.sha256).toBe(second.sha256);
    expect((await blob.list({ prefix: "attachments" })).items).toHaveLength(1);

    await service.delete(first.id, alice);
    expect((await blob.list({ prefix: "attachments" })).items).toHaveLength(1);
    const survivor = await service.content(second.id, alice);
    expect(survivor.data.equals(data)).toBe(true);
    await expect(service.get(first.id, alice)).rejects.toBeInstanceOf(
      AttachmentNotFoundError
    );

    await service.delete(second.id, alice);
    expect((await blob.list({ prefix: "attachments" })).items).toHaveLength(0);
  });
});
