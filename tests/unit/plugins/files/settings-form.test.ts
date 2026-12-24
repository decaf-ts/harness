import "reflect-metadata";
import { Model } from "@decaf-ts/decorator-validation";
import { defaultAtFileSettings } from "../../../../plugins/files/src/shared/defaults";
import { FilesSettings } from "../../../../plugins/files/src/shared/models/FilesSettings";
import {
  filesFormValues,
  filesSettingsUpdates,
} from "../../../../plugins/files/src/shared/settings-form";
import { describe, it, expect } from "vitest";

const settings = {
  ...defaultAtFileSettings(),
  ignoreFiles: ["a", { kind: "regex" as const, pattern: "x,y", caseSensitive: false }],
  workspaceIgnoreFiles: [{ workspace: "/w", ignoreFiles: ["b"] }],
  pinnedApps: ["code"],
};

describe("files settings form", () => {
  it("draws the list fields of the one model as text", () => {
    for (const field of ["ignoreFiles", "workspaceIgnoreFiles", "excludedPatterns", "pinnedApps"] as const) {
      expect(Model.uiElementOf(FilesSettings, field)?.props?.["type"]).toBe("text");
    }
  });

  it("accepts the stored lists in the same model", () => {
    expect(new FilesSettings({ id: "files", ...settings, updatedAt: 1 }).hasErrors()).toBeUndefined();
  });

  it("gives no update for unchanged values, and one per changed field", () => {
    const values = filesFormValues(settings);
    expect(values).toMatchObject({
      ignoreFiles: "a, /x,y/i",
      workspaceIgnoreFiles: "/w: b",
      pinnedApps: "code",
    });
    expect(filesSettingsUpdates(values, settings)).toEqual([]);
    expect(
      filesSettingsUpdates({ ...values, excludedPatterns: "*.log", gitGutter: false }, settings)
    ).toEqual([
      { field: "excludedPatterns", value: ["*.log"] },
      { field: "gitGutter", value: false },
    ]);
  });
});
