import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { HarnessError } from "@decaf-ts/harness/shared";
import { asError } from "../utils/errors";
import { resolveHarnessApiBase } from "./harness-api.client";
import type {
  HarnessRunnerCatalogView,
  HarnessRunnerView,
} from "./harness-runners.types";

@Injectable({ providedIn: "root" })
export class HarnessRunnersApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = resolveHarnessApiBase();

  catalog(organizationId?: string): Promise<HarnessRunnerCatalogView> {
    const query = organizationId
      ? `?organizationId=${encodeURIComponent(organizationId)}`
      : "";
    return this.request<HarnessRunnerCatalogView>("GET", `/runners${query}`);
  }

  register(id: string, organizationId?: string): Promise<HarnessRunnerView> {
    return this.request<HarnessRunnerView>(
      "POST",
      `/runners/${encodeURIComponent(id)}/register`,
      organizationId ? { organizationId } : {},
    );
  }

  assign(
    id: string,
    assigned: boolean,
    organizationId?: string,
  ): Promise<HarnessRunnerView> {
    return this.request<HarnessRunnerView>(
      "PUT",
      `/runners/${encodeURIComponent(id)}/assignment`,
      organizationId ? { assigned, organizationId } : { assigned },
    );
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    try {
      if (method === "GET") {
        return await firstValueFrom(this.http.get<T>(url));
      }
      if (method === "PUT") {
        return await firstValueFrom(this.http.put<T>(url, body ?? {}));
      }
      return await firstValueFrom(this.http.post<T>(url, body ?? {}));
    } catch (error) {
      throw this.mapError(error, `Harness REST ${method} ${path} failed`);
    }
  }

  private mapError(error: unknown, message: string): HarnessError {
    if (error instanceof HarnessError) return error;
    if (error instanceof HttpErrorResponse) {
      return new HarnessError(
        `${message}: ${this.extractDetail(error)} (HTTP ${error.status})`,
        "HarnessHttpError",
        error.status || 500,
      );
    }
    return new HarnessError(
      `${message}: ${asError(error).message}`,
      "HarnessClientError",
      500,
    );
  }

  private extractDetail(error: HttpErrorResponse): string {
    const body = error.error;
    if (typeof body === "string" && body.length > 0) return body;
    if (body && typeof body === "object") {
      const record = body as Record<string, unknown>;
      const detail = record["message"] ?? record["error"];
      if (typeof detail === "string") return detail;
      if (Array.isArray(detail)) return detail.join(", ");
    }
    return error.message;
  }
}
