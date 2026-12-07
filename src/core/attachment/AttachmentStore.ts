import {
  collectToBuffer,
  computeSha256,
  type BlobStoreService,
} from "@decaf-ts/integrations/blob";
import { DEFAULT_ATTACHMENT_PREFIX, type AttachmentStorePutResult } from "./types";

export class AttachmentStore {
  constructor(
    private readonly blob: BlobStoreService,
    private readonly prefix: string = DEFAULT_ATTACHMENT_PREFIX
  ) {}

  get store(): BlobStoreService {
    return this.blob;
  }

  storageKeyFor(sha256: string): string {
    return `${this.prefix}/${sha256}`;
  }

  async put(data: Buffer): Promise<AttachmentStorePutResult> {
    const sha256 = await computeSha256(data);
    const storageKey = this.storageKeyFor(sha256);
    const deduped = await this.blob.has(storageKey);
    if (!deduped) {
      await this.blob.put(storageKey, data, {
        contentType: "application/octet-stream",
        metadata: { sha256 },
      });
    }
    return { storageKey, sha256, size: data.length, deduped };
  }

  async get(storageKey: string): Promise<Buffer> {
    const result = await this.blob.get(storageKey);
    return collectToBuffer(result.value);
  }

  async has(storageKey: string): Promise<boolean> {
    return this.blob.has(storageKey);
  }

  async delete(storageKey: string): Promise<void> {
    await this.blob.delete(storageKey);
  }

  async list(prefix: string = this.prefix) {
    return this.blob.list({ prefix });
  }
}
