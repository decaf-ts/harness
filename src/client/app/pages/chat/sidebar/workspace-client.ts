import { HttpClient, HttpErrorResponse, HttpHeaders } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { Logging } from "@decaf-ts/logging";
import { asError } from "../../../utils/errors";
import { HarnessError } from "../../../../../core/errors";
import {
  HarnessApiClient,
  resolveHarnessApiToken,
} from "../../../services/harness-api.client";
import {
  requireWorkspaceId,
  workspaceFilesPath,
} from "./workspace-path";
import type {
  DirectoryListing,
  WorkspaceBaseline,
  WorkspaceCreateValue,
  WorkspaceDirectoryResult,
  WorkspaceFileMeta,
  WorkspaceFileRange,
  WorkspaceFileText,
  WorkspaceView,
} from "./workspace.types";

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

/**
 * @description REST client for workspace registry and workspace file endpoints.
 * @summary Wraps the `/workspaces` baseline/picker/file routes with the harness
 * auth token, typed responses, and mapped errors for the chat sidebar.
 * @class HarnessWorkspaceClient
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class HarnessWorkspaceClient {
  private readonly http = inject(HttpClient);
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessWorkspaceClient");

  baseline(): Promise<WorkspaceBaseline> {
    return this.request<WorkspaceBaseline>("GET", "/workspaces/baseline");
  }

  list(): Promise<WorkspaceView[]> {
    return this.request<WorkspaceView[]>("GET", "/workspaces");
  }

  select(workspaceId: string): Promise<{ workspace: WorkspaceView } | undefined> {
    return this.request<{ workspace: WorkspaceView } | undefined>(
      "POST",
      `/workspaces/${encodeURIComponent(requireWorkspaceId(workspaceId))}/select`,
      {},
    );
  }

  create(input: { path: string; title?: string }): Promise<WorkspaceCreateValue> {
    return this.request<WorkspaceCreateValue>("POST", "/workspaces", input);
  }

  rename(workspaceId: string, title: string): Promise<{ workspace: WorkspaceView }> {
    return this.request<{ workspace: WorkspaceView }>(
      "PATCH",
      `/workspaces/${encodeURIComponent(requireWorkspaceId(workspaceId))}`,
      { title },
    );
  }

  remove(workspaceId: string): Promise<{ deleted: true }> {
    return this.request<{ deleted: true }>(
      "DELETE",
      `/workspaces/${encodeURIComponent(requireWorkspaceId(workspaceId))}`,
    );
  }

  reorder(workspaceId: string, beforeWorkspaceId?: string): Promise<{ workspaceIds: string[] }> {
    return this.request<{ workspaceIds: string[] }>(
      "POST",
      `/workspaces/${encodeURIComponent(requireWorkspaceId(workspaceId))}/order`,
      beforeWorkspaceId === undefined ? {} : { beforeWorkspaceId },
    );
  }

  attachSession(workspaceId: string, sessionId: string): Promise<{ workspace: WorkspaceView }> {
    return this.request<{ workspace: WorkspaceView }>(
      "POST",
      `/workspaces/${encodeURIComponent(requireWorkspaceId(workspaceId))}/sessions`,
      { sessionId },
    );
  }

  pickerList(path?: string): Promise<DirectoryListing> {
    const query = path === undefined ? "" : `?path=${encodeURIComponent(path)}`;
    return this.request<DirectoryListing>("GET", `/workspaces/picker/list${query}`);
  }

  pickerCreate(path: string, name: string): Promise<string> {
    return this.requestText("POST", "/workspaces/picker/create", { path, name });
  }

  listFiles(
    workspaceId: string,
    path = ".",
    depth = 1,
  ): Promise<WorkspaceDirectoryResult> {
    return this.request<WorkspaceDirectoryResult>(
      "GET",
      workspaceFilesPath(workspaceId, "list", path, { depth }),
    );
  }

  readFile(
    workspaceId: string,
    path: string,
    range: WorkspaceFileRange = {},
  ): Promise<WorkspaceFileText> {
    return this.request<WorkspaceFileText>(
      "GET",
      workspaceFilesPath(workspaceId, "read", path, {
        offset: range.offset,
        limit: range.limit,
      }),
    );
  }

  fileMeta(workspaceId: string, path: string): Promise<WorkspaceFileMeta> {
    return this.request<WorkspaceFileMeta>(
      "GET",
      workspaceFilesPath(workspaceId, "meta", path),
    );
  }

  /**
   * @description Read raw file bytes from one workspace path.
   * @summary Requests the `/workspaces/:workspaceId/files/raw` endpoint with a
   * blob response type so image previews can bind an object URL.
   * @param {string} workspaceId - the workspace id.
   * @param {string} path - workspace-relative file path.
   * @returns {Promise<Blob>} the raw file bytes.
   * @throws {Error} mapped workspace error when the request fails.
   * @method
   */
  async readFileBlob(workspaceId: string, path: string): Promise<Blob> {
    const url = `${this.api.baseUrl}${workspaceFilesPath(workspaceId, "raw", path)}`;
    const token = resolveHarnessApiToken();
    const headers = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;
    try {
      return await firstValueFrom(
        this.http.get(url, { headers, responseType: "blob" }),
      );
    } catch (error) {
      this.log.error(`Harness workspace file raw read failed`, asError(error));
      throw this.mapError(error, "Harness workspace file raw read failed");
    }
  }

  private async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    const url = `${this.api.baseUrl}${path}`;
    const token = resolveHarnessApiToken();
    const headers = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;
    try {
      if (method === "GET") {
        return await firstValueFrom(this.http.get<T>(url, { headers }));
      }
      if (method === "DELETE") {
        return (await firstValueFrom(
          this.http.delete<void>(url, { headers }),
        )) as unknown as T;
      }
      if (method === "PATCH") {
        return await firstValueFrom(this.http.patch<T>(url, body ?? {}, { headers }));
      }
      return await firstValueFrom(this.http.post<T>(url, body ?? {}, { headers }));
    } catch (error) {
      this.log.error(`Harness workspace REST ${method} ${path} failed`, asError(error));
      throw this.mapError(error, `Harness workspace REST ${method} ${path} failed`);
    }
  }

  private async requestText(
    method: HttpMethod,
    path: string,
    body?: unknown,
  ): Promise<string> {
    const url = `${this.api.baseUrl}${path}`;
    const token = resolveHarnessApiToken();
    const headers = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;
    try {
      return await firstValueFrom(
        this.http.request(method, url, {
          body,
          headers,
          responseType: "text",
        }),
      );
    } catch (error) {
      this.log.error(`Harness workspace REST ${method} ${path} failed`, asError(error));
      throw this.mapError(error, `Harness workspace REST ${method} ${path} failed`);
    }
  }

  private mapError(error: unknown, message: string): HarnessError {
    if (error instanceof HarnessError) return error;
    if (error instanceof HttpErrorResponse) {
      const detail = extractHttpDetail(error);
      return new HarnessError(
        `${message}: ${detail} (HTTP ${error.status})`,
        "HarnessWorkspaceHttpError",
        error.status || 500,
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new HarnessError(`${message}: ${detail}`, "HarnessWorkspaceClientError", 500);
  }
}

function extractHttpDetail(error: HttpErrorResponse): string {
  const body = error.error;
  if (typeof body === "string" && body.length > 0) return body;
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const message = record["message"] ?? record["error"];
    if (typeof message === "string") return message;
    if (Array.isArray(message)) return message.join(", ");
  }
  return error.message;
}
