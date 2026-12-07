import {
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { reorderIds } from "./workspace-path";
import type { WorkspaceReorderRequest, WorkspaceView } from "./workspace.types";

let workspacePickerSequence = 0;

@Component({
  selector: "ngx-harness-workspace-picker",
  templateUrl: "./workspace-picker.component.html",
  styleUrls: ["./workspace-picker.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class HarnessWorkspacePickerComponent {
  readonly workspaces = input<WorkspaceView[]>([]);
  readonly activeWorkspaceId = input<string | null>(null);
  readonly loading = input<boolean>(false);
  readonly error = input<string | null>(null);

  readonly select = output<WorkspaceView>();
  readonly add = output<void>();
  readonly rename = output<{ workspaceId: string; title: string }>();
  readonly remove = output<string>();
  readonly reorder = output<WorkspaceReorderRequest>();
  readonly createSession = output<string>();

  readonly menuId = `harness-workspace-picker-${++workspacePickerSequence}`;
  readonly open = signal(false);
  readonly query = signal("");
  readonly renamingId = signal<string | null>(null);
  readonly renameDraft = signal("");
  readonly confirmDeleteId = signal<string | null>(null);
  readonly draggedId = signal<string | null>(null);
  readonly dropTargetId = signal<string | null>(null);

  readonly trigger = viewChild<ElementRef<HTMLButtonElement>>("trigger");

  readonly activeTitle = computed(() => {
    const active = this.workspaces().find(
      (workspace) => workspace.workspaceId === this.activeWorkspaceId(),
    );
    return active?.title || "Workspace";
  });

  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    if (query.length === 0) return this.workspaces();
    return this.workspaces().filter((workspace) => {
      const title = (workspace.title || "").toLowerCase();
      const path = (workspace.path || "").toLowerCase();
      return title.includes(query) || path.includes(query);
    });
  });

  toggle(): void {
    this.open.update((value) => !value);
    if (!this.open()) this.resetTransient();
  }

  close(): void {
    this.open.set(false);
    this.resetTransient();
    this.trigger()?.nativeElement.focus();
  }

  choose(workspace: WorkspaceView): void {
    this.select.emit(workspace);
    this.open.set(false);
    this.resetTransient();
  }

  requestAdd(): void {
    this.add.emit();
    this.open.set(false);
    this.resetTransient();
  }

  beginRename(workspace: WorkspaceView): void {
    this.renamingId.set(workspace.workspaceId);
    this.renameDraft.set(workspace.title || "");
    this.confirmDeleteId.set(null);
  }

  commitRename(workspace: WorkspaceView): void {
    const title = this.renameDraft().trim();
    this.renamingId.set(null);
    if (title.length === 0 || title === workspace.title) return;
    this.rename.emit({ workspaceId: workspace.workspaceId, title });
  }

  cancelRename(): void {
    this.renamingId.set(null);
    this.renameDraft.set("");
  }

  requestDelete(workspace: WorkspaceView): void {
    if (this.confirmDeleteId() === workspace.workspaceId) {
      this.confirmDeleteId.set(null);
      this.remove.emit(workspace.workspaceId);
      return;
    }
    this.confirmDeleteId.set(workspace.workspaceId);
  }

  onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  onRenameInput(event: Event): void {
    this.renameDraft.set((event.target as HTMLInputElement).value);
  }

  onDragStart(workspace: WorkspaceView, event: DragEvent): void {
    this.draggedId.set(workspace.workspaceId);
    this.confirmDeleteId.set(null);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", workspace.workspaceId);
    }
  }

  onDragOver(workspace: WorkspaceView, event: DragEvent): void {
    if (!this.draggedId()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    this.dropTargetId.set(workspace.workspaceId);
  }

  onDrop(workspace: WorkspaceView, event: DragEvent): void {
    const draggedId = this.draggedId();
    event.preventDefault();
    this.dropTargetId.set(null);
    this.draggedId.set(null);
    if (!draggedId || draggedId === workspace.workspaceId) return;
    const ordered = reorderIds(
      this.workspaces().map((item) => item.workspaceId),
      draggedId,
      workspace.workspaceId,
    );
    const beforeIndex = ordered.indexOf(draggedId) + 1;
    const beforeWorkspaceId = ordered[beforeIndex];
    this.reorder.emit({ workspaceId: draggedId, beforeWorkspaceId });
  }

  onDropAtEnd(event: DragEvent): void {
    const draggedId = this.draggedId();
    event.preventDefault();
    this.dropTargetId.set(null);
    this.draggedId.set(null);
    if (!draggedId) return;
    this.reorder.emit({ workspaceId: draggedId, beforeWorkspaceId: undefined });
  }

  onDragEnd(): void {
    this.draggedId.set(null);
    this.dropTargetId.set(null);
  }

  moveUp(workspace: WorkspaceView): void {
    const ids = this.workspaces().map((item) => item.workspaceId);
    const index = ids.indexOf(workspace.workspaceId);
    if (index <= 0) return;
    this.reorder.emit({ workspaceId: workspace.workspaceId, beforeWorkspaceId: ids[index - 1] });
  }

  moveDown(workspace: WorkspaceView): void {
    const ids = this.workspaces().map((item) => item.workspaceId);
    const index = ids.indexOf(workspace.workspaceId);
    if (index < 0 || index >= ids.length - 1) return;
    this.reorder.emit({
      workspaceId: workspace.workspaceId,
      beforeWorkspaceId: ids[index + 2],
    });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      this.close();
    }
  }

  private resetTransient(): void {
    this.query.set("");
    this.renamingId.set(null);
    this.renameDraft.set("");
    this.confirmDeleteId.set(null);
    this.draggedId.set(null);
    this.dropTargetId.set(null);
  }
}
