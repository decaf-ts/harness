import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import type {
  TerminalApprovalDecision,
  TerminalInteractionSnapshot,
  TerminalQuestionResult,
} from "@decaf-ts/for-angular/terminal";
import { firstValueFrom } from "rxjs";
import { HarnessError } from "../../../../../core/errors";
import {
  HarnessApiClient,
  resolveHarnessApiBase,
  type HarnessApprovalCredential,
} from "../../../services/harness-api.client";
import { HarnessApprovalAccessService } from "../../../services/harness-approval-access.service";
import { isApprovalUnauthorized } from "../../../utils/errors";
import type {
  InteractionKindLike,
  InteractionSnapshotLike,
  JobEntry,
} from "./workflow-state";

/**
 * @description Approval access options for one workflow interaction request
 * @summary Carries the interaction kind and an optional human approval
 * credential so approval decisions and cancellations can be authenticated
 * while question interactions stay credential-free.
 * @interface WorkflowInteractionAccessOptions
 * @category Client
 */
export interface WorkflowInteractionAccessOptions {
  /** Interaction kind; defaults to the answer shape or the resolved snapshot. */
  kind?: InteractionKindLike;
  /** Explicit human approval credential override for approval interactions. */
  credential?: HarnessApprovalCredential;
}

/**
 * @description Job entry as returned by the harness workflow `/jobs` route.
 * @summary Mirrors the server job view so the chat workflow surface can render
 * running work without importing the server package.
 * @interface WorkflowJobView
 * @category Client
 */
export interface WorkflowJobView {
  id: string;
  kind: string;
  label: string;
  status: string;
  progress?: string;
  detail?: string;
  startedAt: number;
  finishedAt?: number;
  exitCode?: number;
}

/**
 * @description A pending question or approval interaction returned by the
 * workflow `/interactions` route.
 * @summary Carries the lifecycle status, the payload the agent asked about, the
 * answer when resolved, and the expiry instant.
 * @interface WorkflowInteractionView
 * @category Client
 */
export interface WorkflowInteractionView {
  id: string;
  sessionId: string;
  kind: "question" | "approval";
  status: string;
  payload: Record<string, any>;
  answer?: Record<string, any>;
  reason?: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
}

/**
 * @description HTTP client for the workflow job and interaction routes.
 * @summary Normalizes the server's job and interaction views for the chat
 * surface (`jobs`, `interactions`), submits answers and cancellations, and wraps
 * transport failures in a `HarnessError` carrying the HTTP status.
 * @class HarnessWorkflowApi
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class HarnessWorkflowApi {
  private readonly http = inject(HttpClient);
  private readonly harnessApi = inject(HarnessApiClient);
  private readonly approvalAccess = inject(HarnessApprovalAccessService);
  readonly baseUrl = resolveHarnessApiBase();

  async jobs(sessionId?: string): Promise<JobEntry[]> {
    if (!sessionId) return [];
    const views = await this.request<WorkflowJobView[]>(
      "GET",
      `/jobs?sessionId=${encodeURIComponent(sessionId)}`
    );
    return (Array.isArray(views) ? views : []).map((view) => ({
      id: view.id,
      kind: view.kind,
      label: view.label,
      status: view.status,
      ...(view.progress === undefined ? {} : { progress: view.progress }),
      ...(view.detail === undefined ? {} : { detail: view.detail }),
      ...(typeof view.startedAt === "number"
        ? { startedAt: view.startedAt }
        : {}),
      ...(view.finishedAt === undefined ? {} : { finishedAt: view.finishedAt }),
      ...(view.exitCode === undefined ? {} : { exitCode: view.exitCode }),
    }));
  }

  async interactions(sessionId?: string): Promise<InteractionSnapshotLike[]> {
    if (!sessionId) return [];
    // `/terminal/interactions` belongs to the optional terminal plugin, so a
    // disabled plugin must not issue the request at all (D-P6-A).
    if (!(await this.harnessApi.isPluginEnabled("terminal"))) return [];
    const views = await this.request<WorkflowInteractionView[]>(
      "GET",
      `/terminal/interactions?sessionId=${encodeURIComponent(sessionId)}`
    );
    return (Array.isArray(views) ? views : []).map((view) => ({
      id: view.id,
      sessionId: view.sessionId,
      kind: view.kind,
      status: view.status,
      payload: view.payload ?? {},
      ...(view.answer === undefined ? {} : { answer: view.answer }),
      ...(view.reason === undefined ? {} : { reason: view.reason }),
      createdAt: view.createdAt,
      updatedAt: view.updatedAt,
      ...(view.expiresAt === undefined ? {} : { expiresAt: view.expiresAt }),
    }));
  }

  /**
   * @description Answer a terminal question or record an approval decision
   * @summary Resolves the interaction kind, attaches the human approval
   * credential for approval decisions, consumes a one-time nonce on success,
   * and invalidates the credential on 401/403 rejections.
   * @param {string} id The interaction id.
   * @param {Record<string, any>} answer The answer or approval decision body.
   * @param {string} [reason] Optional reason recorded with the decision.
   * @param {WorkflowInteractionAccessOptions} [options] Kind and optional credential override.
   * @return {Promise<InteractionSnapshotLike>} the settled interaction snapshot.
   */
  async answerInteraction(
    id: string,
    answer: Record<string, any>,
    reason?: string,
    options: WorkflowInteractionAccessOptions = {}
  ): Promise<InteractionSnapshotLike> {
    const kind = this.isApprovalAnswer(answer, options.kind)
      ? "approval"
      : options.kind ?? "question";
    const credential =
      kind === "approval"
        ? options.credential ?? this.approvalAccess.actionCredential()
        : undefined;
    try {
      const view = await this.harnessApi.answerTerminalInteraction(
        id,
        answer as TerminalQuestionResult | TerminalApprovalDecision,
        reason,
        {
          kind,
          ...(credential ? { credential } : {}),
        }
      );
      if (kind === "approval") this.approvalAccess.consume();
      return this.toSnapshot(view);
    } catch (error) {
      if (kind === "approval" && isApprovalUnauthorized(error)) {
        this.approvalAccess.invalidate(error);
      }
      throw error;
    }
  }

  /**
   * @description Cancel a pending terminal interaction
   * @summary Resolves the interaction kind from the snapshot when omitted,
   * attaches the human approval credential for approval cancellations,
   * consumes a one-time nonce on success, and invalidates the credential on
   * 401/403 rejections.
   * @param {string} id The interaction id.
   * @param {string} [reason] Optional cancellation reason.
   * @param {WorkflowInteractionAccessOptions} [options] Kind and optional credential override.
   * @return {Promise<InteractionSnapshotLike>} the cancelled interaction snapshot.
   */
  async cancelInteraction(
    id: string,
    reason?: string,
    options: WorkflowInteractionAccessOptions = {}
  ): Promise<InteractionSnapshotLike> {
    const kind =
      options.kind ?? (await this.harnessApi.terminalInteraction(id)).kind;
    const credential =
      kind === "approval"
        ? options.credential ?? this.approvalAccess.actionCredential()
        : undefined;
    try {
      const view = await this.harnessApi.cancelTerminalInteraction(
        id,
        reason,
        {
          kind,
          ...(credential ? { credential } : {}),
        }
      );
      if (kind === "approval") this.approvalAccess.consume();
      return this.toSnapshot(view);
    } catch (error) {
      if (kind === "approval" && isApprovalUnauthorized(error)) {
        this.approvalAccess.invalidate(error);
      }
      throw error;
    }
  }

  private isApprovalAnswer(
    answer: Record<string, any> | undefined,
    kind?: InteractionKindLike
  ): boolean {
    return (
      kind === "approval" ||
      (!!answer &&
        typeof answer === "object" &&
        typeof answer["approved"] === "boolean")
    );
  }

  private toSnapshot(
    view: WorkflowInteractionView | TerminalInteractionSnapshot
  ): InteractionSnapshotLike {
    return {
      id: view.id,
      sessionId: view.sessionId,
      kind: view.kind,
      status: view.status,
      payload: view.payload ?? {},
      ...(view.answer === undefined ? {} : { answer: view.answer }),
      ...(view.reason === undefined ? {} : { reason: view.reason }),
      createdAt: view.createdAt,
      updatedAt: view.updatedAt,
      ...(view.expiresAt === undefined ? {} : { expiresAt: view.expiresAt }),
    };
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    try {
      if (method === "GET") {
        return await firstValueFrom(this.http.get<T>(url));
      }
      return await firstValueFrom(this.http.post<T>(url, body ?? {}));
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        throw new HarnessError(
          `Harness workflow request ${method} ${path} failed (HTTP ${error.status})`,
          "HarnessWorkflowHttpError",
          error.status || 500
        );
      }
      throw new HarnessError(
        `Harness workflow request ${method} ${path} failed`,
        "HarnessWorkflowError",
        500
      );
    }
  }
}
