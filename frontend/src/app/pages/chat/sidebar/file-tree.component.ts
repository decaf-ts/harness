import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { SafeMarkdownComponent } from "../../plugins/safe-markdown.component";

/**
 * @description Preview rendering kind selected for a workspace file.
 * @summary `"markdown"` renders through the safe markdown component, `"image"`
 * loads raw bytes into an object URL, and `"code"`/`"text"` render as text.
 * @typedef {("markdown"|"image"|"text"|"code")} FilePreviewKind
 * @category Client
 */
type FilePreviewKind = "markdown" | "image" | "text" | "code";

/**
 * @description Lowercase extensions rendered as markdown.
 * @type {Set<string>}
 */
const MARKDOWN_EXTENSIONS = new Set(["md", "markdown", "mdx"]);
/**
 * @description Lowercase extensions rendered as inline images.
 * @summary Covers common raster formats (`png`, `jpg`, `jpeg`, `gif`, `webp`,
 * `bmp`, `ico`, `avif`); vector `svg` is rendered as preformatted code.
 * @type {Set<string>}
 */
const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "avif",
]);
/**
 * @description Lowercase extensions rendered as preformatted code.
 * @type {Set<string>}
 */
const CODE_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "jsonc", "html", "htm",
  "css", "scss", "sass", "less", "xml", "svg", "yml", "yaml", "toml", "ini", "sh",
  "bash", "zsh", "py", "rb", "go", "rs", "java", "kt", "kts", "c", "cc",
  "cpp", "h", "hpp", "cs", "php", "swift", "sql", "graphql", "gql", "vue",
  "svelte", "dockerfile", "makefile",
]);

/**
 * @description Classify a workspace path into a file preview kind.
 * @summary Handles dotfiles as extensions and known extensionless code
 * basenames; unknown extensions fall back to `"text"`.
 * @param {string} path - workspace-relative file path.
 * @returns {FilePreviewKind} the rendering mode for the file.
 * @function filePreviewKind
 * @category Client
 */
function filePreviewKind(path: string): FilePreviewKind {
  const name = (path ?? "").split(/[/\\]/).pop()?.toLowerCase() ?? "";
  const extension = name.startsWith(".") && !name.slice(1).includes(".")
    ? name.slice(1)
    : name.includes(".")
      ? name.slice(name.lastIndexOf(".") + 1)
      : name;
  if (MARKDOWN_EXTENSIONS.has(extension)) return "markdown";
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (CODE_EXTENSIONS.has(extension)) return "code";
  return "text";
}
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

/**
 * @description Workspace file explorer tree (`ngx-harness-file-tree`).
 * @summary Lazily loads one directory level per expansion, guards responses
 * against stale workspace switches through request generations, emits `@path`
 * mentions and drag payloads, and opens an inline preview for the selected
 * file. Image files load raw bytes into an object URL that is revoked on
 * replacement or clear; markdown is rendered through the safe markdown child.
 * @class HarnessFileTreeComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-file-tree",
  templateUrl: "./file-tree.component.html",
  styleUrls: ["./file-tree.component.scss"],
  imports: [AgentTranslateFallbackPipe, SafeMarkdownComponent],
  standalone: true,
})
export class HarnessFileTreeComponent {
  private readonly client = inject(HarnessWorkspaceClient);
  private readonly log = Logging.for("HarnessFileTree");
  private readonly destroyRef = inject(DestroyRef);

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
  /** Rendering kind chosen for the current preview selection. */
  readonly previewKind = signal<FilePreviewKind>("text");
  /** Object URL for an image preview, or `null` when no image is loaded. */
  readonly previewImageUrl = signal<string | null>(null);
  readonly previewLoading = signal(false);
  readonly previewError = signal<string | null>(null);

  readonly rows = computed<WorkspaceTreeRow[]>(() => flattenVisibleTree(this.root()));
  readonly hasWorkspace = computed(() => (this.workspaceId() ?? "").length > 0);
  readonly tree = viewChild<ElementRef<HTMLElement>>("tree");

  private requestGeneration = 0;

  constructor() {
    this.destroyRef.onDestroy(() => this.revokePreviewImage());
    effect(() => {
      const workspaceId = this.workspaceId();
      this.activeWorkspaceId();
      untracked(() => {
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
    });
  }

  /**
   * @description Report whether a tree node represents a folder.
   * @param {WorkspaceTreeNode} node - the tree node to test.
   * @returns {boolean} `true` for directory nodes.
   * @method
   */
  isDirectory(node: WorkspaceTreeNode): boolean {
    return node.type === "directory";
  }

  /**
   * @description Activate one tree row from keyboard or pointer input.
   * @summary Directories toggle expansion; files open their inline preview.
   * @param {WorkspaceTreeRow} row - the visible row to activate.
   * @param {number} index - the row's flat index for keyboard focus tracking.
   * @returns {Promise<void>} resolves when any directory or file load settles.
   * @method
   */
  async activate(row: WorkspaceTreeRow, index: number): Promise<void> {
    this.activeIndex.set(index);
    if (row.node.type === "directory") {
      await this.toggleDirectory(row.node);
      return;
    }
    await this.openFile(row.node);
  }

  /**
   * @description Toggle expansion of one directory node.
   * @summary Collapses an expanded directory, expands an already-loaded one,
   * or lazily loads the first child level through the workspace client.
   * Stale responses are dropped when the active workspace changes.
   * @param {WorkspaceTreeNode} node - the directory node to toggle.
   * @returns {Promise<void>} resolves when expansion or loading settles.
   * @method
   */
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

  /**
   * @description Open one file node and load its inline preview.
   * @summary Images fetch raw bytes and create an object URL; other files read
   * the first 200 lines through the workspace client. Response generations
   * reject stale results after a workspace switch.
   * @param {WorkspaceTreeNode} node - the file node to open.
   * @returns {Promise<void>} resolves when the preview load settles.
   * @method
   */
  async openFile(node: WorkspaceTreeNode): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.requestGeneration;
    this.selectedPath.set(node.path);
    this.openPath.emit({ path: node.path, workspaceId });
    this.revokePreviewImage();
    const kind = filePreviewKind(node.path);
    this.previewPath.set(node.path);
    this.previewKind.set(kind);
    this.previewLoading.set(true);
    this.previewError.set(null);
    this.preview.set(null);
    try {
      const access = assertWorkspaceFileAccess(workspaceId, this.activeWorkspaceId(), node.path);
      if (kind === "image") {
        const blob = await this.client.readFileBlob(access.workspaceId, access.path);
        if (!this.acceptResponse(generation, access.workspaceId)) return;
        if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
          this.previewImageUrl.set(URL.createObjectURL(blob));
        }
        return;
      }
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

  /**
   * @description Clear the active file preview and revoke any image URL.
   * @returns {void}
   * @method
   */
  clearPreview(): void {
    this.revokePreviewImage();
    this.preview.set(null);
    this.previewPath.set(null);
    this.previewKind.set("text");
    this.previewError.set(null);
    this.previewLoading.set(false);
  }

  /**
   * @description Revoke the current preview image object URL, if any.
   * @returns {void}
   * @method
   */
  private revokePreviewImage(): void {
    const current = this.previewImageUrl();
    if (!current) return;
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(current);
    }
    this.previewImageUrl.set(null);
  }

  /**
   * @description Emit the node's `@path` mention token to the host.
   * @param {WorkspaceTreeNode} node - the node to reference.
   * @returns {void}
   * @method
   */
  insert(node: WorkspaceTreeNode): void {
    this.insertMention.emit(workspaceFileMention(node.path));
  }

  /**
   * @description Copy a node's workspace-relative path to the clipboard.
   * @summary Marks the path as copied for 1.5 seconds and leaves the state
   * unmarked when clipboard access is unavailable or fails.
   * @param {WorkspaceTreeNode} node - the node whose path is copied.
   * @returns {Promise<void>} resolves after the copy attempt settles.
   * @method
   */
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

  /**
   * @description Start dragging a file node as a workspace reference payload.
   * @summary Only files are draggable; directories and missing workspaces are
   * ignored. Writes both the harness drag MIME payload and plain path text.
   * @param {WorkspaceTreeNode} node - the node being dragged.
   * @param {DragEvent} event - the originating drag event.
   * @returns {void}
   * @method
   */
  onDragStart(node: WorkspaceTreeNode, event: DragEvent): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId || node.type === "directory" || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(WORKSPACE_FILE_DRAG_MIME, fileDragPayload(workspaceId, node.path));
    event.dataTransfer.setData("text/plain", node.path);
  }

  /**
   * @description Select a visible row on pointer click.
   * @param {WorkspaceTreeRow} row - the clicked row.
   * @param {number} index - the row's flat index for active navigation.
   * @returns {void}
   * @method
   */
  onRowClick(row: WorkspaceTreeRow, index: number): void {
    this.activeIndex.set(index);
    this.selectedPath.set(row.node.path);
  }

  /**
   * @description Handle tree keyboard navigation for the focused row.
   * @summary Supports arrow up/down movement, arrow right/left expansion and
   * parent focus, and Enter/Space activation.
   * @param {KeyboardEvent} event - the keydown event.
   * @param {WorkspaceTreeRow} row - the currently active row.
   * @param {number} index - the active row's flat index.
   * @returns {Promise<void>} resolves when any triggered action settles.
   * @method
   */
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

/**
 * @description Extract a display message from an unknown thrown value.
 * @param {unknown} error - the caught error.
 * @returns {string} the error message, or the stringified value.
 * @function messageOf
 * @category Client
 */
function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return String(error);
}
