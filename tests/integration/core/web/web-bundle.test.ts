import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { registerWebBundle } from "../../../../src/backend/core/tools/builtin/web-search.tool";
import type {
  WebFetchRequestLike,
  WebFetchResultLike,
  WebModuleLike,
  WebSearchRequestLike,
  WebSearchResultLike,
} from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import * as realWeb from "@decaf-ts/integrations";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

class FakeFetchProvider {
  readonly id = "fake-fetch";
  readonly calls: string[] = [];

  constructor(_options?: unknown) {}

  available(): boolean {
    return true;
  }

  async fetch(request: WebFetchRequestLike): Promise<WebFetchResultLike> {
    this.calls.push(request.url);
    return {
      url: request.url,
      statusCode: 200,
      statusText: "OK",
      contentType: "text/plain",
      body: { kind: "text", content: `fake body ${request.url}` },
      truncated: false,
    };
  }
}

class FakeSearchProvider {
  readonly id = "fake-search";
  readonly calls: string[] = [];

  constructor(_options?: unknown) {}

  available(): boolean {
    return true;
  }

  async search(request: WebSearchRequestLike): Promise<WebSearchResultLike> {
    this.calls.push(request.query);
    return {
      content: `fake answer ${request.query}`,
      sources: [
        {
          url: `https://fake.example/${request.query}`,
          title: request.query,
          snippet: "fake snippet",
        },
      ],
      truncated: false,
    };
  }
}

class FakeWebService {
  static latest: FakeWebService | undefined;
  static instances: FakeWebService[] = [];

  fetchProvider?: FakeFetchProvider;
  searchProvider?: FakeSearchProvider;
  disposed = false;

  constructor(readonly config?: unknown) {
    FakeWebService.latest = this;
    FakeWebService.instances.push(this);
  }

  registerFetchProvider(provider: FakeFetchProvider): () => void {
    this.fetchProvider = provider;
    return () => {
      if (this.fetchProvider === provider) this.fetchProvider = undefined;
    };
  }

  registerSearchProvider(provider: FakeSearchProvider): () => void {
    this.searchProvider = provider;
    return () => {
      if (this.searchProvider === provider) this.searchProvider = undefined;
    };
  }

  async fetch(
    request: WebFetchRequestLike,
    signal?: AbortSignal
  ): Promise<WebFetchResultLike> {
    if (!this.fetchProvider) throw new Error("no fetch provider registered");
    return this.fetchProvider.fetch(request, signal);
  }

  async search(
    request: WebSearchRequestLike,
    signal?: AbortSignal
  ): Promise<WebSearchResultLike> {
    if (!this.searchProvider) throw new Error("no search provider registered");
    return this.searchProvider.search(request, signal);
  }

  dispose(): void {
    this.disposed = true;
  }
}

const fakeModule: WebModuleLike = {
  WebService: FakeWebService as unknown as WebModuleLike["WebService"],
  HttpFetchProvider: FakeFetchProvider as unknown as WebModuleLike["HttpFetchProvider"],
  DeepSeekSearchProvider:
    FakeSearchProvider as unknown as WebModuleLike["DeepSeekSearchProvider"],
};

describe("integration: registerWebBundle", () => {
  let workspaceRoot: string;
  let sessions: SessionLogService;
  let registry: ToolRegistry;

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), "harness-web-bundle-"));
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-web-bundle-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
  });

  afterEach(async () => {
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  it("registers web_fetch immediately, web_search after ready, runs both, and disposes cleanly", async () => {
    FakeWebService.instances = [];
    const bundle = registerWebBundle(registry, {
      loader: async () => fakeModule,
      allowlist: ["127.0.0.1"],
      search: { baseURL: "http://127.0.0.1:1/v1", apiKey: "test-key" },
    });

    expect(registry.has("web_fetch")).toBe(true);
    expect(registry.has("web_search")).toBe(false);

    await bundle.ready;

    expect(registry.has("web_search")).toBe(true);
    const service = FakeWebService.latest!;
    expect(service.fetchProvider?.id).toBe("fake-fetch");
    expect(service.searchProvider?.id).toBe("fake-search");

    const session = await sessions.createSession({ title: "web-bundle" });
    const results = await registry.execute(session.sessionId, [
      {
        id: "bundle-fetch",
        name: "web_fetch",
        args: { url: "http://127.0.0.1/doc" },
      },
      {
        id: "bundle-search",
        name: "web_search",
        args: { query: "bundled" },
      },
    ]);

    expect(results.map((result) => result.isError)).toEqual([false, false]);
    expect(results[0].content).toContain("fake body http://127.0.0.1/doc");
    expect(results[0].meta?.url).toBe("http://127.0.0.1/doc");
    expect(service.fetchProvider?.calls).toEqual(["http://127.0.0.1/doc"]);

    expect(results[1].content).toContain("fake answer bundled");
    expect(results[1].meta?.queries).toEqual(["bundled"]);
    expect(results[1].meta?.sources).toHaveLength(1);
    expect(service.searchProvider?.calls).toEqual(["bundled"]);

    await bundle.dispose();

    expect(registry.has("web_fetch")).toBe(false);
    expect(registry.has("web_search")).toBe(false);
    expect(service.disposed).toBe(true);
    expect(service.fetchProvider).toBeUndefined();
    expect(service.searchProvider).toBeUndefined();
  });

  it("wires the real integrations web module end to end (fetch + search)", async () => {
    let searchRequests = 0;
    const server: Server = createServer((request, response) => {
      request.resume();
      response.on("error", () => undefined);
      const url = request.url ?? "/";
      if (url === "/doc") {
        response.writeHead(200, { "content-type": "text/plain" });
        response.end("real-body");
        return;
      }
      if (url === "/v1/messages") {
        searchRequests += 1;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            content: [
              {
                type: "web_search_tool_result",
                content: [
                  {
                    type: "web_search_result",
                    url: "https://real.example/a",
                    title: "Real A",
                    page_age: "2025-01-02",
                    snippet: "alpha snippet",
                  },
                  {
                    type: "web_search_result",
                    url: "https://real.example/b",
                    title: "Real B",
                  },
                ],
              },
              {
                type: "text",
                text: "Real answer.",
                citations: [
                  {
                    url: "https://real.example/b",
                    cited_text: "beta citation",
                  },
                ],
              },
            ],
          })
        );
        return;
      }
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("not found");
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve())
    );
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const bundle = registerWebBundle(registry, {
      loader: async () => realWeb as unknown as WebModuleLike,
      allowlist: ["127.0.0.1"],
      search: { baseURL: `${baseUrl}/v1`, apiKey: "test-key" },
    });

    try {
      await bundle.ready;
      expect(registry.has("web_fetch")).toBe(true);
      expect(registry.has("web_search")).toBe(true);

      const session = await sessions.createSession({ title: "web-bundle-real" });
      const results = await registry.execute(session.sessionId, [
        {
          id: "real-fetch",
          name: "web_fetch",
          args: { url: `${baseUrl}/doc` },
        },
        {
          id: "real-search",
          name: "web_search",
          args: { query: "real query" },
        },
      ]);

      expect(results).toHaveLength(2);
      const [fetchResult, searchResult] = results;
      expect(fetchResult.isError).toBe(false);
      expect(fetchResult.content).toContain("real-body");
      expect(fetchResult.meta?.url).toBe(`${baseUrl}/doc`);
      expect(fetchResult.meta?.status).toBe(200);

      expect(searchResult.isError).toBe(false);
      expect(searchRequests).toBe(1);
      const sources = searchResult.meta?.sources as Array<Record<string, any>>;
      expect(sources).toHaveLength(2);
      expect(sources[0]).toMatchObject({
        url: "https://real.example/a",
        title: "Real A",
        snippet: "alpha snippet",
        publishedAt: "2025-01-02",
      });
      expect(sources[1].snippet).toBe("beta citation");
      expect(searchResult.meta?.answer).toBe("Real answer.");
    } finally {
      await bundle.dispose();
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
    }
  });
});
