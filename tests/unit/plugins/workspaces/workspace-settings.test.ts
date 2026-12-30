import "reflect-metadata";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { formatValidationError, validationFieldForMessage } from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";
import { WorkspaceSettingsService } from "../../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import { WorkspaceSettingsValidationError } from "../../../../plugins/workspaces/src/shared/errors";
import { WorkspaceSettings } from "../../../../plugins/workspaces/src/shared/models/WorkspaceSettings";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  normalizeWorkFolder,
  workspaceSettingsPatch,
  workspaceSettingsValues,
} from "../../../../plugins/workspaces/src/shared/settings";
import { describe, it, test, expect, beforeEach, afterEach, beforeAll, vi, type Mock, type MockInstance } from "vitest";

const DEFAULTS = {
  sidebarCollapse: "icons",
  sidebarActions: "icons",
  workFolder: "workdocs/ai",
  turnRailThreshold: 5,
  deleteConversations: false,
  autoArchive: false,
  archiveRetention: "14",
  defaultEditor: null,
  approvalPinLength: 4,
};

function rejection(value: unknown): WorkspaceSettingsValidationError {
  try {
    normalizeWorkFolder(value);
  } catch (error) {
    if (error instanceof WorkspaceSettingsValidationError) return error;
    throw error;
  }
  throw new Error(`Expected normalizeWorkFolder(${JSON.stringify(value)}) to throw`);
}

describe("workspace settings rules", () => {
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
    expect(workspaceSettingsValues(undefined)).toEqual(
      DEFAULTS
    );
    expect(workspaceSettingsValues(null)).toEqual(
      DEFAULTS
    );
    expect(workspaceSettingsValues({})).toEqual({
      sidebarCollapse: "icons",
      sidebarActions: "icons",
      workFolder: "workdocs/ai",
      turnRailThreshold: 5,
      deleteConversations: false,
      autoArchive: false,
      archiveRetention: "14",
      defaultEditor: null,
      approvalPinLength: 4,
    });
  });

  test("the turn rail threshold takes whole numbers from 0, also as text", () => {
    const read = (turnRailThreshold: unknown) =>
      workspaceSettingsValues({ turnRailThreshold }).turnRailThreshold;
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
        "Harness REST PUT /workspace-settings failed: [ValidationError][400] Work folder must be a relative path inside the repository (HTTP 400)",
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
        "plugins/workspaces/src/ui/components/actions/actions.component.html"
      ),
      "utf8"
    );
    expect(template).toContain('expand="full"');
    expect(template).toContain("[&>div]:w-full [&>div>button]:w-full");
  });

  test("a workspace group accepts the valid modes and rejects unknown ones", () => {
    expect(
      workspaceSettingsValues({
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
      deleteConversations: false,
      autoArchive: false,
      archiveRetention: "14",
      defaultEditor: null,
      approvalPinLength: 4,
    });
    expect(() =>
      workspaceSettingsValues({ sidebarCollapse: "floating" })
    ).toThrow("sidebarCollapse must be one of icons, hidden");
    expect(() =>
      workspaceSettingsValues({ sidebarActions: "grid" })
    ).toThrow("sidebarActions must be one of icons, list");
  });
});

describe("workspace defaultEditor rules", () => {
  function readDefaultEditor(value: unknown): string | null {
    return workspaceSettingsValues({ defaultEditor: value }).defaultEditor;
  }

  test("C13 workspaceSettingsValues stores a valid defaultEditor and rejects the rest", () => {
    expect(workspaceSettingsValues({}).defaultEditor).toBeNull();
    expect(workspaceSettingsValues({ defaultEditor: null }).defaultEditor).toBeNull();
    expect(workspaceSettingsValues({ defaultEditor: "" }).defaultEditor).toBeNull();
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
      expect(caught).toBeInstanceOf(WorkspaceSettingsValidationError);
      const error = caught as WorkspaceSettingsValidationError;
      expect(error.code).toBe(400);
      expect(error.message).toContain("defaultEditor");
    }
  });
});

describe("terminal theme", () => {
  it("ignores a value stored when the terminals had a theme of their own", () => {
    for (const terminalTheme of ["nord", "neon", 7]) {
      expect(workspaceSettingsValues({ terminalTheme })).toEqual(workspaceSettingsValues({}));
    }
  });
});

describe("WorkspaceSettingsService", () => {
  let host: Mock;
  let service: WorkspaceSettingsService;
  let lookup: MockInstance;

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "workspace-settings");
    Adapter.setCurrent("workspace-settings");
  });
  beforeEach(() => {
    host = vi.fn(async () => ({ values: {} }));
    lookup = vi.spyOn(Service, "get").mockReturnValue({ get: host } as never);
    service = new WorkspaceSettingsService();
  });
  afterEach(async () => {
    lookup.mockRestore();
    await ModelService.forModel(WorkspaceSettings).delete("workspace").catch(() => undefined);
  });

  const stored = () => ModelService.forModel(WorkspaceSettings).read("workspace");

  test("answers the defaults and stores nothing until the first save", async () => {
    expect(await service.get()).toEqual(DEFAULTS);
    await expect(stored()).rejects.toThrow();
    expect(await service.save({ defaultEditor: "code.desktop" })).toEqual({
      ...DEFAULTS,
      defaultEditor: "code.desktop",
    });
    expect((await stored()).defaultEditor).toBe("code.desktop");
    expect((await service.save({ defaultEditor: "" })).defaultEditor).toBeNull();
    expect((await service.get()).defaultEditor).toBeNull();
  });

  test("copies the old group once, and an invalid old value does not hold the others", async () => {
    host.mockResolvedValue({
      values: { workspace: { workFolder: "/abs", sidebarActions: "list", defaultEditor: "code", terminalTheme: 7 } },
    });
    const reads = await Promise.all([service.get(), service.get()]);
    for (const read of reads) {
      expect(read).toEqual({ ...DEFAULTS, sidebarActions: "list", defaultEditor: "code" });
    }
    host.mockResolvedValue({ values: { workspace: { sidebarActions: "icons" } } });
    expect((await service.get()).sidebarActions).toBe("list");
    expect(host).toHaveBeenCalledTimes(1);
  });

  test("stores nothing when the old group cannot be read", async () => {
    host.mockRejectedValueOnce(new Error("unreadable"));
    await expect(service.save({ workFolder: "docs" })).rejects.toThrow("unreadable");
    await expect(stored()).rejects.toThrow();
  });

  test("two saves at once keep both fields, and a refused one changes nothing", async () => {
    await Promise.all([service.save({ workFolder: "docs" }), service.save({ turnRailThreshold: 8 })]);
    await expect(service.save({ sidebarActions: "list", workFolder: "/abs" })).rejects.toThrow("Work folder");
    expect(await service.get()).toEqual({ ...DEFAULTS, workFolder: "docs", turnRailThreshold: 8 });
  });

  test("a patch holds only the fields it names", () => {
    expect(workspaceSettingsPatch({ sidebarCollapse: "hidden", id: "x" })).toEqual({ sidebarCollapse: "hidden" });
  });

  test("refuses an invalid work folder with 400 and stores nothing", async () => {
    expect((await service.save({ workFolder: "docs/ai" })).workFolder).toBe("docs/ai");
    for (const invalid of ["/abs", "C:/x", "a/./b", "a/../b", "a//b"]) {
      let caught: unknown;
      try {
        await service.save({ workFolder: invalid });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(WorkspaceSettingsValidationError);
      expect((caught as WorkspaceSettingsValidationError).code).toBe(400);
    }
    expect((await service.get()).workFolder).toBe("docs/ai");
  });

  test("deleteConversations is a boolean, off by default, and an older row reads as off", async () => {
    expect(await service.conversationsDeletable()).toBe(false);
    expect(workspaceSettingsValues({}).deleteConversations).toBe(false);
    expect(workspaceSettingsValues({ deleteConversations: true }).deleteConversations).toBe(true);
    expect(workspaceSettingsValues({ deleteConversations: false }).deleteConversations).toBe(false);
    for (const invalid of ["yes", 1, {}]) {
      let caught: unknown;
      try {
        workspaceSettingsValues({ deleteConversations: invalid });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(WorkspaceSettingsValidationError);
      expect((caught as WorkspaceSettingsValidationError).code).toBe(400);
      expect((caught as WorkspaceSettingsValidationError).message).toContain("deleteConversations");
    }
    await service.save({ deleteConversations: true });
    expect(await service.conversationsDeletable()).toBe(true);
    expect((await service.save({ deleteConversations: false })).deleteConversations).toBe(false);
    expect(await service.conversationsDeletable()).toBe(false);
    // A row stored before the field existed reads as off.
    const repo = ModelService.forModel(WorkspaceSettings);
    const current = await repo.read("workspace");
    const old = new WorkspaceSettings({ ...current });
    delete (old as unknown as Record<string, unknown>).deleteConversations;
    await repo.update(old);
    expect(await service.get()).toMatchObject({ deleteConversations: false });
    expect(await service.conversationsDeletable()).toBe(false);
  });
});

describe("auto-archive settings", () => {
  test("is off with 14 days by default, and refuses anything it does not offer", () => {
    expect(workspaceSettingsValues({})).toMatchObject({ autoArchive: false, archiveRetention: "14" });
    expect(workspaceSettingsValues({ autoArchive: true, archiveRetention: "30" })).toMatchObject({ autoArchive: true, archiveRetention: "30" });
    expect(() => workspaceSettingsValues({ autoArchive: "yes" })).toThrow(/^\[?.*autoArchive must be true or false/);
    for (const days of [14, "15", "x"]) {
      expect(() => workspaceSettingsValues({ archiveRetention: days })).toThrow(/archiveRetention/);
    }
  });
});

describe("WorkspaceSettings model", () => {
  test("a new one holds every default, and what is given wins over them", () => {
    expect(new WorkspaceSettings()).toMatchObject(DEFAULT_WORKSPACE_SETTINGS);
    expect(new WorkspaceSettings({ turnRailThreshold: 0, workFolder: undefined })).toMatchObject({
      ...DEFAULT_WORKSPACE_SETTINGS,
      turnRailThreshold: 0,
    });
    const { defaultEditor, ...shared } = workspaceSettingsValues();
    expect(DEFAULT_WORKSPACE_SETTINGS).toMatchObject(shared);
    expect(defaultEditor).toBeNull();
  });
});
