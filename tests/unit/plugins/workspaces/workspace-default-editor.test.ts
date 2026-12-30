/**
 * @module tests/unit/plugins/workspaces/workspace-default-editor.test
 * @description Workspace Default editor form option proofs (C15).
 */
import "reflect-metadata";
import {
  WorkspaceSettings,
  editorOptionsFromApps,
  getEditorOptions,
  setEditorOptionsFromApps,
} from "../../../../plugins/workspaces/src/shared/models/WorkspaceSettings";
import { describe, test, expect } from "vitest";

describe("Workspace settings Default editor", () => {
  test("C15 the workspace form lists only discovered editors", () => {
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

    const model = new WorkspaceSettings();
    expect(model.defaultEditor).toBe("");
  });
});
