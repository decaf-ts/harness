import { WebFetchTool } from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import type {
  WebFetchRequestLike,
  WebFetchResultLike,
  WebFetchServiceLike,
} from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { HarnessError } from "../../../../src/shared/errors";
import { describe, it, expect } from "vitest";

const context: ToolExecutionContext = {
  sessionId: "web-fetch-unit",
  workspaceRoot: process.cwd(),
  workingDirectory: process.cwd(),
};

function result(
  overrides: Partial<WebFetchResultLike> = {}
): WebFetchResultLike {
  return {
    url: "https://example.com/page",
    statusCode: 200,
    statusText: "OK",
    contentType: "text/plain",
    body: { kind: "text", content: "body text" },
    truncated: false,
    ...overrides,
  };
}

describe("WebFetchTool with an injected unified web service", () => {
  it("delegates to service.fetch and renders url/status/content-type/body plus meta", async () => {
    const seen: string[] = [];
    const service: WebFetchServiceLike = {
      async fetch(request: WebFetchRequestLike) {
        seen.push(request.url);
        return result({ url: request.url, contentType: "text/html", body: { kind: "html", content: "<p>hi</p>" } });
      },
    };
    const tool = new WebFetchTool({ service });

    const output = await tool.execute({ url: "https://example.com/page" }, context);

    expect(seen).toEqual(["https://example.com/page"]);
    expect(output.content).toContain("url: https://example.com/page");
    expect(output.content).toContain("status: 200 OK");
    expect(output.content).toContain("content-type: text/html");
    expect(output.content).toContain("body:\n<p>hi</p>");
    expect(output.meta).toEqual({
      url: "https://example.com/page",
      status: 200,
      contentType: "text/html",
      truncated: false,
    });
  });

  it("notes truncation and reports truncated in meta", async () => {
    const service: WebFetchServiceLike = {
      async fetch() {
        return result({ truncated: true, body: { kind: "text", content: "cut" } });
      },
    };
    const tool = new WebFetchTool({ service });

    const output = await tool.execute({ url: "https://example.com/page" }, context);

    expect(output.content).toContain("body truncated at the configured byte limit");
    expect(output.meta?.truncated).toBe(true);
  });

  it("accepts a service factory", async () => {
    let resolved = 0;
    const tool = new WebFetchTool({
      service: async () => {
        resolved += 1;
        return {
          async fetch() {
            return result({ body: { kind: "text", content: "from factory" } });
          },
        };
      },
    });

    const output = await tool.execute({ url: "https://example.com/page" }, context);

    expect(resolved).toBe(1);
    expect(output.content).toContain("from factory");
  });

  it("translates a web error thrown by the service into a HarnessError", async () => {
    const service: WebFetchServiceLike = {
      async fetch() {
        const error = new Error("host is blocked");
        (error as Error & { webCode: string }).webCode = "WEB_BLOCKED_URL";
        throw error;
      },
    };
    const tool = new WebFetchTool({ service });

    const error = await tool
      .execute({ url: "https://example.com/page" }, context)
      .then(
        () => {
          throw new Error("expected rejection");
        },
        (caught: unknown) => caught
      );

    expect(error).toBeInstanceOf(HarnessError);
    expect((error as { code?: number }).code).toBe(502);
    expect((error as Error).message).toContain("host is blocked");
    expect((error as Error).message).toContain("[WEB_BLOCKED_URL]");
  });

  it("requires a url even when a service is injected", async () => {
    const service: WebFetchServiceLike = {
      async fetch() {
        return result();
      },
    };
    const tool = new WebFetchTool({ service });

    await expect(tool.execute({}, context)).rejects.toThrow(
      /requires a url string/
    );
  });
});

describe("WebFetchTool legacy fallback (no service)", () => {
  it("falls back to the allowlisted legacy path when the service factory rejects", async () => {
    const tool = new WebFetchTool({
      allowlist: [],
      service: async () => {
        throw new Error("loader unavailable");
      },
    });

    await expect(
      tool.execute({ url: "https://example.com/page" }, context)
    ).rejects.toThrow(/not in the configured allowlist/);
  });
});
