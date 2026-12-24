import "reflect-metadata";
import {
  decideLocalOnlyAccess,
  openCommandFor,
  validateWorkspaceRelativePath,
} from "../../../../plugins/files/src/backend/open";
import { validateWorkspaceOpenBody } from "../../../../plugins/files/src/backend/services/FileOpenService";
import { FilesOpenError } from "../../../../plugins/files/src/shared/errors";
import { describe, test, expect } from "vitest";

describe("files open workspace path validation", () => {
  test("validateWorkspaceRelativePath refuses absolute parent NUL long and empty paths", () => {
    for (const invalid of [
      "",
      "/x",
      "~/x",
      "C:\\x",
      "\\\\server\\share",
      "../etc/passwd",
      "src/../a.ts",
      "a\0b",
      "a".repeat(4097),
    ]) {
      try {
        validateWorkspaceRelativePath(invalid);
        throw new Error(`expected ${JSON.stringify(invalid)} to be refused`);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(FilesOpenError);
        expect((error as FilesOpenError).code).toBe(400);
      }
    }
    expect(validateWorkspaceRelativePath("src/a.ts")).toBe("src/a.ts");
    expect(validateWorkspaceRelativePath("dir/...file.ts")).toBe(
      "dir/...file.ts"
    );
  });

  test("validateWorkspaceOpenBody accepts only workspaceId path and action", () => {
    expect(
      validateWorkspaceOpenBody({
        workspaceId: "w1",
        path: "src/a.ts",
        action: "reveal",
      })
    ).toEqual({ workspaceId: "w1", path: "src/a.ts", action: "reveal" });
    expect(
      validateWorkspaceOpenBody({ workspaceId: "w1", path: "src/a.ts" })
    ).toEqual({ workspaceId: "w1", path: "src/a.ts", action: "open" });
    for (const invalid of [
      null,
      [],
      "body",
      {},
      { workspaceId: "", path: "src/a.ts" },
      { workspaceId: "w1", path: "" },
      { workspaceId: "w1", path: "../etc/passwd" },
      { workspaceId: "w1", path: "src/a.ts", action: "delete" },
      { workspaceId: "w1", path: "src/a.ts", command: "rm" },
    ]) {
      expect(() => validateWorkspaceOpenBody(invalid)).toThrow(FilesOpenError);
    }
  });

  test("decideLocalOnlyAccess accepts loopback peers only", () => {
    for (const address of [
      "127.0.0.1",
      "127.0.0.2",
      "::1",
      "0:0:0:0:0:0:0:1",
      "::ffff:127.0.0.1",
    ]) {
      expect(decideLocalOnlyAccess(address).allowed).toBe(true);
    }
    for (const address of [undefined, null, "", "10.0.0.5", "192.168.1.4"]) {
      expect(decideLocalOnlyAccess(address).allowed).toBe(false);
    }
  });

  test("openCommandFor builds reveal and open argv per platform", () => {
    const target = "/workspace/src/a.ts";
    expect(openCommandFor("darwin", "reveal", target)).toEqual({
      command: "open",
      args: ["-R", target],
    });
    expect(openCommandFor("darwin", "open", target)).toEqual({
      command: "open",
      args: [target],
    });
    expect(openCommandFor("win32", "reveal", target)).toEqual({
      command: "explorer",
      args: [`/select,${target}`],
    });
    expect(openCommandFor("linux", "reveal", target)).toEqual({
      command: "xdg-open",
      args: ["/workspace/src"],
    });
    expect(() => openCommandFor("aix", "open", target)).toThrow(FilesOpenError);
  });
});
