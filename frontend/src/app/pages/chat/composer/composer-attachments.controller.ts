import {
  COMPOSER_ATTACHMENT_MAX_BYTES,
  classifyComposerFiles,
  composerStateOf,
  createComposerAttachment,
  findComposerAttachment,
  markComposerError,
  markComposerForRetry,
  markComposerReady,
  markComposerUploading,
  nextComposerAttachmentId,
  readyComposerAttachments,
  removeComposerAttachment,
  replaceComposerAttachment,
  type ComposerAttachmentsState,
  type ComposerFileLike,
  type HarnessComposerAttachment,
  type HarnessComposerAttachmentRejection,
} from "./composer-attachments";

export interface ComposerAttachmentUploadResult {
  id: string;
  url: string;
}

export interface ComposerAttachmentTransport {
  upload(file: ComposerFileLike): Promise<ComposerAttachmentUploadResult>;
  remove(uploadedId: string): Promise<void>;
}

export interface ComposerAttachmentsControllerOptions {
  transport: ComposerAttachmentTransport;
  maxBytes?: number;
  concurrency?: number;
}

type ComposerAttachmentsListener = (state: ComposerAttachmentsState) => void;

const DEFAULT_CONCURRENCY = 3;

export class ComposerAttachmentsController {
  private readonly transport: ComposerAttachmentTransport;
  private readonly maxBytes: number;
  private readonly concurrency: number;
  private items: HarnessComposerAttachment[] = [];
  private readonly queue: string[] = [];
  private readonly generations = new Map<string, number>();
  private readonly listeners = new Set<ComposerAttachmentsListener>();
  private inFlight = 0;
  private disposed = false;

  constructor(options: ComposerAttachmentsControllerOptions) {
    this.transport = options.transport;
    this.maxBytes = options.maxBytes ?? COMPOSER_ATTACHMENT_MAX_BYTES;
    this.concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  }

  getState(): ComposerAttachmentsState {
    return composerStateOf(this.items);
  }

  subscribe(listener: ComposerAttachmentsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  add(files: readonly ComposerFileLike[]): HarnessComposerAttachmentRejection[] {
    if (this.disposed) return [];
    const { accepted, rejected } = classifyComposerFiles(files, this.maxBytes);
    for (const file of accepted) {
      const item = createComposerAttachment(file, nextComposerAttachmentId("composer"));
      this.items.push(item);
      this.bumpGeneration(item.id);
      this.queue.push(item.id);
    }
    if (accepted.length > 0) this.emit();
    this.pump();
    return rejected;
  }

  retry(id: string): void {
    if (this.disposed) return;
    const item = findComposerAttachment(this.items, id);
    if (!item) return;
    if (item.status === "ready" || item.status === "uploading") return;
    this.bumpGeneration(id);
    this.replace(id, markComposerForRetry(item));
    if (!this.queue.includes(id)) this.queue.push(id);
    this.emit();
    this.pump();
  }

  async remove(id: string): Promise<void> {
    const item = findComposerAttachment(this.items, id);
    if (!item) return;
    this.bumpGeneration(id);
    const queueIndex = this.queue.indexOf(id);
    if (queueIndex >= 0) this.queue.splice(queueIndex, 1);
    this.items = removeComposerAttachment(this.items, id);
    this.emit();
    if (item.uploadedId) {
      try {
        await this.transport.remove(item.uploadedId);
      } catch {
        // Removal is best effort: the local item is gone even if the server row cannot be deleted.
      }
    }
  }

  async clear(): Promise<void> {
    const uploaded = this.items
      .filter((item) => !!item.uploadedId)
      .map((item) => item.uploadedId as string);
    for (const item of this.items) this.bumpGeneration(item.id);
    this.items = [];
    this.queue.length = 0;
    this.emit();
    await Promise.all(
      uploaded.map(async (uploadedId) => {
        try {
          await this.transport.remove(uploadedId);
        } catch {
          // Best effort.
        }
      }),
    );
  }

  ready(): HarnessComposerAttachment[] {
    return readyComposerAttachments(this.items);
  }

  dispose(): void {
    this.disposed = true;
    this.queue.length = 0;
    this.listeners.clear();
  }

  private pump(): void {
    if (this.disposed) return;
    while (this.inFlight < this.concurrency && this.queue.length > 0) {
      const id = this.queue.shift() as string;
      const item = findComposerAttachment(this.items, id);
      if (!item || item.status !== "queued") continue;
      const generation = this.generationOf(id);
      this.inFlight += 1;
      void this.runUpload(item, generation).finally(() => {
        this.inFlight -= 1;
        this.pump();
      });
    }
  }

  private async runUpload(item: HarnessComposerAttachment, generation: number): Promise<void> {
    this.replace(item.id, markComposerUploading(item));
    this.emit();
    try {
      const uploaded = await this.transport.upload(item.file);
      if (this.isStale(item.id, generation)) {
        await this.deleteOrphan(uploaded.id);
        return;
      }
      const current = findComposerAttachment(this.items, item.id);
      if (!current) return;
      this.replace(item.id, markComposerReady(current, uploaded));
      this.emit();
    } catch (error) {
      if (this.isStale(item.id, generation)) return;
      const current = findComposerAttachment(this.items, item.id);
      if (!current) return;
      this.replace(item.id, markComposerError(current, messageOf(error)));
      this.emit();
    }
  }

  private async deleteOrphan(uploadedId: string): Promise<void> {
    try {
      await this.transport.remove(uploadedId);
    } catch {
      // Best effort.
    }
  }

  private replace(id: string, next: HarnessComposerAttachment): void {
    this.items = replaceComposerAttachment(this.items, id, next);
  }

  private emit(): void {
    if (this.listeners.size === 0) return;
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }

  private bumpGeneration(id: string): number {
    const next = this.generationOf(id) + 1;
    this.generations.set(id, next);
    return next;
  }

  private generationOf(id: string): number {
    return this.generations.get(id) ?? 0;
  }

  private isStale(id: string, generation: number): boolean {
    return this.disposed || this.generationOf(id) !== generation;
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  if (typeof error === "string" && error.length > 0) return error;
  return "Upload failed";
}
