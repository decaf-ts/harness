/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { HttpClient } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { of } from "rxjs";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import type { SessionAutoResumeView } from "@decaf-ts/for-angular/harness-ui";

const BASE = "http://harness.test";

function view(
  overrides: Partial<SessionAutoResumeView> = {},
): SessionAutoResumeView {
  return {
    previousRun: "settled",
    policy: "ask",
    unsettledPolicy: "ask",
    selectionLimit: 10,
    items: [],
    earlierRuns: [],
    ...overrides,
  };
}

interface FakeHttp {
  get: jest.Mock;
  post: jest.Mock;
  put: jest.Mock;
}

function createApi(): { api: HarnessApiClient; http: FakeHttp } {
  const http: FakeHttp = { get: jest.fn(), post: jest.fn(), put: jest.fn() };
  const injector = Injector.create({
    providers: [{ provide: HttpClient, useValue: http }],
  });
  const api = runInInjectionContext(injector, () => new HarnessApiClient());
  return { api, http };
}

async function until(
  predicate: () => boolean,
  timeoutMs = 2000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("condition was not met before the timeout");
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

describe("HarnessApiClient session-auto-resume", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
    jest.restoreAllMocks();
  });

  it("reads the view with GET /session-auto-resume", async () => {
    const { api, http } = createApi();
    const body = view({ items: [] });
    http.get.mockReturnValue(of(body));

    await expect(api.autoResumeView()).resolves.toBe(body);

    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith(`${BASE}/session-auto-resume`);
    expect(http.post).not.toHaveBeenCalled();
  });

  it("posts a decision to /session-auto-resume/decide with the decision body", async () => {
    const { api, http } = createApi();
    const body = view({ items: [] });
    http.post.mockReturnValue(of(body));

    await expect(
      api.autoResumeDecide({ resume: ["s-1"], acknowledge: ["run-1"] }),
    ).resolves.toBe(body);

    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/session-auto-resume/decide`,
      { resume: ["s-1"], acknowledge: ["run-1"] },
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it("parses a data: frame into a view and stops on controller.abort()", async () => {
    const { api } = createApi();
    const frameView = view({
      items: [
        { sessionId: "s-1", status: "awaiting-decision", title: "Crashy" },
      ],
    });
    const encoder = new TextEncoder();
    const sseBody = `event: message\ndata: ${JSON.stringify(frameView)}\n\n`;

    const fetchMock = jest.fn(
      async (_url: string, init?: RequestInit) => {
        const signal = init?.signal ?? new AbortController().signal;
        let emitted = false;
        const reader = {
          async read() {
            if (!emitted) {
              emitted = true;
              return { done: false, value: encoder.encode(sseBody) };
            }
            await new Promise<void>((resolve) => {
              if (signal.aborted) return resolve();
              signal.addEventListener("abort", () => resolve(), { once: true });
            });
            return { done: true, value: undefined };
          },
          releaseLock() {
            // no-op
          },
        };
        return {
          ok: true,
          status: 200,
          body: { getReader: () => reader },
        };
      },
    );
    const originalFetch = (globalThis as Record<string, unknown>)["fetch"];
    (globalThis as Record<string, unknown>)["fetch"] = fetchMock;

    const views: SessionAutoResumeView[] = [];
    const errors: unknown[] = [];
    let closed = false;
    try {
      const stream = api.startRecoveryStream({
        onView: (next) => views.push(next),
        onError: (error) => errors.push(error),
        onClose: () => {
          closed = true;
        },
      });

      await stream.ready;
      await until(() => views.length === 1);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(`${BASE}/session-auto-resume/stream`);
      expect(init?.headers).toMatchObject({ Accept: "text/event-stream" });
      expect(views[0]).toEqual(frameView);
      expect(errors).toEqual([]);

      stream.controller.abort();
      await until(() => closed);
      expect(stream.controller.signal.aborted).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      (globalThis as Record<string, unknown>)["fetch"] = originalFetch;
    }
  });
});
