import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FILES_EXTRA_UPDATES, type FilesExtraJob } from "../../shared/extras";
import { WORKSPACE_FILES_EXTRAS } from "./extras.transport";

const BASE = "http://harness.test";

function fakeUpdates() {
  const listeners: Array<(data?: unknown) => void> = [];
  return {
    listeners,
    updates: {
      observe: vi.fn((_name: string, _id: string, changed: (data?: unknown) => void) => {
        listeners.push(changed);
        return () => undefined;
      }),
    },
  };
}

function configure(updates: unknown) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: HARNESS_UI_API_BASE, useValue: BASE },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => "secret-token" },
      { provide: HARNESS_UPDATES, useValue: updates },
    ],
  });
  return TestBed.inject(WORKSPACE_FILES_EXTRAS);
}

describe("DcfHarnessFilesExtrasService", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("authenticates every extras route", async () => {
    const entry = fakeUpdates();
    const extras = configure(entry.updates);
    const http = TestBed.inject(HttpTestingController);
    const cases: Array<[() => Promise<unknown>, string, string]> = [
      [() => extras.list(), "GET", "/files/extras"],
      [() => extras.install("pdf"), "POST", "/files/extras/pdf/install"],
      [() => extras.cancel("pdf"), "DELETE", "/files/extras/pdf/install"],
      [() => extras.remove("pdf"), "DELETE", "/files/extras/pdf"],
      [() => extras.file("pdf", "pdf.min.mjs"), "GET", "/files/extras/pdf/files/pdf.min.mjs"],
    ];
    for (const [call, method, url] of cases) {
      const answer = call();
      const request = http.expectOne(`${BASE}${url}`);
      expect(request.request.method).toBe(method);
      expect(request.request.headers.get("Authorization")).toBe("Bearer secret-token");
      request.flush(request.request.responseType === "blob" ? new Blob() : { extras: [] });
      await answer;
    }
    http.verify();
  });

  it("events follows the install job: no piece reads the job by the route, a piece gives it", async () => {
    const entry = fakeUpdates();
    const extras = configure(entry.updates);
    const http = TestBed.inject(HttpTestingController);
    const jobs: FilesExtraJob[] = [];
    const controller = new AbortController();
    const done = extras.events((job) => jobs.push(job), controller.signal);
    expect(entry.updates.observe).toHaveBeenCalledWith(FILES_EXTRA_UPDATES, "all", expect.any(Function));
    const changed = entry.listeners[0];

    const reading: FilesExtraJob = { id: "pdf", state: "downloading", progress: 0.5 };
    changed();
    const request = http.expectOne(`${BASE}/files/extras/job`);
    expect(request.request.method).toBe("GET");
    expect(request.request.headers.get("Authorization")).toBe("Bearer secret-token");
    request.flush(reading);
    await Promise.resolve();
    expect(jobs).toEqual([reading]);

    const ready: FilesExtraJob = { id: "pdf", state: "ready" };
    changed(ready);
    expect(jobs).toEqual([reading, ready]);
    controller.abort();
    await done;
    TestBed.resetTestingModule();
  });

  it("events keeps a piece that arrives while a read is on its way and drops the late answer", async () => {
    const entry = fakeUpdates();
    const extras = configure(entry.updates);
    const http = TestBed.inject(HttpTestingController);
    const jobs: FilesExtraJob[] = [];
    const controller = new AbortController();
    const done = extras.events((job) => jobs.push(job), controller.signal);
    const changed = entry.listeners[0];

    changed();
    const request = http.expectOne(`${BASE}/files/extras/job`);
    const ready: FilesExtraJob = { id: "pdf", state: "ready" };
    changed(ready);
    request.flush({ id: "pdf", state: "downloading", progress: 0.25 });
    await Promise.resolve();
    expect(jobs).toEqual([ready]);
    controller.abort();
    await done;
    TestBed.resetTestingModule();
  });

  it("events resolves without a read when the caller already aborted", async () => {
    const entry = fakeUpdates();
    const extras = configure(entry.updates);
    const controller = new AbortController();
    controller.abort();
    await expect(extras.events(() => undefined, controller.signal)).resolves.toBeUndefined();
    expect(entry.updates.observe).not.toHaveBeenCalled();
  });
});
