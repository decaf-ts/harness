/**
 * @module frontend/app/transport/harness-agent-command.transport
 * @description HTTP implementation of the slash-command plane transport.
 * @summary Reads the session catalogue (the global `GET /commands` before the session exists on the
 * server — a new conversation has none yet — or when the session route answers 404), creates the
 * session before a write, uploads staged attachments before posting the line, records dialog
 * feedback, downloads the session archive with the client's bearer token, and forwards the shared
 * notice service's plugin notices to catalogue listeners.
 */
import { Injectable, Injector, inject } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { CommandDescriptor } from "@decaf-ts/harness/shared";
import type {
  AgentCommandExecuteRequest,
  AgentCommandFeedbackInput,
  AgentCommandTransport,
} from "@decaf-ts/harness-chat/ui/shell";
import { CustomCommandsClient } from "@decaf-ts/harness-commands/ui/shell";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessConversationService, WorkspaceService } from "@decaf-ts/harness-workspaces/ui/shell";
import { HARNESS_WORKSPACE_API } from "@decaf-ts/harness-core/ui/common";
import {
  HarnessApiClient,
  resolveHarnessApiToken,
} from "../services/harness-api.client";

/**
 * @description Harness implementation of the client command transport
 * @summary Bound to `AGENT_COMMAND_TRANSPORT` by the application shell
 * (`app.config.ts`). Every write ensures the durable session exists first, in the
 * workspace of its conversation; a
 * new conversation therefore creates its session on the first dispatch and
 * never on a catalogue read.
 * @class HarnessAgentCommandTransport
 * @category Transport
 */
@Injectable({ providedIn: "root" })
export class HarnessAgentCommandTransport implements AgentCommandTransport {
  private readonly api = inject(HarnessApiClient);
  private readonly injector = inject(Injector);
  private readonly notices = inject(DcfHarnessNoticesService);
  /** Tells whether a conversation is a new one that the server has no session for yet. */
  private readonly workspace = inject(WorkspaceService, { optional: true });

  /**
   * Read the session catalogue of a conversation, or the global `GET /commands` before the session
   * exists on the server (a new conversation has none yet) or when the session route answers 404.
   */
  async list(sessionId?: string): Promise<CommandDescriptor[]> {
    if (!sessionId || this.workspace?.isUnstartedConversation(sessionId)) return this.globalCatalogue();
    try {
      return await this.api.listSessionCommands(sessionId);
    } catch (error) {
      if (errorStatusOf(error) === 404) return this.globalCatalogue();
      throw error;
    }
  }

  /** Create the session when missing, upload staged files, then post the line. */
  async execute(
    sessionId: string,
    request: AgentCommandExecuteRequest
  ): Promise<Awaited<ReturnType<HarnessApiClient["dispatchSessionCommand"]>>> {
    await this.api.ensureSession(sessionId, undefined, this.workspaceOf(sessionId));
    const attachments: { id: string }[] = [];
    for (const attachment of request.attachments ?? []) {
      if (!attachment.file) continue;
      const uploaded = await this.api.uploadAttachment(attachment.file);
      attachments.push({ id: uploaded.id });
    }
    return this.api.dispatchSessionCommand(sessionId, {
      line: request.line,
      ...(attachments.length > 0 ? { attachments } : {}),
    });
  }

  /** Create the session when missing, then expand a custom command. */
  async expand(
    sessionId: string,
    line: string,
    commandId?: string
  ): Promise<{ prompt: string }> {
    await this.api.ensureSession(sessionId, line.slice(0, 48), this.workspaceOf(sessionId));
    return new CustomCommandsClient(
      this.api.baseUrl,
      resolveHarnessApiToken()
    ).expand(sessionId, line, commandId);
  }

  /** Create the session when missing and record dialog feedback. */
  async recordFeedback(
    sessionId: string,
    feedback: AgentCommandFeedbackInput
  ): Promise<{ seq: number }> {
    await this.api.ensureSession(sessionId, undefined, this.workspaceOf(sessionId));
    return this.api.recordSessionFeedback(sessionId, feedback);
  }

  /** Fetch the archive with the client's token and save it as a blob. */
  async downloadExport(sessionId: string): Promise<void> {
    await this.api.ensureSession(sessionId, undefined, this.workspaceOf(sessionId));
    const exporter = this.injector.get(HARNESS_WORKSPACE_API, null) ?? this.api;
    await exporter.exportSession(sessionId);
  }

  /**
   * Subscribe to the plugin notices of the tab's single notice stream; returns the unsubscribe
   * callback. No stream is opened here.
   * @param {() => void} listener - invoked when the plugin catalogue changed.
   * @return {() => void} disposer that removes the listener.
   */
  onCatalogChange(listener: () => void): () => void {
    return this.notices.onNotice((notice) => {
      if (notice.type === "plugins") listener();
    });
  }

  /** The conversation of this pane, asked late so it resolves from the pane's own injector. */
  private conversation(): DcfHarnessConversationService | null {
    return this.injector.get(DcfHarnessConversationService, null);
  }

  /** Workspace a missing session is created in: the one of its conversation, else the active one. */
  private workspaceOf(sessionId: string): string | undefined {
    return this.conversation()?.workspaceOf(sessionId) ?? this.activeWorkspaceId();
  }

  private activeWorkspaceId(): string | undefined {
    return this.conversation()?.activeWorkspaceId() ?? undefined;
  }

  /** Map the global `GET /commands` palette rows onto the door-2 wire shape. */
  private async globalCatalogue(): Promise<CommandDescriptor[]> {
    const rows = await this.api.listCommands(this.activeWorkspaceId());
    return rows.map((row) => ({
      id: row.id,
      name: row.name ?? deriveCommandName(row.id),
      ...(row.description !== undefined
        ? { description: row.description }
        : {}),
      ...(row.definitionId !== undefined
        ? { definitionId: row.definitionId }
        : {}),
      ...(row.input !== undefined ? { input: row.input } : {}),
      ...(row.pluginId !== undefined ? { pluginId: row.pluginId } : {}),
      ...(row.scope !== undefined ? { scope: row.scope } : {}),
      enabled: row.enabled !== false,
      available: row.available !== false,
    }));
  }
}

/** HTTP status carried by a mapped harness client error, or `0`. */
function errorStatusOf(error: unknown): number {
  if (error instanceof HarnessError) return error.code;
  if (error instanceof Error && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : 0;
  }
  return 0;
}

/** Derive the door-2 command name from a contribution id when none is declared. */
function deriveCommandName(id: string): string {
  const derived = String(id ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return /^[a-z][a-z0-9_-]{0,63}$/.test(derived) ? derived : "command";
}
