/**
 * Verification tests for SAA-2761 — SAA-2692 Phase 6.7 (UI-07), attachment UI.
 *
 * Scope (SAA-2761 exit assertion 1): the pure attachment model in
 * `composer-attachments.ts` and the framework-free
 * `ComposerAttachmentsController` driven through its structural
 * `ComposerAttachmentTransport` seam. No Angular, no DOM, no real timers —
 * only plain file-like objects and in-memory fake transports, so the
 * classification/reducer rules and the upload lifecycle (concurrency,
 * generation guards, disposal) are asserted deterministically.
 */
import {
  COMPOSER_ATTACHMENT_ALLOWED_TYPES,
  COMPOSER_ATTACHMENT_DENIED_EXTENSIONS,
  COMPOSER_ATTACHMENT_MAX_BYTES,
  attachmentRejectionReason,
  canSubmitComposerAttachments,
  classifyComposerFiles,
  composerPreviewKind,
  composerProgressPercent,
  composerStateOf,
  countComposerAttachments,
  createComposerAttachment,
  findComposerAttachment,
  formatAttachmentBytes,
  isImageMime,
  isTextMime,
  markComposerError,
  markComposerForRetry,
  markComposerProgress,
  markComposerReady,
  markComposerUploading,
  readyComposerAttachments,
  removeComposerAttachment,
  replaceComposerAttachment,
  type ComposerFileLike,
  type HarnessComposerAttachment,
  type HarnessComposerAttachmentRejection,
} from "../../../../src/client/app/pages/chat/composer/composer-attachments";
import {
  ComposerAttachmentsController,
  type ComposerAttachmentTransport,
  type ComposerAttachmentUploadResult,
} from "../../../../src/client/app/pages/chat/composer/composer-attachments.controller";

function file(name: string, type: string | undefined, size: number): ComposerFileLike {
  return {
    name,
    type,
    size,
    arrayBuffer: async () => new ArrayBuffer(size),
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Transport that resolves/rejects immediately from a supplied behaviour. */
class ImmediateTransport implements ComposerAttachmentTransport {
  readonly uploadCalls: ComposerFileLike[] = [];
  readonly removeCalls: string[] = [];

  constructor(
    private readonly behaviour: (
      file: ComposerFileLike,
    ) => Promise<ComposerAttachmentUploadResult> = async (input) => ({
      id: `uploaded:${input.name}`,
      url: `https://files.test/${encodeURIComponent(input.name)}`,
    }),
  ) {}

  upload(input: ComposerFileLike): Promise<ComposerAttachmentUploadResult> {
    this.uploadCalls.push(input);
    return this.behaviour(input);
  }

  async remove(uploadedId: string): Promise<void> {
    this.removeCalls.push(uploadedId);
  }
}

/**
 * Transport whose uploads stay pending until the test resolves them, tracking
 * the peak number of concurrent in-flight uploads for the concurrency bound.
 */
class DeferredTransport implements ComposerAttachmentTransport {
  readonly uploadCalls: ComposerFileLike[] = [];
  readonly removeCalls: string[] = [];
  active = 0;
  maxActive = 0;
  private readonly pending: Array<{
    file: ComposerFileLike;
    resolve: (value: ComposerAttachmentUploadResult) => void;
    reject: (reason?: unknown) => void;
  }> = [];

  upload(input: ComposerFileLike): Promise<ComposerAttachmentUploadResult> {
    this.uploadCalls.push(input);
    this.active += 1;
    this.maxActive = Math.max(this.maxActive, this.active);
    return new Promise<ComposerAttachmentUploadResult>((resolve, reject) => {
      this.pending.push({
        file: input,
        resolve: (value) => {
          this.active -= 1;
          resolve(value);
        },
        reject: (reason) => {
          this.active -= 1;
          reject(reason);
        },
      });
    });
  }

  async remove(uploadedId: string): Promise<void> {
    this.removeCalls.push(uploadedId);
  }

  private take(name?: string) {
    if (this.pending.length === 0) throw new Error("no pending upload");
    const index = name === undefined ? 0 : this.pending.findIndex((entry) => entry.file.name === name);
    if (index < 0) throw new Error(`no pending upload for ${name}`);
    return this.pending.splice(index, 1)[0];
  }

  resolveUpload(name: string, result?: ComposerAttachmentUploadResult): void {
    const entry = this.take(name);
    entry.resolve(result ?? { id: `uploaded:${name}`, url: `https://files.test/${name}` });
  }

  rejectUpload(name: string, reason?: unknown): void {
    this.take(name).reject(reason);
  }

  resolveAll(): void {
    while (this.pending.length > 0) {
      const entry = this.pending.shift() as (typeof this.pending)[number];
      entry.resolve({
        id: `uploaded:${entry.file.name}`,
        url: `https://files.test/${entry.file.name}`,
      });
      this.active -= 1;
    }
  }
}

function attachment(
  id: string,
  status: HarnessComposerAttachment["status"],
  overrides: Partial<HarnessComposerAttachment> = {},
): HarnessComposerAttachment {
  return {
    ...createComposerAttachment(file(`${id}.txt`, "text/plain", 10), id),
    status,
    ...overrides,
  };
}

describe("composer attachment classification", () => {
  it("exposes the documented size/type/extension contract", () => {
    expect(COMPOSER_ATTACHMENT_MAX_BYTES).toBe(20 * 1024 * 1024);
    expect(COMPOSER_ATTACHMENT_ALLOWED_TYPES).toContain("image/png");
    expect(COMPOSER_ATTACHMENT_ALLOWED_TYPES).toContain("application/pdf");
    expect(COMPOSER_ATTACHMENT_DENIED_EXTENSIONS).toContain(".exe");
    expect(COMPOSER_ATTACHMENT_DENIED_EXTENSIONS).toContain(".js");
  });

  it("accepts every allowed MIME type", () => {
    const files = [
      file("photo.png", "image/png", 100),
      file("photo.jpg", "image/jpeg", 100),
      file("anim.gif", "image/gif", 100),
      file("pic.webp", "image/webp", 100),
      file("notes.txt", "text/plain", 100),
      file("readme.md", "text/markdown", 100),
      file("table.csv", "text/csv", 100),
      file("data.json", "application/json", 100),
      file("doc.pdf", "application/pdf", 100),
    ];
    const { accepted, rejected } = classifyComposerFiles(files);
    expect(rejected).toEqual([]);
    expect(accepted).toHaveLength(files.length);
  });

  it("rejects a denied extension as a type rejection even when the MIME looks allowed", () => {
    const executable = file("payload.exe", "image/png", 100);
    expect(attachmentRejectionReason(executable)).toBe("type");
    const { accepted, rejected } = classifyComposerFiles([executable]);
    expect(accepted).toEqual([]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ name: "payload.exe", reason: "type" });
  });

  it("rejects an unknown MIME as a type rejection", () => {
    const binary = file("archive.bin", "application/octet-stream", 100);
    expect(attachmentRejectionReason(binary)).toBe("type");
    const { rejected } = classifyComposerFiles([binary]);
    expect(rejected.map((entry) => entry.reason)).toEqual(["type"]);
  });

  it("rejects an oversize file as a size rejection before type checks", () => {
    const big = file("huge.png", "image/png", 200);
    expect(attachmentRejectionReason(big, 100)).toBe("size");
    // A denied extension that is also oversize is reported as size first.
    const bigExe = file("huge.exe", "application/octet-stream", 200);
    expect(attachmentRejectionReason(bigExe, 100)).toBe("size");
  });

  it("derives MIME from the extension when the browser provides none", () => {
    const item = createComposerAttachment(file("notes.md", "", 12), "one");
    expect(item.mime).toBe("text/markdown");
    const blankName = createComposerAttachment(file("", "", 0), "two");
    expect(blankName.name).toBe("attachment");
    expect(blankName.mime).toBe("application/octet-stream");
  });

  it("classifies accepted and rejected files together", () => {
    const { accepted, rejected } = classifyComposerFiles([
      file("ok.txt", "text/plain", 10),
      file("bad.exe", "application/octet-stream", 10),
      file("too-big.png", "image/png", 500),
    ], 100);
    expect(accepted.map((entry) => entry.name)).toEqual(["ok.txt"]);
    expect(rejected).toHaveLength(2);
    expect(rejected.map((entry) => entry.reason).sort()).toEqual(["size", "type"]);
  });
});

describe("composer attachment reducers", () => {
  it("creates a queued item with zero progress and retry count", () => {
    const item = createComposerAttachment(file("a.txt", "text/plain", 4), "a");
    expect(item).toMatchObject({
      id: "a",
      name: "a.txt",
      mime: "text/plain",
      size: 4,
      status: "queued",
      progress: 0,
      retryCount: 0,
    });
  });

  it("moves queued → uploading → ready and records the uploaded id", () => {
    const queued = createComposerAttachment(file("a.txt", "text/plain", 4), "a");
    const uploading = markComposerUploading(queued);
    expect(uploading.status).toBe("uploading");
    expect(uploading.progress).toBe(0);

    const progressed = markComposerProgress(uploading, 0.42);
    expect(progressed.status).toBe("uploading");
    expect(progressed.progress).toBeCloseTo(0.42);

    const ready = markComposerReady(progressed, { id: "up-1", url: "https://files.test/a" });
    expect(ready.status).toBe("ready");
    expect(ready.progress).toBe(1);
    expect(ready.uploadedId).toBe("up-1");
    expect(ready.url).toBe("https://files.test/a");
    expect(ready.error).toBeUndefined();
  });

  it("clamps progress into the 0..1 range", () => {
    const queued = createComposerAttachment(file("a.txt", "text/plain", 4), "a");
    expect(markComposerProgress(queued, 2).progress).toBe(1);
    expect(markComposerProgress(queued, -3).progress).toBe(0);
    expect(markComposerProgress(queued, Number.NaN).progress).toBe(0);
  });

  it("moves error → retry → ready, incrementing retryCount and clearing stale upload data", () => {
    const ready = markComposerReady(
      markComposerUploading(createComposerAttachment(file("a.txt", "text/plain", 4), "a")),
      { id: "up-1", url: "https://files.test/a" },
    );
    const errored = markComposerError(ready, "network down");
    expect(errored.status).toBe("error");
    expect(errored.progress).toBe(0);
    expect(errored.error).toBe("network down");

    const forRetry = markComposerForRetry(errored);
    expect(forRetry.status).toBe("queued");
    expect(forRetry.retryCount).toBe(1);
    expect(forRetry.error).toBeUndefined();
    expect(forRetry.uploadedId).toBeUndefined();
    expect(forRetry.url).toBeUndefined();

    const retried = markComposerReady(
      markComposerUploading(forRetry),
      { id: "up-2", url: "https://files.test/a2" },
    );
    expect(retried.status).toBe("ready");
    expect(retried.retryCount).toBe(1);
    expect(retried.uploadedId).toBe("up-2");
  });

  it("replaces, removes, and finds items by id", () => {
    const items = [attachment("a", "queued"), attachment("b", "ready")];
    const replaced = replaceComposerAttachment(items, "a", attachment("a", "ready"));
    expect(replaced[0].status).toBe("ready");
    expect(replaced[1].status).toBe("ready");
    const removed = removeComposerAttachment(items, "a");
    expect(removed.map((item) => item.id)).toEqual(["b"]);
    expect(findComposerAttachment(items, "b")?.id).toBe("b");
    expect(findComposerAttachment(items, "z")).toBeUndefined();
  });
});

describe("composer attachment summary helpers", () => {
  const items = [
    attachment("q", "queued"),
    attachment("u1", "uploading"),
    attachment("r1", "ready"),
    attachment("r2", "ready"),
    attachment("e", "error"),
  ];

  it("counts by status", () => {
    expect(countComposerAttachments(items)).toEqual({
      total: 5,
      queued: 1,
      uploading: 1,
      ready: 2,
      error: 1,
    });
  });

  it("builds a defensive state snapshot with counts", () => {
    const state = composerStateOf(items);
    expect(state.counts.total).toBe(5);
    expect(state.items).toHaveLength(5);
    state.items[0].status = "ready";
    expect(items[0].status).toBe("queued");
  });

  it("exposes ready items and blocks submission until every item is ready", () => {
    expect(readyComposerAttachments(items).map((item) => item.id)).toEqual(["r1", "r2"]);
    expect(canSubmitComposerAttachments(items)).toBe(false);
    expect(canSubmitComposerAttachments([attachment("a", "ready"), attachment("b", "ready")])).toBe(true);
  });

  it("reports percent progress clamped to 0..100", () => {
    expect(composerProgressPercent(attachment("a", "uploading", { progress: 0.5 }))).toBe(50);
    expect(composerProgressPercent(attachment("a", "uploading", { progress: 1.4 }))).toBe(100);
    expect(composerProgressPercent(attachment("a", "uploading", { progress: -1 }))).toBe(0);
  });

  it("classifies preview kind and MIME helpers", () => {
    expect(isImageMime("image/png")).toBe(true);
    expect(isImageMime("text/plain")).toBe(false);
    expect(isTextMime("text/plain")).toBe(true);
    expect(isTextMime("application/json")).toBe(true);
    expect(isTextMime("image/png")).toBe(false);

    expect(composerPreviewKind(attachment("i", "ready", { mime: "image/png" }))).toBe("image");
    expect(composerPreviewKind(attachment("t", "ready", { mime: "text/markdown" }))).toBe("text");
    expect(composerPreviewKind(attachment("f", "ready", { mime: "application/pdf" }))).toBe("file");
  });

  it("formats byte sizes for the rail", () => {
    expect(formatAttachmentBytes(0)).toBe("0 B");
    expect(formatAttachmentBytes(Number.NaN)).toBe("0 B");
    expect(formatAttachmentBytes(-10)).toBe("0 B");
    expect(formatAttachmentBytes(512)).toBe("512 B");
    expect(formatAttachmentBytes(1024)).toBe("1.0 KB");
    expect(formatAttachmentBytes(1536)).toBe("1.5 KB");
    expect(formatAttachmentBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatAttachmentBytes(20 * 1024 * 1024)).toBe("20.0 MB");
  });
});

describe("ComposerAttachmentsController", () => {
  it("uploads through the transport and reaches ready with the uploaded id", async () => {
    const transport = new ImmediateTransport();
    const controller = new ComposerAttachmentsController({ transport });

    const rejected = controller.add([file("a.png", "image/png", 10)]);
    expect(rejected).toEqual([]);
    await flush();

    const state = controller.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].status).toBe("ready");
    expect(state.items[0].uploadedId).toBe("uploaded:a.png");
    expect(state.items[0].url).toContain("a.png");
    expect(transport.uploadCalls.map((entry) => entry.name)).toEqual(["a.png"]);
  });

  it("returns rejections for invalid files and never uploads them", async () => {
    const transport = new ImmediateTransport();
    const controller = new ComposerAttachmentsController({ transport, maxBytes: 100 });

    const rejected = controller.add([
      file("ok.txt", "text/plain", 10),
      file("bad.exe", "application/octet-stream", 10),
      file("big.png", "image/png", 999),
    ]);
    await flush();

    expect(rejected.map((entry: HarnessComposerAttachmentRejection) => entry.reason).sort()).toEqual([
      "size",
      "type",
    ]);
    expect(transport.uploadCalls.map((entry) => entry.name)).toEqual(["ok.txt"]);
  });

  it("surfaces a failed upload as an error with its message", async () => {
    const transport = new ImmediateTransport(async () => {
      throw new Error("boom");
    });
    const controller = new ComposerAttachmentsController({ transport });

    controller.add([file("a.txt", "text/plain", 10)]);
    await flush();

    const item = controller.getState().items[0];
    expect(item.status).toBe("error");
    expect(item.error).toBe("boom");
  });

  it("retries a failed upload and reaches ready", async () => {
    let fail = true;
    const transport = new ImmediateTransport(async (input) => {
      if (fail) throw new Error("temporary");
      return { id: `uploaded:${input.name}`, url: `https://files.test/${input.name}` };
    });
    const controller = new ComposerAttachmentsController({ transport });

    controller.add([file("a.txt", "text/plain", 10)]);
    await flush();
    const failed = controller.getState().items[0];
    expect(failed.status).toBe("error");
    expect(failed.retryCount).toBe(0);

    fail = false;
    controller.retry(failed.id);
    await flush();

    const retried = controller.getState().items[0];
    expect(retried.status).toBe("ready");
    expect(retried.retryCount).toBe(1);
    expect(retried.uploadedId).toBe("uploaded:a.txt");
    expect(transport.uploadCalls).toHaveLength(2);
  });

  it("removes an item locally and deletes the uploaded id through the transport", async () => {
    const transport = new ImmediateTransport();
    const controller = new ComposerAttachmentsController({ transport });

    controller.add([file("a.txt", "text/plain", 10)]);
    await flush();
    const id = controller.getState().items[0].id;

    await controller.remove(id);

    expect(controller.getState().items).toEqual([]);
    expect(transport.removeCalls).toEqual(["uploaded:a.txt"]);
  });

  it("ignores a stale upload result when the item is removed while in flight", async () => {
    const transport = new DeferredTransport();
    const controller = new ComposerAttachmentsController({ transport });

    controller.add([file("a.txt", "text/plain", 10)]);
    const id = controller.getState().items[0].id;
    expect(controller.getState().items[0].status).toBe("uploading");

    await controller.remove(id);
    expect(controller.getState().items).toEqual([]);

    transport.resolveUpload("a.txt");
    await flush();

    // The removal bumped the generation, so the late result is discarded and
    // the orphaned upload is cleaned up server-side instead of re-appearing.
    expect(controller.getState().items).toEqual([]);
    expect(transport.removeCalls).toEqual(["uploaded:a.txt"]);
  });

  it("ignores a stale upload error when the item is removed while in flight", async () => {
    const transport = new DeferredTransport();
    const controller = new ComposerAttachmentsController({ transport });

    controller.add([file("a.txt", "text/plain", 10)]);
    const id = controller.getState().items[0].id;
    await controller.remove(id);

    transport.rejectUpload("a.txt", new Error("late failure"));
    await flush();

    expect(controller.getState().items).toEqual([]);
    expect(transport.removeCalls).toEqual([]);
  });

  it("ignores retry when the item is still uploading", async () => {
    const transport = new DeferredTransport();
    const controller = new ComposerAttachmentsController({ transport });

    controller.add([file("a.txt", "text/plain", 10)]);
    const id = controller.getState().items[0].id;
    controller.retry(id);
    await flush();

    // Retry is a no-op mid-flight: no extra upload and the original proceeds.
    expect(transport.uploadCalls).toHaveLength(1);
    expect(controller.getState().items[0].status).toBe("uploading");
    expect(controller.getState().items[0].retryCount).toBe(0);
  });

  it("respects the configured concurrency bound", async () => {
    const transport = new DeferredTransport();
    const controller = new ComposerAttachmentsController({ transport, concurrency: 2 });

    controller.add([
      file("a.txt", "text/plain", 10),
      file("b.txt", "text/plain", 10),
      file("c.txt", "text/plain", 10),
      file("d.txt", "text/plain", 10),
      file("e.txt", "text/plain", 10),
    ]);

    expect(transport.uploadCalls).toHaveLength(2);
    expect(transport.active).toBe(2);
    expect(transport.maxActive).toBe(2);

    transport.resolveUpload("a.txt");
    await flush();
    expect(transport.uploadCalls).toHaveLength(3);
    expect(transport.active).toBe(2);

    for (let round = 0; round < 10; round += 1) {
      if (controller.getState().items.every((item) => item.status === "ready")) break;
      transport.resolveAll();
      await flush();
    }

    expect(controller.getState().items.every((item) => item.status === "ready")).toBe(true);
    expect(transport.maxActive).toBeLessThanOrEqual(2);
  });

  it("stops starting new uploads after dispose and ignores add()", async () => {
    const transport = new DeferredTransport();
    const controller = new ComposerAttachmentsController({ transport, concurrency: 1 });

    controller.add([
      file("a.txt", "text/plain", 10),
      file("b.txt", "text/plain", 10),
      file("c.txt", "text/plain", 10),
    ]);
    expect(transport.uploadCalls).toHaveLength(1);

    controller.dispose();
    expect(controller.add([file("late.txt", "text/plain", 10)])).toEqual([]);

    transport.resolveUpload("a.txt");
    await flush();

    expect(transport.uploadCalls).toHaveLength(1);
    expect(transport.uploadCalls.map((entry) => entry.name)).toEqual(["a.txt"]);
  });

  it("notifies subscribers with defensive snapshots", async () => {
    const transport = new ImmediateTransport();
    const controller = new ComposerAttachmentsController({ transport });
    const snapshots: number[] = [];
    const unsubscribe = controller.subscribe((state) => snapshots.push(state.counts.total));

    controller.add([file("a.txt", "text/plain", 10)]);
    await flush();
    expect(snapshots.length).toBeGreaterThan(0);

    unsubscribe();
    const before = snapshots.length;
    controller.add([file("b.txt", "text/plain", 10)]);
    await flush();
    expect(snapshots.length).toBe(before);
  });
});
