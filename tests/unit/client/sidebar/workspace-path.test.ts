/**
 * Verification tests for SAA-2690 Phase 6.5 (UI-05) — workspace/file pure path
 * helpers. Scope: `workspace-path.ts` normalisation, BOLA/active-workspace
 * gating, stale-response rejection, the always-scoped files route, file drag
 * payload round-trips, reorder semantics and directory-name helpers.
 *
 * These import the client module directly. Jest excludes `src/client/app/**`
 * from coverage but still executes tests that import pure logic from there; no
 * Angular runtime or DOM is loaded.
 */
import {
  WORKSPACE_FILE_DRAG_MIME,
  WorkspacePathError,
  assertWorkspaceFileAccess,
  directoryBaseName,
  fileDragPayload,
  normalizeWorkspaceRelativePath,
  parentDirectory,
  parseFileDragPayload,
  reorderIds,
  requireWorkspaceId,
  shouldAcceptWorkspaceResponse,
  workspaceFileMention,
  workspaceFilesPath,
} from "../../../../src/client/app/pages/chat/sidebar/workspace-path";

describe("normalizeWorkspaceRelativePath", () => {
  it("collapses '.' and '..' segments into a canonical relative path", () => {
    expect(normalizeWorkspaceRelativePath("a/./b/../c")).toBe("a/c");
    expect(normalizeWorkspaceRelativePath("./src//app.ts")).toBe("src/app.ts");
    expect(normalizeWorkspaceRelativePath("a/b/../../c")).toBe("c");
    expect(normalizeWorkspaceRelativePath("  src/app.ts  ")).toBe("src/app.ts");
  });

  it("uses '.' for empty input and for a path that resolves to no segments", () => {
    expect(normalizeWorkspaceRelativePath("")).toBe(".");
    expect(normalizeWorkspaceRelativePath("   ")).toBe(".");
    expect(normalizeWorkspaceRelativePath(".")).toBe(".");
    expect(normalizeWorkspaceRelativePath("a/..")).toBe(".");
  });

  it("normalises Windows separators but rejects Windows absolute paths", () => {
    expect(normalizeWorkspaceRelativePath("src\\lib\\app.ts")).toBe("src/lib/app.ts");
    expect(() => normalizeWorkspaceRelativePath("C:\\abs\\file.ts")).toThrow(
      WorkspacePathError,
    );
    expect(() => normalizeWorkspaceRelativePath("c:/abs/file.ts")).toThrow(
      /WORKSPACE_PATH_ABSOLUTE|cannot be relative|must be relative/i,
    );
  });

  it("rejects POSIX absolute paths", () => {
    expect(() => normalizeWorkspaceRelativePath("/abs")).toThrow(WorkspacePathError);
    expect(() => normalizeWorkspaceRelativePath("/etc/passwd")).toThrow(
      WorkspacePathError,
    );
  });

  it("rejects any path that escapes the workspace root", () => {
    expect(() => normalizeWorkspaceRelativePath("../escape")).toThrow(WorkspacePathError);
    expect(() => normalizeWorkspaceRelativePath("a/../../escape")).toThrow(
      WorkspacePathError,
    );
    expect(() => normalizeWorkspaceRelativePath("..")).toThrow(WorkspacePathError);
  });

  it("carries a stable WorkspacePathError code", () => {
    try {
      normalizeWorkspaceRelativePath("/abs");
      throw new Error("expected a throw");
    } catch (error) {
      expect(error).toBeInstanceOf(WorkspacePathError);
      expect((error as WorkspacePathError).workspaceCode).toBe(
        "WORKSPACE_PATH_ABSOLUTE",
      );
    }
    try {
      normalizeWorkspaceRelativePath("../escape");
      throw new Error("expected a throw");
    } catch (error) {
      expect((error as WorkspacePathError).workspaceCode).toBe(
        "WORKSPACE_PATH_ESCAPE",
      );
    }
  });
});

describe("requireWorkspaceId", () => {
  it("trims and returns a non-empty id", () => {
    expect(requireWorkspaceId("  workspace-1  ")).toBe("workspace-1");
  });

  it("throws for empty or non-string ids", () => {
    expect(() => requireWorkspaceId("")).toThrow(WorkspacePathError);
    expect(() => requireWorkspaceId("   ")).toThrow(WorkspacePathError);
    expect(() => requireWorkspaceId(undefined as unknown as string)).toThrow(
      WorkspacePathError,
    );
  });
});

describe("assertWorkspaceFileAccess", () => {
  it("returns the trimmed id and the normalised relative path", () => {
    expect(assertWorkspaceFileAccess("ws-1", "ws-1", "src/./app.ts")).toEqual({
      workspaceId: "ws-1",
      path: "src/app.ts",
    });
  });

  it("allows access while no workspace is active yet", () => {
    expect(assertWorkspaceFileAccess("ws-1", null, ".")).toEqual({
      workspaceId: "ws-1",
      path: ".",
    });
    expect(assertWorkspaceFileAccess("ws-1", undefined, "a")).toEqual({
      workspaceId: "ws-1",
      path: "a",
    });
    expect(assertWorkspaceFileAccess("ws-1", "", "a")).toEqual({
      workspaceId: "ws-1",
      path: "a",
    });
  });

  it("refuses a non-active workspace id (BOLA guard)", () => {
    try {
      assertWorkspaceFileAccess("ws-2", "ws-1", "app.ts");
      throw new Error("expected a throw");
    } catch (error) {
      expect(error).toBeInstanceOf(WorkspacePathError);
      expect((error as WorkspacePathError).workspaceCode).toBe(
        "WORKSPACE_CROSS_ACCESS",
      );
    }
  });

  it("still normalises and rejects escaping paths for the active workspace", () => {
    expect(() => assertWorkspaceFileAccess("ws-1", "ws-1", "../etc")).toThrow(
      WorkspacePathError,
    );
  });
});

describe("shouldAcceptWorkspaceResponse (workspace switch + stale responses)", () => {
  it("accepts only a response for the currently active workspace", () => {
    expect(shouldAcceptWorkspaceResponse("ws-1", "ws-1")).toBe(true);
    expect(shouldAcceptWorkspaceResponse("ws-2", "ws-1")).toBe(false);
  });

  it("rejects every response when there is no active workspace", () => {
    expect(shouldAcceptWorkspaceResponse("ws-1", null)).toBe(false);
    expect(shouldAcceptWorkspaceResponse("ws-1", undefined)).toBe(false);
    expect(shouldAcceptWorkspaceResponse("ws-1", "")).toBe(false);
  });
});

describe("workspaceFilesPath", () => {
  function parse(path: string): URL {
    return new URL(path, "http://harness.test");
  }

  it("always scopes to the given workspace id and action", () => {
    const path = workspaceFilesPath("ws-1", "list", ".");
    expect(path.startsWith("/workspaces/ws-1/files/list?")).toBe(true);
    expect(parse(path).searchParams.get("path")).toBe(".");
    expect(workspaceFilesPath("ws-1", "read", "a.ts")).toMatch(
      /^\/workspaces\/ws-1\/files\/read\?/,
    );
    expect(workspaceFilesPath("ws-1", "meta", "a.ts")).toMatch(
      /^\/workspaces\/ws-1\/files\/meta\?/,
    );
  });

  it("encodes the workspace id and normalises the relative path", () => {
    const path = workspaceFilesPath("ws/with space", "read", "a/../b.ts");
    const url = parse(path);
    expect(url.pathname).toBe("/workspaces/ws%2Fwith%20space/files/read");
    expect(url.searchParams.get("path")).toBe("b.ts");
  });

  it("serialises extra query parameters and omits undefined ones", () => {
    const url = parse(workspaceFilesPath("ws-1", "list", "src", { depth: 2 }));
    expect(url.searchParams.get("depth")).toBe("2");
    expect(url.searchParams.get("path")).toBe("src");

    const noRange = parse(
      workspaceFilesPath("ws-1", "read", "a.ts", {
        offset: undefined,
        limit: 200,
      }),
    );
    expect(noRange.searchParams.has("offset")).toBe(false);
    expect(noRange.searchParams.get("limit")).toBe("200");
  });

  it("throws on an empty workspace id and on an escaping path", () => {
    expect(() => workspaceFilesPath("", "list", ".")).toThrow(WorkspacePathError);
    expect(() => workspaceFilesPath("ws-1", "read", "../../etc/passwd")).toThrow(
      WorkspacePathError,
    );
  });

  it("declares the workspace file drag MIME used by drag/drop", () => {
    expect(WORKSPACE_FILE_DRAG_MIME).toBe("application/x-harness-workspace-file");
  });
});

describe("workspaceFileMention", () => {
  it("builds an '@path ' token from a normalised relative path", () => {
    expect(workspaceFileMention("./src/app.ts")).toBe("@src/app.ts ");
    expect(workspaceFileMention("a/./b/../c.ts")).toBe("@a/c.ts ");
  });
});

describe("fileDragPayload / parseFileDragPayload round-trip", () => {
  it("round-trips a payload for the active workspace", () => {
    const raw = fileDragPayload("ws-1", "src/app.ts");
    expect(JSON.parse(raw)).toEqual({ workspaceId: "ws-1", path: "src/app.ts" });
    expect(parseFileDragPayload(raw, "ws-1")).toEqual({
      workspaceId: "ws-1",
      path: "src/app.ts",
    });
  });

  it("also accepts a payload when no workspace is active yet", () => {
    const raw = fileDragPayload("ws-1", "app.ts");
    expect(parseFileDragPayload(raw, null)).toEqual({
      workspaceId: "ws-1",
      path: "app.ts",
    });
  });

  it("rejects cross-workspace payloads (BOLA)", () => {
    const raw = fileDragPayload("ws-2", "app.ts");
    expect(parseFileDragPayload(raw, "ws-1")).toBeUndefined();
  });

  it("rejects junk and structurally invalid payloads", () => {
    expect(parseFileDragPayload("", "ws-1")).toBeUndefined();
    expect(parseFileDragPayload("{not json", "ws-1")).toBeUndefined();
    expect(parseFileDragPayload("null", "ws-1")).toBeUndefined();
    expect(parseFileDragPayload("[]", "ws-1")).toBeUndefined();
    expect(
      parseFileDragPayload(JSON.stringify({ workspaceId: "ws-1" }), "ws-1"),
    ).toBeUndefined();
    expect(
      parseFileDragPayload(JSON.stringify({ workspaceId: 1, path: "a" }), "ws-1"),
    ).toBeUndefined();
    expect(
      parseFileDragPayload(
        JSON.stringify({ workspaceId: "ws-1", path: "../escape" }),
        "ws-1",
      ),
    ).toBeUndefined();
  });
});

describe("reorderIds", () => {
  const ids = ["a", "b", "c", "d"];

  it("moves a workspace before the given anchor", () => {
    expect(reorderIds(ids, "d", "b")).toEqual(["a", "d", "b", "c"]);
    expect(reorderIds(ids, "a", "c")).toEqual(["b", "a", "c", "d"]);
  });

  it("appends when no anchor (or its own id / an unknown anchor) is given", () => {
    expect(reorderIds(ids, "a", undefined)).toEqual(["b", "c", "d", "a"]);
    expect(reorderIds(ids, "a", "a")).toEqual(["b", "c", "d", "a"]);
    expect(reorderIds(ids, "a", "missing")).toEqual(["b", "c", "d", "a"]);
  });

  it("returns a copy for an unknown dragged id and never mutates the input", () => {
    const copy = reorderIds(ids, "missing", "b");
    expect(copy).toEqual(ids);
    expect(copy).not.toBe(ids);

    const reordered = reorderIds(ids, "d", "b");
    expect(ids).toEqual(["a", "b", "c", "d"]);
    expect(reordered).not.toBe(ids);
  });
});

describe("parentDirectory / directoryBaseName", () => {
  it("returns the parent of an absolute path, including the root", () => {
    expect(parentDirectory("/a/b")).toBe("/a");
    expect(parentDirectory("/a")).toBe("/");
    expect(parentDirectory("/a/b/")).toBe("/a");
    expect(parentDirectory("/")).toBe("/");
    expect(parentDirectory("")).toBe("/");
  });

  it("returns the base name of an absolute path, including the root", () => {
    expect(directoryBaseName("/a/b")).toBe("b");
    expect(directoryBaseName("/a/b/")).toBe("b");
    expect(directoryBaseName("/a")).toBe("a");
    expect(directoryBaseName("/")).toBe("/");
    expect(directoryBaseName("")).toBe("/");
  });
});
