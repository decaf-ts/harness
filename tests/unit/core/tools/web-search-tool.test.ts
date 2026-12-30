import {
  DEFAULT_WEB_SEARCH_MAX_RESULTS,
  EXTERNAL_WEB_CONTENT_NOTICE,
  WebSearchTool,
  formatWebSearchOutput,
  mergeWebSearchResults,
  parseWebSearchArgs,
} from "../../../../src/backend/core/tools/builtin/web-search.tool";
import type {
  WebFetchResultLike,
  WebSearchRequestLike,
  WebSearchResultLike,
  WebSearchSourceLike,
  WebServiceLike,
} from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { HarnessError } from "../../../../src/shared/errors";
import { describe, it, expect } from "vitest";

const context: ToolExecutionContext = {
  sessionId: "web-search-unit",
  workspaceRoot: process.cwd(),
  workingDirectory: process.cwd(),
};

class FakeSearchService implements WebServiceLike {
  readonly calls: Array<{ query: string; maxResults?: number }> = [];

  constructor(
    private readonly handler: (
      query: string
    ) => WebSearchResultLike = (query) => ({
      content: `summary for ${query}`,
      sources: [{ url: `https://${query}.example/one`, title: query }],
      truncated: false,
    })
  ) {}

  registerFetchProvider(): () => void {
    return () => undefined;
  }

  registerSearchProvider(): () => void {
    return () => undefined;
  }

  async fetch(): Promise<WebFetchResultLike> {
    throw new Error("fetch must not be used by WebSearchTool");
  }

  async search(request: WebSearchRequestLike): Promise<WebSearchResultLike> {
    this.calls.push({ query: request.query, maxResults: request.maxResults });
    return this.handler(request.query);
  }

  dispose(): void {
    // no-op
  }
}

describe("parseWebSearchArgs", () => {
  it("accepts a single query string", () => {
    expect(parseWebSearchArgs({ query: "current events" })).toEqual({
      queries: ["current events"],
      maxResults: DEFAULT_WEB_SEARCH_MAX_RESULTS,
    });
  });

  it("trims and de-duplicates the queries array and clamps max_results", () => {
    expect(
      parseWebSearchArgs(
        { queries: [" alpha ", "beta", "alpha"], max_results: 99 },
        10,
        5
      )
    ).toEqual({ queries: ["alpha", "beta"], maxResults: 5 });
  });

  it("rejects missing, empty, non-string, and over-long query lists", () => {
    expect(() => parseWebSearchArgs({})).toThrow(HarnessError);
    expect(() => parseWebSearchArgs({ queries: [] })).toThrow(
      /at least one query/
    );
    expect(() => parseWebSearchArgs({ queries: ["ok", "  "] })).toThrow(
      /non-empty string/
    );
    expect(() => parseWebSearchArgs({ queries: ["a", "b", "c"] }, 2)).toThrow(
      /at most 2 queries/
    );
  });

  it("rejects a non-positive or non-integer max_results", () => {
    expect(() => parseWebSearchArgs({ query: "q", max_results: 0 })).toThrow(
      /positive integer/
    );
    expect(() =>
      parseWebSearchArgs({ query: "q", max_results: 1.5 })
    ).toThrow(/positive integer/);
  });
});

describe("mergeWebSearchResults", () => {
  function source(url: string): WebSearchSourceLike {
    return { url, title: url };
  }

  it("interleaves by rank, de-duplicates URLs, caps results, and flags truncation", () => {
    const merged = mergeWebSearchResults(
      ["alpha", "beta"],
      [
        {
          content: "alpha body",
          sources: [source("https://a/1"), source("https://a/2")],
          truncated: false,
        },
        {
          content: "beta body",
          sources: [
            source("https://b/1"),
            source("https://a/1"),
            source("https://b/2"),
          ],
          truncated: false,
        },
      ],
      3
    );

    expect(merged.sources.map((entry) => entry.url)).toEqual([
      "https://a/1",
      "https://b/1",
      "https://a/2",
    ]);
    expect(merged.truncated).toBe(true);
    expect(merged.content).toContain("### alpha");
    expect(merged.content).toContain("alpha body");
    expect(merged.content).toContain("### beta");
  });

  it("stays untruncated when every source fits", () => {
    const merged = mergeWebSearchResults(
      ["alpha"],
      [{ sources: [source("https://a/1")], truncated: false }],
      5
    );
    expect(merged.sources).toHaveLength(1);
    expect(merged.truncated).toBe(false);
  });

  it("propagates a provider-declared truncated flag", () => {
    const merged = mergeWebSearchResults(
      ["alpha"],
      [{ sources: [source("https://a/1")], truncated: true }],
      5
    );
    expect(merged.truncated).toBe(true);
  });
});

describe("formatWebSearchOutput", () => {
  it("includes the untrusted-content notice, markdown links, metadata and truncation note", () => {
    const rendered = formatWebSearchOutput({
      content: "the answer",
      sources: [
        {
          url: "https://a.example/x",
          title: "Alpha",
          snippet: "alpha snippet",
          publishedAt: "2024-01-01",
        },
      ],
      truncated: true,
    });

    expect(rendered).toContain(EXTERNAL_WEB_CONTENT_NOTICE);
    expect(rendered).toContain("the answer");
    expect(rendered).toContain("[Alpha](https://a.example/x)");
    expect(rendered).toContain("alpha snippet");
    expect(rendered).toContain("(2024-01-01)");
    expect(rendered).toContain("Showing the first 1 sources");
  });

  it("reports no results when there is neither content nor a source", () => {
    const rendered = formatWebSearchOutput({ sources: [], truncated: false });
    expect(rendered).toContain("No results found.");
  });
});

describe("WebSearchTool execution", () => {
  it("runs a single query through the service and renders content plus meta", async () => {
    const service = new FakeSearchService(() => ({
      content: "the current answer",
      sources: [
        {
          url: "https://news.example/story",
          title: "Story",
          snippet: "the snippet",
          publishedAt: "2024-03-04",
        },
      ],
      truncated: false,
    }));
    const tool = new WebSearchTool({ service });

    const output = await tool.execute({ query: "news" }, context);

    expect(service.calls).toEqual([
      { query: "news", maxResults: DEFAULT_WEB_SEARCH_MAX_RESULTS },
    ]);
    expect(output.content).toContain(EXTERNAL_WEB_CONTENT_NOTICE);
    expect(output.content).toContain("[Story](https://news.example/story)");
    expect(output.meta).toMatchObject({
      queries: ["news"],
      answer: "the current answer",
      truncated: false,
      sources: [
        {
          url: "https://news.example/story",
          title: "Story",
          snippet: "the snippet",
          publishedAt: "2024-03-04",
        },
      ],
    });
  });

  it("merges and caps two queries in one call", async () => {
    const service = new FakeSearchService((query) => ({
      content: `summary ${query}`,
      sources: [
        { url: `https://${query}.example/one`, title: query },
        { url: `https://${query}.example/two`, title: `${query}-2` },
      ],
      truncated: false,
    }));
    const tool = new WebSearchTool({ service });

    const output = await tool.execute(
      { queries: ["alpha", "beta"], max_results: 1 },
      context
    );

    expect(service.calls).toEqual([
      { query: "alpha", maxResults: 1 },
      { query: "beta", maxResults: 1 },
    ]);
    expect(output.meta?.queries).toEqual(["alpha", "beta"]);
    expect(output.meta?.sources).toHaveLength(1);
    expect(output.meta?.truncated).toBe(true);
    expect(output.content).toContain("### alpha");
    expect(output.content).toContain("### beta");
  });

  it("bounds long summaries and keeps them out of the structured meta sources", async () => {
    const service = new FakeSearchService(() => ({
      sources: [
        {
          url: "https://long.example/story",
          title: "Long",
          summary: "x".repeat(50),
        },
      ],
      truncated: false,
    }));
    const tool = new WebSearchTool({ service, summaryMaxChars: 10 });

    const output = await tool.execute({ query: "long" }, context);

    expect(output.content).toContain("…");
    const metaSource = (output.meta?.sources as Array<Record<string, any>>)[0];
    expect(metaSource).not.toHaveProperty("summary");
    expect(metaSource.url).toBe("https://long.example/story");
  });

  it("fails with a HarnessError when the service factory yields no service", async () => {
    const tool = new WebSearchTool({ service: async () => undefined });

    await expect(tool.execute({ query: "q" }, context)).rejects.toBeInstanceOf(
      HarnessError
    );
    await expect(
      tool.execute({ query: "q" }, context)
    ).rejects.toThrow(/web search service is unavailable/);
  });
});
