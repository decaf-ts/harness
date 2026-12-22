import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_WORKSPACE_PREFERENCES,
  formatValidationError,
  normalizeWorkFolder,
  normalizeWorkspacePreferences,
  THEME_PALETTES,
  validationFieldForMessage,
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
      turnRailThreshold: 5,
      defaultEditor: null,
      terminalTheme: "app",
    });
  });

  test("the turn rail threshold takes whole numbers from 0, also as text", () => {
    const read = (turnRailThreshold: unknown) =>
      normalizeWorkspacePreferences({ turnRailThreshold }).turnRailThreshold;
    expect(read(0)).toBe(0);
    expect(read("8")).toBe(8);
    expect(read("")).toBe(5);
    for (const invalid of [-1, 1.5, "abc", true]) {
      expect(() => read(invalid)).toThrow("Turn rail threshold");
    }
  });

  test("server validation messages map to their settings row field", () => {
    const workFolderMessage = formatValidationError(
      new HarnessError(
        "Harness REST PUT /settings failed: [ValidationError][400] Work folder must be a relative path inside the repository (HTTP 400)",
        "HarnessHttpError",
        400
      )
    );
    expect(workFolderMessage).toBe(
      "Work folder must be a relative path inside the repository"
    );
    expect(validationFieldForMessage(workFolderMessage)).toBe("workFolder");
    expect(
      validationFieldForMessage("Hero headline must be at most 80 characters")
    ).toBe("heroHeadline");
    expect(
      validationFieldForMessage("sidebarCollapse must be one of icons, hidden")
    ).toBe("sidebarCollapse");
    expect(validationFieldForMessage("Something else failed")).toBeNull();
  });

  test("list-mode sidebar action rows keep a full-width clickable button", () => {
    const root = join(__dirname, "../../../..");
    const template = readFileSync(
      join(
        root,
        "src/frontend/src/app/components/shell-menu-actions/shell-menu-actions.component.html"
      ),
      "utf8"
    );
    expect(template).toContain('expand="full"');
    expect(template).toContain("[&>div]:w-full [&>div>button]:w-full");
  });

  test("a workspace group accepts the valid modes and rejects unknown ones", () => {
    expect(
      normalizeWorkspacePreferences({
        sidebarCollapse: "hidden",
        sidebarActions: "list",
        workFolder: "docs\\ai",
        turnRailThreshold: 5,
      })
    ).toEqual({
      sidebarCollapse: "hidden",
      sidebarActions: "list",
      workFolder: "docs/ai",
      turnRailThreshold: 5,
      defaultEditor: null,
      terminalTheme: "app",
    });
    expect(() =>
      normalizeWorkspacePreferences({ sidebarCollapse: "floating" })
    ).toThrow("sidebarCollapse must be one of icons, hidden");
    expect(() =>
      normalizeWorkspacePreferences({ sidebarActions: "grid" })
    ).toThrow("sidebarActions must be one of icons, list");
  });
});

describe("workspace defaultEditor rules", () => {
  function readDefaultEditor(value: unknown): string | null {
    return normalizeWorkspacePreferences({ defaultEditor: value }).defaultEditor;
  }

  test("C13 normalizeWorkspacePreferences stores a valid defaultEditor and rejects the rest", () => {
    expect(normalizeWorkspacePreferences({}).defaultEditor).toBeNull();
    expect(normalizeWorkspacePreferences({ defaultEditor: null }).defaultEditor).toBeNull();
    expect(normalizeWorkspacePreferences({ defaultEditor: "" }).defaultEditor).toBeNull();
    for (const valid of [
      "code.desktop",
      "com.microsoft.vscode",
      "vscode",
      "open-with-2",
    ]) {
      expect(readDefaultEditor(valid)).toBe(valid);
    }
    for (const invalid of [
      42,
      true,
      {},
      "../code",
      "Visual Studio Code",
      "-vscode",
      "a/b",
      "a".repeat(129),
    ]) {
      let caught: unknown;
      try {
        readDefaultEditor(invalid);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(HarnessError);
      const error = caught as HarnessError;
      expect(error.code).toBe(400);
      expect(error.message).toContain("defaultEditor");
    }
  });
});

describe("terminal theme", () => {
  it("C13 the terminal theme is one of the palettes", () => {
    expect(THEME_PALETTES).toHaveLength(20);
    expect(normalizeWorkspacePreferences({}).terminalTheme).toBe("app");
    for (const value of ["app", ...THEME_PALETTES.map(({ id }) => id)]) {
      expect(normalizeWorkspacePreferences({ terminalTheme: value }).terminalTheme).toBe(value);
    }
    expect(() => normalizeWorkspacePreferences({ terminalTheme: "neon" })).toThrow(
      expect.objectContaining({ code: 400 })
    );
  });
});
