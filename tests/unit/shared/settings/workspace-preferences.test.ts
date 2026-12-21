import {
  DEFAULT_WORKSPACE_PREFERENCES,
  normalizeWorkFolder,
  normalizeWorkspacePreferences,
} from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";

function rejection(value: unknown): HarnessError {
  try {
    normalizeWorkFolder(value);
  } catch (error) {
    if (error instanceof HarnessError) return error;
    throw error;
  }
  throw new Error(`Expected normalizeWorkFolder(${JSON.stringify(value)}) to throw`);
}

describe("workspace preferences rules", () => {
  test("C6 normalizeWorkFolder accepts relative paths and rejects the rest", () => {
    expect(normalizeWorkFolder("workdocs/ai")).toBe("workdocs/ai");
    expect(normalizeWorkFolder("docs\\ai")).toBe("docs/ai");
    expect(normalizeWorkFolder("")).toBe("workdocs/ai");

    for (const invalid of ["/etc", "C:/x", "a/../b", "a//b", "./a"]) {
      const error = rejection(invalid);
      expect(error.code).toBe(400);
      expect(error.message).toContain("relative path");
    }
  });

  test("C9 an absent workspace group reads the defaults", () => {
    expect(normalizeWorkspacePreferences(undefined)).toEqual(
      DEFAULT_WORKSPACE_PREFERENCES
    );
    expect(normalizeWorkspacePreferences(null)).toEqual(
      DEFAULT_WORKSPACE_PREFERENCES
    );
    expect(normalizeWorkspacePreferences({})).toEqual({
      sidebarCollapse: "icons",
      sidebarActions: "icons",
      workFolder: "workdocs/ai",
    });
  });

  test("a workspace group accepts the valid modes and rejects unknown ones", () => {
    expect(
      normalizeWorkspacePreferences({
        sidebarCollapse: "hidden",
        sidebarActions: "list",
        workFolder: "docs\\ai",
      })
    ).toEqual({
      sidebarCollapse: "hidden",
      sidebarActions: "list",
      workFolder: "docs/ai",
    });
    expect(() =>
      normalizeWorkspacePreferences({ sidebarCollapse: "floating" })
    ).toThrow("sidebarCollapse must be one of icons, hidden");
    expect(() =>
      normalizeWorkspacePreferences({ sidebarActions: "grid" })
    ).toThrow("sidebarActions must be one of icons, list");
  });
});
