import "reflect-metadata";
import { Model } from "@decaf-ts/decorator-validation";
import { TerminalInteraction } from "../../../plugins/terminal/src/models/terminal-interaction.model.js";
import { FilesSettings } from "../../../plugins/files/src/models/files-settings.model.js";
import { MemoryEntry } from "../../../plugins/memory/src/models/memory-entry.model.js";
import { WorkflowRoleConfiguration } from "../../../plugins/workflow/src/models/workflow-role.model.js";
import { WorkflowPreferences } from "../../../plugins/workflow/src/models/workflow-preferences.model.js";

describe("plugin persistence model decoration metadata", () => {
  describe("TerminalInteraction", () => {
    it("resolves the @uimodel form tag and class prop", () => {
      expect(Model.uiModelOf(TerminalInteraction)?.tag).toBe(
        "ngx-decaf-crud-form"
      );
      expect(Model.uiModelOf(TerminalInteraction)?.props?.class).toBe(
        "dsw-terminal-interaction-model"
      );
    });

    it("resolves @uielement metadata and hides the primary key", () => {
      expect(Model.uiElementOf(TerminalInteraction, "sessionId")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(TerminalInteraction, "id")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(
        Model.uiElementOf(TerminalInteraction, "id")?.props?.hidden
      ).toEqual(["create", "update", "read", "delete"]);
    });
  });

  describe("FilesSettings", () => {
    it("resolves the @uimodel form tag and class prop", () => {
      expect(Model.uiModelOf(FilesSettings)?.tag).toBe("ngx-decaf-crud-form");
      expect(Model.uiModelOf(FilesSettings)?.props?.class).toBe(
        "dsw-files-settings-model"
      );
    });

    it("resolves @uielement metadata and hides the primary key", () => {
      expect(Model.uiElementOf(FilesSettings, "enabled")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(FilesSettings, "id")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(FilesSettings, "id")?.props?.hidden).toEqual([
        "create",
        "update",
        "read",
        "delete",
      ]);
    });
  });

  describe("MemoryEntry", () => {
    it("resolves the @uimodel form tag and class prop", () => {
      expect(Model.uiModelOf(MemoryEntry)?.tag).toBe("ngx-decaf-crud-form");
      expect(Model.uiModelOf(MemoryEntry)?.props?.class).toBe(
        "dsw-memory-entry-model"
      );
    });

    it("resolves @uielement metadata and hides the primary key", () => {
      expect(Model.uiElementOf(MemoryEntry, "content")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(MemoryEntry, "id")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(MemoryEntry, "id")?.props?.hidden).toEqual([
        "create",
        "update",
        "read",
        "delete",
      ]);
    });
  });

  describe("WorkflowRoleConfiguration", () => {
    it("resolves the @uimodel form tag and class prop", () => {
      expect(Model.uiModelOf(WorkflowRoleConfiguration)?.tag).toBe(
        "ngx-decaf-crud-form"
      );
      expect(Model.uiModelOf(WorkflowRoleConfiguration)?.props?.class).toBe(
        "dsw-workflow-role-model"
      );
    });

    it("resolves @uielement metadata and hides the primary key", () => {
      expect(Model.uiElementOf(WorkflowRoleConfiguration, "routes")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(WorkflowRoleConfiguration, "role")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(
        Model.uiElementOf(WorkflowRoleConfiguration, "role")?.props?.hidden
      ).toEqual(["create", "update", "read", "delete"]);
    });
  });

  describe("WorkflowPreferences", () => {
    it("resolves the @uimodel form tag and class prop", () => {
      expect(Model.uiModelOf(WorkflowPreferences)?.tag).toBe(
        "ngx-decaf-crud-form"
      );
      expect(Model.uiModelOf(WorkflowPreferences)?.props?.class).toBe(
        "dsw-workflow-preferences-model"
      );
    });

    it("resolves @uielement metadata and hides the primary key", () => {
      expect(Model.uiElementOf(WorkflowPreferences, "potetoDefault")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(Model.uiElementOf(WorkflowPreferences, "id")?.tag).toBe(
        "ngx-decaf-crud-field"
      );
      expect(
        Model.uiElementOf(WorkflowPreferences, "id")?.props?.hidden
      ).toEqual(["create", "update", "read", "delete"]);
    });
  });
});
