import { pathToFileURL } from "node:url";
import {
  LSP_OPERATIONS,
  formatHover,
  formatLocations,
  parseLspArgs,
  parseLspServerConfigs,
  renderUri,
  type LspLocationLike,
} from "../../../../src/backend/core/tools/builtin/lsp.tool";
import { describe, it, expect } from "vitest";

const WORKSPACE_URI = pathToFileURL("/tmp/ws").href;

function location(
  filePath: string,
  line: number,
  character: number
): LspLocationLike {
  return {
    uri: pathToFileURL(filePath).href,
    range: {
      start: { line, character },
      end: { line, character: character + 3 },
    },
  };
}

describe("lsp tool helpers", () => {
  it("exposes the four supported operations", () => {
    expect(LSP_OPERATIONS).toEqual([
      "goToDefinition",
      "findReferences",
      "goToImplementation",
      "hover",
    ]);
  });

  it("renders workspace-relative URIs and leaves other URIs intact", () => {
    expect(renderUri(pathToFileURL("/tmp/ws/src/a.ts").href, WORKSPACE_URI)).toBe(
      "src/a.ts"
    );
    expect(renderUri(pathToFileURL("/tmp/other/x.ts").href, WORKSPACE_URI)).toBe(
      "/tmp/other/x.ts"
    );
    expect(renderUri("https://example.test/x.ts", WORKSPACE_URI)).toBe(
      "https://example.test/x.ts"
    );
  });

  it("renders one-based path:line:character locations", () => {
    expect(
      formatLocations(
        [location("/tmp/ws/src/a.ts", 2, 4), location("/tmp/ws/src/b.ts", 0, 0)],
        WORKSPACE_URI,
        100,
        16_000
      )
    ).toBe("src/a.ts:3:5\nsrc/b.ts:1:1");
  });

  it("says No results for an empty location list", () => {
    expect(formatLocations([], WORKSPACE_URI, 100, 16_000)).toBe("No results.");
  });

  it("notes omitted locations past the cap", () => {
    const rendered = formatLocations(
      [
        location("/tmp/ws/a.ts", 0, 0),
        location("/tmp/ws/b.ts", 0, 0),
        location("/tmp/ws/c.ts", 0, 0),
      ],
      WORKSPACE_URI,
      2,
      16_000
    );
    expect(rendered).toContain("a.ts:1:1");
    expect(rendered).toContain("b.ts:1:1");
    expect(rendered).not.toContain("c.ts:1:1");
    expect(rendered).toContain("1 more location omitted");
  });

  it("renders hover text, including the empty case", () => {
    expect(formatHover({ contents: "hover body" }, 16_000)).toBe("hover body");
    expect(formatHover(null, 16_000)).toBe("No hover information.");
  });

  it("converts one-based arguments to zero-based positions", () => {
    expect(
      parseLspArgs({
        operation: "goToDefinition",
        file_path: "subject.ts",
        line: 3,
        character: 5,
      })
    ).toEqual({
      operation: "goToDefinition",
      filePath: "subject.ts",
      position: { line: 2, character: 4 },
    });

    expect(
      parseLspArgs({
        operation: "hover",
        filePath: "subject.ts",
        line: 1,
        character: 1,
      }).filePath
    ).toBe("subject.ts");
  });

  it("rejects invalid operations, paths, and coordinates", () => {
    expect(() =>
      parseLspArgs({
        operation: "navigate",
        file_path: "subject.ts",
        line: 1,
        character: 1,
      })
    ).toThrow(/lsp operation must be one of/);

    expect(() =>
      parseLspArgs({
        operation: "hover",
        file_path: "   ",
        line: 1,
        character: 1,
      })
    ).toThrow(/file_path must be a non-empty string/);

    expect(() =>
      parseLspArgs({
        operation: "hover",
        file_path: "subject.ts",
        line: 0,
        character: 1,
      })
    ).toThrow(/positive integer/);

    expect(() =>
      parseLspArgs({
        operation: "hover",
        file_path: "subject.ts",
        line: 1,
        character: -2,
      })
    ).toThrow(/positive integer/);
  });

  it("parses configured LSP servers from the environment", () => {
    expect(parseLspServerConfigs({})).toEqual([]);
    expect(parseLspServerConfigs({ HARNESS__LSP__SERVERS: "  " })).toEqual([]);

    const array = parseLspServerConfigs({
      HARNESS__LSP__SERVERS: JSON.stringify([
        {
          transport: "stdio",
          serverName: "ts",
          command: "node",
          extensionToLanguage: { ".ts": "typescript" },
        },
      ]),
    });
    expect(array).toHaveLength(1);
    expect(array[0].serverName).toBe("ts");

    const keyed = parseLspServerConfigs({
      HARNESS__LSP__SERVERS: JSON.stringify({
        ts: {
          transport: "stdio",
          command: "node",
          extensionToLanguage: { ".ts": "typescript" },
        },
      }),
    });
    expect(keyed[0].serverName).toBe("ts");

    expect(() =>
      parseLspServerConfigs({ HARNESS__LSP__SERVERS: "not-json" })
    ).toThrow(/must be valid JSON/);
  });
});
