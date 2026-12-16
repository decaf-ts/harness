import { Component, OnInit, inject, input, output, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { HarnessWorkspaceClient } from "./workspace-client";
import { HarnessWorkspacePickerComponent } from "./workspace-picker.component";
import { HarnessDirectoryPickerComponent } from "./directory-picker.component";
import { HarnessFileTreeComponent } from "./file-tree.component";
import type { WorkspaceReorderRequest, WorkspaceView } from "./workspace.types";

/**
 * @description Chat workspace sidebar (`ngx-harness-chat-sidebar`).
 * @summary Loads the workspace baseline, selects an active workspace (honoring
 * `preferredWorkspaceId` when it exists), and hosts the workspace picker,
 * directory picker, and file tree.
 * @class HarnessChatSidebarComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-chat-sidebar",
  templateUrl: "./sidebar.component.html",
  styleUrls: ["./sidebar.component.scss"],
  imports: [
    AgentTranslateFallbackPipe,
    HarnessWorkspacePickerComponent,
    HarnessDirectoryPickerComponent,
    HarnessFileTreeComponent,
  ],
  standalone: true,
})
export class HarnessChatSidebarComponent implements OnInit {
  private readonly client = inject(HarnessWorkspaceClient);
  private readonly log = Logging.for("HarnessChatSidebar");

  readonly sessionId = input<string | null>(null);
  /**
   * Workspace id to prefer when selecting the sidebar's active workspace
   * @summary Applied only when the baseline contains that workspace; otherwise
   * the baseline's active workspace or first available workspace is used.
   */
  readonly preferredWorkspaceId = input<string | null>(null);
  readonly insertMention = output<string>();
  readonly closed = output<void>();
  readonly workspaceChanged = output<string>();

  readonly workspaces = signal<WorkspaceView[]>([]);
  readonly activeWorkspaceId = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly pickerOpen = signal(false);
  readonly creating = signal(false);

  readonly activeWorkspace = signal<WorkspaceView | null>(null);

  ngOnInit(): void {
    void this.refresh();
  }

  toggle(): void {
    this.closed.emit();
  }

  /**
   * @description Reload the workspace baseline and select the active workspace.
   * @summary Resolves the active workspace from {@link preferredWorkspaceId},
   * then the baseline's active id, then the first available workspace.
   * @returns {Promise<void>} resolves once the baseline is applied.
   * @method
   */
  async refresh(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const baseline = await this.client.baseline();
      this.workspaces.set(baseline.items);
      const preferred = this.preferredWorkspaceId();
      const activeId =
        (preferred &&
        baseline.items.some((item) => item.workspaceId === preferred)
          ? preferred
          : undefined) ??
        baseline.activeWorkspaceId ??
        baseline.workspaceIds.find((id) => baseline.items.some((item) => item.workspaceId === id)) ??
        null;
      this.activeWorkspaceId.set(activeId);
      this.activeWorkspace.set(
        baseline.items.find((item) => item.workspaceId === activeId) ?? null,
      );
    } catch (error) {
      this.error.set(messageOf(error));
      this.log.debug("Failed to load workspace baseline", { error: messageOf(error) });
    } finally {
      this.loading.set(false);
    }
  }

  async selectWorkspace(workspace: WorkspaceView): Promise<void> {
    this.error.set(null);
    this.activeWorkspaceId.set(workspace.workspaceId);
    this.activeWorkspace.set(workspace);
    this.workspaceChanged.emit(workspace.workspaceId);
    try {
      await this.client.select(workspace.workspaceId);
      const sessionId = this.sessionId();
      if (sessionId) {
        try {
          await this.client.attachSession(workspace.workspaceId, sessionId);
        } catch (error) {
          this.log.debug("Session could not be attached to workspace", { error: messageOf(error) });
        }
      }
    } catch (error) {
      this.error.set(messageOf(error));
    }
  }

  requestAdd(): void {
    this.error.set(null);
    this.pickerOpen.set(true);
  }

  closePicker(): void {
    this.pickerOpen.set(false);
  }

  async createFromPicker(path: string): Promise<void> {
    this.creating.set(true);
    this.error.set(null);
    try {
      const value = await this.client.create({ path });
      this.pickerOpen.set(false);
      await this.refresh();
      await this.selectWorkspace(value.workspace);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.creating.set(false);
    }
  }

  async renameWorkspace(event: { workspaceId: string; title: string }): Promise<void> {
    this.error.set(null);
    try {
      await this.client.rename(event.workspaceId, event.title);
      await this.refresh();
    } catch (error) {
      this.error.set(messageOf(error));
    }
  }

  async removeWorkspace(workspaceId: string): Promise<void> {
    this.error.set(null);
    try {
      await this.client.remove(workspaceId);
      await this.refresh();
    } catch (error) {
      this.error.set(messageOf(error));
    }
  }

  async reorderWorkspace(request: WorkspaceReorderRequest): Promise<void> {
    this.error.set(null);
    try {
      await this.client.reorder(request.workspaceId, request.beforeWorkspaceId);
      await this.refresh();
    } catch (error) {
      this.error.set(messageOf(error));
    }
  }

  onInsertMention(token: string): void {
    this.insertMention.emit(token);
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return String(error);
}
