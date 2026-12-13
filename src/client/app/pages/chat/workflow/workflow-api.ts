import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { HarnessError } from "../../../../../core/errors";
import {
  HarnessApiClient,
  resolveHarnessApiBase,
} from "../../../services/harness-api.client";
import type { InteractionSnapshotLike, JobEntry } from "./workflow-state";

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

  async answerInteraction(
    id: string,
    answer: Record<string, any>,
    reason?: string
  ): Promise<InteractionSnapshotLike> {
    const view = await this.request<WorkflowInteractionView>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/answer`,
      { answer, ...(reason ? { reason } : {}) }
    );
    return this.toSnapshot(view);
  }

  async cancelInteraction(
    id: string,
    reason?: string
  ): Promise<InteractionSnapshotLike> {
    const view = await this.request<WorkflowInteractionView>(
      "POST",
      `/terminal/interactions/${encodeURIComponent(id)}/cancel`,
      reason ? { reason } : {}
    );
    return this.toSnapshot(view);
  }

  private toSnapshot(view: WorkflowInteractionView): InteractionSnapshotLike {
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
