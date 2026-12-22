/**
 * @module tests/unit/plugins/open-with/workspace-default-editor.test
 * @description Workspace Default editor form option and payload proofs (C15).
 */
import {
  WorkspacePreferencesSettings,
  editorOptionsFromApps,
  getEditorOptions,
  setEditorOptionsFromApps,
  workspacePreferencesFromValues,
} from "../../../../src/frontend/src/app/models/WorkspacePreferencesSettings";

describe("Workspace settings Default editor", () => {
  test("C15 the workspace form lists only discovered editors and saves the chosen id", () => {
    const apps = [
      { id: "files.desktop", name: "Files", kind: "file-manager" },
      { id: "terminal.desktop", name: "Acme Terminal", kind: "terminal" },
      { id: "code.desktop", name: "Visual Studio Code", kind: "editor" },
      { id: "cursor.desktop", name: "Cursor", kind: "editor" },
      { id: "acme-editor.desktop", name: "Acme Editor", kind: "editor" },
    ];
    expect(editorOptionsFromApps(apps)).toEqual([
      { value: "code.desktop", text: "Visual Studio Code" },
      { value: "cursor.desktop", text: "Cursor" },
      { value: "acme-editor.desktop", text: "Acme Editor" },
    ]);
    setEditorOptionsFromApps(apps);
    expect(getEditorOptions().map((option) => option.value)).toEqual([
      "code.desktop",
      "cursor.desktop",
      "acme-editor.desktop",
    ]);
    expect(getEditorOptions().some((option) => /files|terminal/i.test(option.value))).toBe(false);

    const model = new WorkspacePreferencesSettings();
    expect(model.defaultEditor).toBe("");

    const saved = workspacePreferencesFromValues({
      sidebarCollapse: "icons",
      sidebarActions: "icons",
      workFolder: "workdocs/ai",
      turnRailThreshold: 5,
      terminalTheme: "app",
      defaultEditor: "cursor.desktop",
    });
    expect(saved).toEqual({
      sidebarCollapse: "icons",
      sidebarActions: "icons",
      workFolder: "workdocs/ai",
      turnRailThreshold: 5,
      terminalTheme: "app",
      defaultEditor: "cursor.desktop",
    });
    for (const empty of ["", null, undefined]) {
      expect(
        workspacePreferencesFromValues({ defaultEditor: empty }).defaultEditor
      ).toBeNull();
    }
  });
});
