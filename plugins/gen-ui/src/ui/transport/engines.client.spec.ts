import { TestBed } from "@angular/core/testing";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GENUI_ENGINE_UPDATES, type GenuiEngineJob } from "../../shared/engines";
import { GENUI_ENGINES_TRANSPORT } from "./engines.transport";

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
      { provide: HARNESS_UI_API_BASE, useValue: BASE },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => "secret-token" },
      { provide: HARNESS_UPDATES, useValue: updates },
    ],
  });
  return TestBed.inject(GENUI_ENGINES_TRANSPORT);
}

function answer(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("DcfHarnessGenuiEnginesService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it("events follows the install job: no piece reads the job by the route, a piece gives it", async () => {
    const entry = fakeUpdates();
    const fetchMock = vi.fn(async () =>
      answer({ id: "mermaid", state: "downloading", progress: 0.5 } satisfies GenuiEngineJob)
    );
    vi.stubGlobal("fetch", fetchMock);
    const engines = configure(entry.updates);
    const jobs: GenuiEngineJob[] = [];
    const controller = new AbortController();
    const done = engines.events((job) => jobs.push(job), controller.signal);
    expect(entry.updates.observe).toHaveBeenCalledWith(
      GENUI_ENGINE_UPDATES,
      "all",
      expect.any(Function)
    );
    const changed = entry.listeners[0];

    changed();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/genui/engines/job`);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer secret-token");
    await vi.waitFor(() => expect(jobs).toEqual([{ id: "mermaid", state: "downloading", progress: 0.5 }]));

    const ready: GenuiEngineJob = { id: "mermaid", state: "ready" };
    changed(ready);
    expect(jobs).toEqual([{ id: "mermaid", state: "downloading", progress: 0.5 }, ready]);
    controller.abort();
    await done;
  });

  it("events keeps a piece that arrives while a read is on its way and drops the late answer", async () => {
    const entry = fakeUpdates();
    let settle: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          settle = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const engines = configure(entry.updates);
    const jobs: GenuiEngineJob[] = [];
    const controller = new AbortController();
    const done = engines.events((job) => jobs.push(job), controller.signal);
    const changed = entry.listeners[0];

    changed();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const ready: GenuiEngineJob = { id: "mermaid", state: "ready" };
    changed(ready);
    settle(answer({ id: "mermaid", state: "downloading", progress: 0.25 }));
    await Promise.resolve();
    await Promise.resolve();
    expect(jobs).toEqual([ready]);
    controller.abort();
    await done;
  });

  it("events resolves without a read when the caller already aborted", async () => {
    const entry = fakeUpdates();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const engines = configure(entry.updates);
    const controller = new AbortController();
    controller.abort();
    await expect(engines.events(() => undefined, controller.signal)).resolves.toBeUndefined();
    expect(entry.updates.observe).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
