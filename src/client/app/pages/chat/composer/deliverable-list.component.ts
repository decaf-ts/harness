import {
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { AgentTranslateFallbackPipe, ChatIconComponent } from "@decaf-ts/for-angular/agent";
import { HarnessApiClient } from "../../../services/harness-api.client";
import { HarnessWorkspaceClient } from "../sidebar/workspace-client";
import {
  deliverableFileName,
  deliverableStatusLabel,
  formatDeliverableBytes,
  isTextDeliverable,
  type DeliverableEventLike,
  type DeliverableViewLike,
} from "./deliverables";
import {
  DeliverablesController,
  emptyDeliverablesState,
  type DeliverablesState,
} from "./deliverables.controller";

let deliverableListId = 0;

@Component({
  selector: "ngx-harness-deliverable-list",
  templateUrl: "./deliverable-list.component.html",
  styleUrls: ["./deliverable-list.component.scss"],
  imports: [AgentTranslateFallbackPipe, ChatIconComponent],
  standalone: true,
})
export class HarnessDeliverableListComponent implements OnInit, OnChanges, OnDestroy {
  private readonly api = inject(HarnessApiClient);
  private readonly workspace = inject(HarnessWorkspaceClient);

  readonly sessionId = input<string | null>(null);
  readonly workspaceId = input<string | null>(null);

  readonly state = signal<DeliverablesState>(emptyDeliverablesState());
  readonly dialogTitleId = `harness-deliverable-preview-${++deliverableListId}`;

  private readonly previewDialog = viewChild<ElementRef<HTMLElement>>("previewDialog");
  private controller?: DeliverablesController;
  private unsubscribe?: () => void;
  private restoreFocus: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (!this.state().open) return;
      this.previewDialog()?.nativeElement.focus();
    });
  }

  ngOnInit(): void {
    const controller = new DeliverablesController({
      history: {
        history: (sessionId) => this.loadEvents(sessionId),
      },
      content: {
        read: async (workspaceId, path) => {
          const file = await this.workspace.readFile(workspaceId, path, { offset: 0, limit: 2000 });
          return file.text;
        },
      },
    });
    this.controller = controller;
    this.unsubscribe = controller.subscribe((state) => {
      this.state.set(state);
    });
    void this.controller.load(this.sessionId());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["sessionId"] && !changes["sessionId"].firstChange && this.controller) {
      void this.controller.load(this.sessionId());
    }
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
    this.controller?.dispose();
  }

  refresh(): void {
    void this.controller?.refresh();
  }

  open(item: DeliverableViewLike): void {
    this.restoreFocus = this.currentFocus();
    void this.controller?.open(item, isTextDeliverable(item) ? this.workspaceId() : null);
  }

  close(): void {
    this.controller?.close();
    this.restoreFocus?.focus();
    this.restoreFocus = null;
  }

  retryOpen(): void {
    void this.controller?.retryOpen(this.workspaceId());
  }

  fileName(item: DeliverableViewLike): string {
    return deliverableFileName(item);
  }

  statusLabel(item: DeliverableViewLike): string {
    return deliverableStatusLabel(item);
  }

  statusKey(item: DeliverableViewLike): string {
    return `harness.composer.deliverables.status.${item.status}`;
  }

  sizeLabel(item: DeliverableViewLike): string {
    return formatDeliverableBytes(item.size);
  }

  trackById(_index: number, item: DeliverableViewLike): string {
    return item.id;
  }

  private async loadEvents(sessionId: string): Promise<DeliverableEventLike[]> {
    const events = await this.api.history(sessionId);
    return events.map((event) => ({
      seq: event.seq,
      type: event.type,
      payload: event.payload,
      ts: event.ts,
    }));
  }

  private currentFocus(): HTMLElement | null {
    if (typeof document === "undefined") return null;
    return document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
}
