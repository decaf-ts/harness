import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { HarnessWorkspaceClient } from "./workspace-client";
import {
  WORKSPACE_FILE_DRAG_MIME,
  assertWorkspaceFileAccess,
  fileDragPayload,
  shouldAcceptWorkspaceResponse,
  workspaceFileMention,
} from "./workspace-path";
import {
  buildChildNodes,
  flattenVisibleTree,
  setNodeChildren,
  setNodeError,
  setNodeExpanded,
  setNodeLoading,
} from "./workspace-tree";
import type { WorkspaceTreeNode, WorkspaceTreeRow } from "./workspace.types";

let fileTreeSequence = 0;

@Component({
  selector: "ngx-harness-file-tree",
  templateUrl: "./file-tree.component.html",
  styleUrls: ["./file-tree.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class HarnessFileTreeComponent {
  private readonly client = inject(HarnessWorkspaceClient);
  private readonly log = Logging.for("HarnessFileTree");

  readonly workspaceId = input<string | null>(null);
  readonly activeWorkspaceId = input<string | null>(null);
  readonly workspaceTitle = input<string>("Workspace");

  readonly insertMention = output<string>();
  readonly openPath = output<{ path: string; workspaceId: string }>();

  readonly treeId = `harness-file-tree-${++fileTreeSequence}`;
  readonly root = signal<WorkspaceTreeNode[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly truncated = signal(false);
  readonly activeIndex = signal(0);
  readonly selectedPath = signal<string | null>(null);
  readonly copiedPath = signal<string | null>(null);
  readonly preview = signal<string | null>(null);
  readonly previewPath = signal<string | null>(null);
  readonly previewLoading = signal(false);
  readonly previewError = signal<string | null>(null);

  readonly rows = computed<WorkspaceTreeRow[]>(() => flattenVisibleTree(this.root()));
  readonly hasWorkspace = computed(() => (this.workspaceId() ?? "").length > 0);
  readonly tree = viewChild<ElementRef<HTMLElement>>("tree");

  private requestGeneration = 0;

  constructor() {
    effect(() => {
      const workspaceId = this.workspaceId();
      if (!workspaceId) {
        this.requestGeneration += 1;
        this.root.set([]);
        this.loading.set(false);
        this.error.set(null);
        this.selectedPath.set(null);
        this.clearPreview();
        return;
      }
      void this.loadRoot(workspaceId);
    });
  }

  isDirectory(node: WorkspaceTreeNode): boolean {
    return node.type === "directory";
  }

  async activate(row: WorkspaceTreeRow, index: number): Promise<void> {
    this.activeIndex.set(index);
    if (row.node.type === "directory") {
      await this.toggleDirectory(row.node);
      return;
    }
    await this.openFile(row.node);
  }

  async toggleDirectory(node: WorkspaceTreeNode): Promise<void> {
    if (node.expanded) {
      this.root.set(setNodeExpanded(this.root(), node.path, false));
      return;
    }
    if (node.children.length > 0) {
      this.root.set(setNodeExpanded(this.root(), node.path, true));
      return;
    }
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.requestGeneration;
    this.root.set(setNodeLoading(this.root(), node.path, true));
    try {
      const access = assertWorkspaceFileAccess(workspaceId, this.activeWorkspaceId(), node.path);
      const result = await this.client.listFiles(access.workspaceId, access.path, 1);
      if (!this.acceptResponse(generation, access.workspaceId)) return;
      this.root.set(
        setNodeChildren(
          this.root(),
          node.path,
          buildChildNodes(node.path, result, node.depth + 1),
        ),
      );
    } catch (error) {
      if (!this.acceptResponse(generation, workspaceId)) return;
      this.root.set(setNodeError(this.root(), node.path, messageOf(error)));
    }
  }

  async openFile(node: WorkspaceTreeNode): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.requestGeneration;
    this.selectedPath.set(node.path);
    this.openPath.emit({ path: node.path, workspaceId });
    this.previewPath.set(node.path);
    this.previewLoading.set(true);
    this.previewError.set(null);
    this.preview.set(null);
    try {
      const access = assertWorkspaceFileAccess(workspaceId, this.activeWorkspaceId(), node.path);
      const result = await this.client.readFile(access.workspaceId, access.path, {
        offset: 1,
        limit: 200,
      });
      if (!this.acceptResponse(generation, access.workspaceId)) return;
      this.preview.set(result.text);
    } catch (error) {
      if (!this.acceptResponse(generation, workspaceId)) return;
      this.previewError.set(messageOf(error));
    } finally {
      if (this.acceptResponse(generation, workspaceId)) this.previewLoading.set(false);
    }
  }

  clearPreview(): void {
    this.preview.set(null);
    this.previewPath.set(null);
    this.previewError.set(null);
    this.previewLoading.set(false);
  }

  insert(node: WorkspaceTreeNode): void {
    this.insertMention.emit(workspaceFileMention(node.path));
  }

  async copyPath(node: WorkspaceTreeNode): Promise<void> {
    const value = node.path;
    try {
      const clipboard = (globalThis as { navigator?: Navigator }).navigator?.clipboard;
      if (clipboard) await clipboard.writeText(value);
      this.copiedPath.set(value);
      setTimeout(() => {
        if (this.copiedPath() === value) this.copiedPath.set(null);
      }, 1500);
    } catch {
      this.copiedPath.set(null);
    }
  }

  onDragStart(node: WorkspaceTreeNode, event: DragEvent): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId || node.type === "directory" || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(WORKSPACE_FILE_DRAG_MIME, fileDragPayload(workspaceId, node.path));
    event.dataTransfer.setData("text/plain", node.path);
  }

  onRowClick(row: WorkspaceTreeRow, index: number): void {
    this.activeIndex.set(index);
    this.selectedPath.set(row.node.path);
  }

  async onKeydown(event: KeyboardEvent, row: WorkspaceTreeRow, index: number): Promise<void> {
    const rows = this.rows();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        this.focusRow(Math.min(index + 1, rows.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        this.focusRow(Math.max(index - 1, 0));
        break;
      case "ArrowRight":
        event.preventDefault();
        if (row.node.type === "directory" && !row.node.expanded) await this.toggleDirectory(row.node);
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (row.node.type === "directory" && row.node.expanded) {
          await this.toggleDirectory(row.node);
        } else {
          this.focusParent(row, index);
        }
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        await this.activate(row, index);
        break;
      default:
        break;
    }
  }

  private focusParent(row: WorkspaceTreeRow, index: number): void {
    const rows = this.rows();
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (rows[cursor].depth < row.depth) {
        this.focusRow(cursor);
        return;
      }
    }
  }

  private focusRow(index: number): void {
    this.activeIndex.set(index);
    const host = this.tree()?.nativeElement;
    const target = host?.querySelector<HTMLElement>(`[data-row-index="${index}"]`);
    target?.focus();
  }

  private async loadRoot(workspaceId: string): Promise<void> {
    const generation = (this.requestGeneration += 1);
    this.loading.set(true);
    this.error.set(null);
    this.root.set([]);
    this.clearPreview();
    this.activeIndex.set(0);
    try {
      const access = assertWorkspaceFileAccess(workspaceId, this.activeWorkspaceId(), ".");
      const result = await this.client.listFiles(access.workspaceId, access.path, 1);
      if (!this.acceptResponse(generation, access.workspaceId)) return;
      this.root.set(buildChildNodes(".", result, 1));
      this.truncated.set(result.truncated);
    } catch (error) {
      if (!this.acceptResponse(generation, workspaceId)) return;
      this.error.set(messageOf(error));
    } finally {
      if (this.acceptResponse(generation, workspaceId)) this.loading.set(false);
    }
  }

  private acceptResponse(generation: number, workspaceId: string): boolean {
    if (generation !== this.requestGeneration) return false;
    return shouldAcceptWorkspaceResponse(workspaceId, this.workspaceId());
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return String(error);
}
