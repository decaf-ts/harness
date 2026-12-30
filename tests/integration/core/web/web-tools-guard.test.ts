import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  type ToolPipelineContext,
  type ToolPostExecutionContext,
} from "../../../../src/backend/core/tools/pipeline";
import { WebFetchTool } from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import type {
  WebFetchRequestLike,
  WebFetchResultLike,
  WebFetchServiceLike,
  WebSearchRequestLike,
  WebSearchResultLike,
  WebServiceLike,
} from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import { WebSearchTool } from "../../../../src/backend/core/tools/builtin/web-search.tool";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("integration: web_fetch and web_search through the registry guard pipeline", () => {
  let workspaceRoot: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  const cleanups: Array<() => void> = [];

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), "harness-web-guard-"));
    bus = new EventBus();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-web-guard-${randomUUID()}`,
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
    while (cleanups.length > 0) cleanups.pop()!();
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  function registerFetchService(): { service: WebFetchServiceLike; calls: string[] } {
    const calls: string[] = [];
    const service: WebFetchServiceLike = {
      async fetch(request: WebFetchRequestLike): Promise<WebFetchResultLike> {
        calls.push(request.url);
        return {
          url: request.url,
          statusCode: 200,
          statusText: "OK",
          contentType: "text/html",
          body: { kind: "html", content: `<p>${request.url}</p>` },
          truncated: false,
        };
      },
    };
    return { service, calls };
  }

  function registerSearchService(): {
    service: WebServiceLike;
    calls: Array<{ query: string; maxResults?: number }>;
  } {
    const calls: Array<{ query: string; maxResults?: number }> = [];
    const service: WebServiceLike = {
      registerFetchProvider: () => () => undefined,
      registerSearchProvider: () => () => undefined,
      async fetch(): Promise<WebFetchResultLike> {
        throw new Error("fetch must not be used by web_search");
      },
      async search(request: WebSearchRequestLike): Promise<WebSearchResultLike> {
        calls.push({ query: request.query, maxResults: request.maxResults });
        return {
          content: `summary for ${request.query}`,
          sources: [
            {
              url: `https://${request.query}.example/one`,
              title: `${request.query} one`,
            },
            {
              url: `https://${request.query}.example/two`,
              title: `${request.query} two`,
            },
          ],
          truncated: false,
        };
      },
      dispose: () => undefined,
    };
    return { service, calls };
  }

  it("observes both web tools in the pre- and post-execute guards and returns non-error results", async () => {
    const preObserved: string[] = [];
    const postObserved: string[] = [];
    cleanups.push(
      bus.register<ToolPipelineContext>(
        TOOL_PRE_EXECUTE_EVENT,
        "bail",
        (payload) => {
          preObserved.push(payload.call.name);
        }
      )
    );
    cleanups.push(
      bus.register<ToolPostExecutionContext>(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        (payload) => {
          postObserved.push(payload.call.name);
          return payload;
        }
      )
    );

    const fetchService = registerFetchService();
    const searchService = registerSearchService();
    cleanups.push(
      registry.register(new WebFetchTool({ service: fetchService.service }))
    );
    cleanups.push(
      registry.register(new WebSearchTool({ service: searchService.service }))
    );

    const session = await sessions.createSession({ title: "web-guard" });
    const results = await registry.execute(session.sessionId, [
      {
        id: "call-fetch",
        name: "web_fetch",
        args: { url: "http://127.0.0.1/resource" },
      },
      {
        id: "call-search",
        name: "web_search",
        args: { queries: ["alpha", "beta"], max_results: 1 },
      },
    ]);

    expect(results).toHaveLength(2);
    const [fetchResult, searchResult] = results;
    expect(fetchResult.isError).toBe(false);
    expect(searchResult.isError).toBe(false);

    expect(fetchService.calls).toEqual(["http://127.0.0.1/resource"]);
    expect(fetchResult.content).toContain("url: http://127.0.0.1/resource");
    expect(fetchResult.content).toContain("status: 200 OK");
    expect(fetchResult.content).toContain("content-type: text/html");
    expect(fetchResult.meta).toMatchObject({
      url: "http://127.0.0.1/resource",
      status: 200,
      contentType: "text/html",
      truncated: false,
    });

    expect(searchService.calls).toEqual([
      { query: "alpha", maxResults: 1 },
      { query: "beta", maxResults: 1 },
    ]);
    expect(searchResult.meta?.queries).toEqual(["alpha", "beta"]);
    expect(searchResult.meta?.sources).toHaveLength(1);
    expect(searchResult.meta?.truncated).toBe(true);
    expect(searchResult.content).toContain("### alpha");
    expect(searchResult.content).toContain("### beta");

    expect(preObserved).toEqual(["web_fetch", "web_search"]);
    expect(postObserved).toEqual(["web_fetch", "web_search"]);

    const history = await sessions.history(session.sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "tool/result",
      "tool/result",
    ]);
  });

  it("returns an error ToolResult for invalid web_search arguments instead of throwing", async () => {
    const searchService = registerSearchService();
    cleanups.push(
      registry.register(new WebSearchTool({ service: searchService.service }))
    );

    const session = await sessions.createSession({ title: "web-guard-invalid" });
    const [invalid] = await registry.execute(session.sessionId, [
      { id: "bad-search", name: "web_search", args: { queries: [] } },
    ]);

    expect(invalid.isError).toBe(true);
    expect(invalid.content).toContain("at least one query");
    expect(invalid.error?.name).toBe("InvalidToolArguments");
    expect(invalid.error?.message).toContain("at least one query");
    expect(searchService.calls).toHaveLength(0);
  });
});
