import "@angular/compiler";
import "reflect-metadata";
import { vi, type Mock } from "vitest";
import { HttpClient } from "@angular/common/http";
import {
  Injector,
  runInInjectionContext,
} from "@angular/core";
import { HarnessApiClient } from "../../../src/frontend/src/app/services/harness-api.client";
import {
  PluginUiModuleLoader,
  type PluginUiModule,
} from "../../../src/frontend/src/app/plugins/plugin-module-loader";
import { ContributionRegistry } from "../../../src/frontend/src/app/plugins/contribution-registry";

/** Minimal fetch `Response` helper usable from Node tests. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function notModifiedResponse(): Response {
  return new Response(null, { status: 304 });
}

/** Builds a real `HarnessApiClient` with an inert Angular `HttpClient`. */
export function createApi(): HarnessApiClient {
  const http = {
    get: () => {
      throw new Error("Angular HttpClient must not be used; mock global fetch");
    },
    post: () => {
      throw new Error("Angular HttpClient must not be used; mock global fetch");
    },
    put: () => {
      throw new Error("Angular HttpClient must not be used; mock global fetch");
    },
  };
  const injector = Injector.create({
    providers: [{ provide: HttpClient, useValue: http }],
  });
  return runInInjectionContext(injector, () => new HarnessApiClient());
}

/** Builds a real `PluginUiModuleLoader` around the supplied api client. */
export function createLoader(api = createApi()): PluginUiModuleLoader {
  const injector = Injector.create({
    providers: [{ provide: HarnessApiClient, useValue: api }],
  });
  return runInInjectionContext(injector, () => new PluginUiModuleLoader());
}

/** Builds a real `ContributionRegistry` around the supplied api/loader. */
export function createRegistry(
  api: HarnessApiClient,
  loader: PluginUiModuleLoader,
): ContributionRegistry {
  const injector = Injector.create({
    providers: [
      { provide: HarnessApiClient, useValue: api },
      { provide: PluginUiModuleLoader, useValue: loader },
    ],
  });
  return runInInjectionContext(injector, () => new ContributionRegistry());
}

/** A fake `document` that records visibility listener add/remove calls. */
export function createFakeDocument(visibilityState: "visible" | "hidden" = "visible") {
  const listeners = new Set<EventListenerOrEventListenerObject>();
  const added: string[] = [];
  const removed: string[] = [];
  const documentRef = {
    visibilityState,
    querySelector: () => null,
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
      added.push(type);
      listeners.add(listener);
    },
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
      removed.push(type);
      listeners.delete(listener);
    },
  };
  return { documentRef, listeners, added, removed };
}

export interface SseFetchHarness {
  readonly fetch: Mock;
  readonly requests: string[];
  readonly sseSignals: AbortSignal[];
  /** Enqueues one raw SSE block on the current catalog stream. */
  pushSse(raw: string): void;
  /** Closes the current catalog stream cleanly so reconnect logic runs. */
  closeSse(): void;
  /** Number of `/sse/catalog/stream` requests observed. */
  sseRequestCount(): number;
  /** Number of `/plugins/ui-contributions` requests observed. */
  catalogRequestCount(): number;
}

/**
 * A fake fetch router for the client contribution plane.
 *
 * - `catalogs` is a queue of responses for `/plugins/ui-contributions`. A
 *   `null` entry answers `304 Not Modified`; when the queue is exhausted the
 *   `defaultCatalog` entry is reused (or `304` when it is `null`).
 * - `/sse/catalog/stream` opens a controllable `ReadableStream` that aborts
 *   when the caller's `AbortSignal` fires, and is reused for reconnect tests.
 */
export function createSseFetch(options: {
  catalogs?: Array<Record<string, unknown> | null>;
  defaultCatalog?: Record<string, unknown> | null;
  sseStatus?: number;
} = {}): SseFetchHarness {
  const queue = [...(options.catalogs ?? [])];
  const defaultCatalog = options.defaultCatalog ?? null;
  const sseStatus = options.sseStatus ?? 200;
  const requests: string[] = [];
  const sseSignals: AbortSignal[] = [];
  const encoder = new TextEncoder();
  let sseController: ReadableStreamDefaultController<Uint8Array> | undefined;

  const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
    const url = String(input);
    requests.push(url);

    if (url.includes("/sse/catalog/stream")) {
      if (sseStatus !== 200) {
        return Promise.resolve(
          new Response(JSON.stringify({ message: "unavailable" }), {
            status: sseStatus,
            headers: { "content-type": "application/json" },
          }),
        );
      }
      const signal = init?.signal as AbortSignal | undefined;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          sseController = controller;
          if (signal) {
            sseSignals.push(signal);
            if (signal.aborted) {
              controller.error(new DOMException("aborted", "AbortError"));
              return;
            }
            signal.addEventListener("abort", () => {
              try {
                controller.error(new DOMException("aborted", "AbortError"));
              } catch {
                // Stream already closed.
              }
            });
          }
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        }),
      );
    }

    // GET /plugins/ui-contributions
    const next = queue.length ? queue.shift() : defaultCatalog;
    return Promise.resolve(
      next === null ? notModifiedResponse() : jsonResponse(next),
    );
  });

  return {
    fetch: fetchMock,
    requests,
    sseSignals,
    pushSse(raw: string) {
      if (!sseController) throw new Error("catalog SSE stream is not open");
      sseController.enqueue(encoder.encode(raw));
    },
    closeSse() {
      if (!sseController) return;
      try {
        sseController.close();
      } catch {
        // The stream may already be errored (aborted) or closed.
      }
      sseController = undefined;
    },
    sseRequestCount: () =>
      requests.filter((url) => url.includes("/sse/catalog/stream")).length,
    catalogRequestCount: () =>
      requests.filter((url) => url.includes("/plugins/ui-contributions"))
        .length,
  };
}

/** Describes an exported constructor for loader resolution tests. */
export class StaticWidget {}
export class NestedWidget {}

/** A static module namespace with a named export, a default object, and contributions. */
export const STATIC_MODULE: PluginUiModule = {
  StaticWidget,
  default: { NestedWidget },
  contributions: [{ id: "listed", component: StaticWidget }],
};
