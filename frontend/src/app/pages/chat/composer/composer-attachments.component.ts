import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  AgentTranslateFallbackPipe,
  ChatAttachmentInputComponent,
  ChatIconComponent,
} from "@decaf-ts/for-angular/agent";
import { Logging } from "@decaf-ts/logging";
import { HarnessApiClient } from "../../../services/harness-api.client";
import {
  COMPOSER_ATTACHMENT_ACCEPT,
  COMPOSER_ATTACHMENT_MAX_BYTES,
  composerPreviewKind,
  composerProgressPercent,
  formatAttachmentBytes,
  isImageMime,
  type ComposerAttachmentsState,
  type HarnessComposerAttachment,
  type HarnessComposerAttachmentRejection,
} from "./composer-attachments";
import {
  ComposerAttachmentsController,
  type ComposerAttachmentTransport,
} from "./composer-attachments.controller";

let composerAttachmentsId = 0;

@Component({
  selector: "ngx-harness-composer-attachments",
  templateUrl: "./composer-attachments.component.html",
  styleUrls: ["./composer-attachments.component.scss"],
  imports: [AgentTranslateFallbackPipe, ChatAttachmentInputComponent, ChatIconComponent],
  standalone: true,
})
export class HarnessComposerAttachmentsComponent implements OnInit, OnDestroy {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessComposerAttachments");

  readonly maxBytes = input<number>(COMPOSER_ATTACHMENT_MAX_BYTES);
  readonly disabled = input<boolean>(false);
  readonly concurrency = input<number>(3);

  readonly changed = output<ComposerAttachmentsState>();
  readonly ready = output<HarnessComposerAttachment[]>();
  readonly rejected = output<HarnessComposerAttachmentRejection[]>();

  readonly acceptPatterns = [...COMPOSER_ATTACHMENT_ACCEPT];
  readonly state = signal<ComposerAttachmentsState>({ items: [], counts: { total: 0, queued: 0, uploading: 0, ready: 0, error: 0 } });
  readonly activePreview = signal<HarnessComposerAttachment | null>(null);
  readonly previewTitleId = `harness-composer-preview-${++composerAttachmentsId}`;

  private readonly previewDialog = viewChild<ElementRef<HTMLElement>>("previewDialog");
  private controller?: ComposerAttachmentsController;
  private unsubscribe?: () => void;
  private readonly objectUrls = new Map<string, string>();
  private restoreFocus: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const item = this.activePreview();
      if (!item) return;
      this.previewDialog()?.nativeElement.focus();
    });
  }

  ngOnInit(): void {
    const transport: ComposerAttachmentTransport = {
      upload: async (file) => {
        const uploaded = await this.api.uploadAttachment(file);
        return { id: uploaded.id, url: uploaded.url };
      },
      remove: (uploadedId) => this.api.deleteAttachment(uploadedId),
    };
    const controller = new ComposerAttachmentsController({
      transport,
      maxBytes: this.maxBytes(),
      concurrency: this.concurrency(),
    });
    this.controller = controller;
    this.unsubscribe = controller.subscribe((state) => {
      this.state.set(state);
      this.changed.emit(state);
      this.ready.emit(state.items.filter((item) => item.status === "ready"));
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
    this.controller?.dispose();
    this.revokeObjectUrls();
  }

  onFilesSelected(files: File[]): void {
    if (this.disabled() || files.length === 0) return;
    const rejected = this.controller?.add(files) ?? [];
    if (rejected.length > 0) {
      this.log.debug("Rejected composer attachments", { count: rejected.length });
      this.rejected.emit(rejected);
    }
  }

  remove(id: string): void {
    if (this.disabled()) return;
    this.revokeObjectUrl(id);
    if (this.activePreview()?.id === id) this.closePreview();
    void this.controller?.remove(id);
  }

  retry(id: string): void {
    if (this.disabled()) return;
    this.controller?.retry(id);
  }

  openPreview(item: HarnessComposerAttachment): void {
    if (item.status === "error") return;
    this.restoreFocus = this.currentFocus();
    this.activePreview.set(item);
  }

  closePreview(): void {
    this.activePreview.set(null);
    this.restoreFocus?.focus();
    this.restoreFocus = null;
  }

  previewKind(item: HarnessComposerAttachment): string {
    return composerPreviewKind(item);
  }

  isImage(item: HarnessComposerAttachment): boolean {
    return isImageMime(item.mime);
  }

  imageUrl(item: HarnessComposerAttachment): string | null {
    if (item.url) return item.url;
    const cached = this.objectUrls.get(item.id);
    if (cached) return cached;
    const file = item.file as unknown as Blob;
    const urlApi = URL as typeof URL & { createObjectURL?: (blob: Blob) => string };
    if (typeof urlApi.createObjectURL !== "function") return null;
    if (typeof (file as { size?: number }).size !== "number") return null;
    const url = urlApi.createObjectURL(file);
    this.objectUrls.set(item.id, url);
    return url;
  }

  progressPercent(item: HarnessComposerAttachment): number {
    return composerProgressPercent(item);
  }

  formatSize(bytes: number): string {
    return formatAttachmentBytes(bytes);
  }

  trackById(_index: number, item: HarnessComposerAttachment): string {
    return item.id;
  }

  private revokeObjectUrl(id: string): void {
    const url = this.objectUrls.get(id);
    if (!url) return;
    const urlApi = URL as typeof URL & { revokeObjectURL?: (value: string) => void };
    urlApi.revokeObjectURL?.(url);
    this.objectUrls.delete(id);
  }

  private revokeObjectUrls(): void {
    for (const id of Array.from(this.objectUrls.keys())) this.revokeObjectUrl(id);
  }

  private currentFocus(): HTMLElement | null {
    if (typeof document === "undefined") return null;
    return document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
}
