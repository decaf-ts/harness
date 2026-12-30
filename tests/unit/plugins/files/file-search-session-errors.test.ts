import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { FileSearchService } from "../../../../plugins/files/src/backend/services/FileSearchService";
import { FilesNotFoundError } from "../../../../plugins/files/src/shared/errors";
import {
  HarnessError,
  SessionNotFoundError,
} from "../../../../src/shared/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("FileSearchService session errors", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function stubSessions(error: unknown): void {
    const original = Service.get.bind(Service);
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key === "harness-sessions") {
        return {
          async getSession() {
            throw error;
          },
        };
      }
      return original(key as never);
    }) as typeof Service.get);
  }

  it("keeps a failed session read instead of calling it an unknown session", async () => {
    const failure = new HarnessError("storage busy", "StorageBusy", 503);
    stubSessions(failure);
    const service = new FileSearchService();
    await expect((service as any).assertSession("session-1")).rejects.toBe(
      failure
    );
  });

  it("maps only a missing session to FilesNotFoundError", async () => {
    stubSessions(new SessionNotFoundError("Session was not found"));
    const service = new FileSearchService();
    await expect(
      (service as any).assertSession("session-1")
    ).rejects.toBeInstanceOf(FilesNotFoundError);
  });
});
