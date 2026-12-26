import "reflect-metadata";
import { Adapter, ModelService, Repository, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { BrowserTabRecord } from "../../../plugins/browser/src/backend/models/BrowserTabRecord";
import { SessionQuotes } from "../../../plugins/files/src/backend/models/SessionQuotes";
import { GitSettingsService } from "../../../plugins/git/src/backend/services/GitSettingsService";
import { GitSettings, defaultGitSettingsRow } from "../../../plugins/git/src/shared/models/GitSettings";
import { HookTrustRecord } from "../../../plugins/hooks/src/backend/models/HookTrustRecord";
import { CustomProvider } from "../../../plugins/providers/src/shared/models/CustomProvider";
import { CustomProviderModel } from "../../../plugins/providers/src/shared/models/CustomProviderModel";
import { ProviderDefault } from "../../../plugins/providers/src/shared/models/ProviderDefault";
import { HooksSettingsRecord } from "../../../plugins/hooks/src/backend/models/HooksSettingsRecord";
import { UserHookRecord } from "../../../plugins/hooks/src/backend/models/UserHookRecord";
import { DEFAULT_HOOKS_SETTINGS } from "../../../plugins/hooks/src/shared/settings";
import { GeneralSettingsService } from "../../../plugins/core/src/backend/services/GeneralSettingsService";
import { GeneralSettings } from "../../../plugins/core/src/shared/models/GeneralSettings";
import { TerminalSettingsService } from "../../../plugins/terminal/src/backend/services/TerminalSettingsService";
import { TerminalSettings } from "../../../plugins/terminal/src/shared/models/TerminalSettings";
import { DEFAULT_TERMINAL_SETTINGS } from "../../../plugins/terminal/src/shared/settings";
import { WebhookSettingsForm } from "../../../plugins/webhook/src/shared/models/WebhookSettingsForm";
import { WorkspaceSettings } from "../../../plugins/workspaces/src/shared/models/WorkspaceSettings";
import { describe, test, expect, beforeEach, afterEach, beforeAll, vi, type MockInstance } from "vitest";

const row = { id: "row", updatedAt: 1 };
const cases: [string, any, string[]][] = [
  [
    "GeneralSettings",
    new GeneralSettings(row),
    ["sessionPermission", "language", "workDetail", "busySend", "sideMenu", "connection", "fontSize", "wideFontSize", "updatedAt"],
  ],
  [
    "WorkspaceSettings",
    new WorkspaceSettings(row),
    ["sidebarCollapse", "sidebarActions", "workFolder", "turnRailThreshold", "updatedAt"],
  ],
  [
    "GitSettings",
    defaultGitSettingsRow(),
    [
      "enabled",
      "autoIsolate",
      "autoBaseline",
      "worktreesPath",
      "agentTool",
      "commitAiEnabled",
      "redactDiff",
      "updatedAt",
    ],
  ],
  [
    "TerminalSettings",
    // `shell`, `shellArgs` and `fontFamily` are blank by default; zero turns a timer off.
    new TerminalSettings({ approvalTimeoutMs: 0 }),
    [
      "enabled",
      "approvalEnabled",
      "approvalTimeoutMs",
      "surfaceEnabled",
      "agentTools",
      "fontSize",
    ],
  ],
  [
    "WebhookSettingsForm",
    new WebhookSettingsForm(row),
    ["ingress", "source", "path", "secretEnv", "maxBodyBytes", "updatedAt"],
  ],
  [
    "CustomProvider",
    new CustomProvider({
      id: "acme",
      label: "Acme",
      baseUrl: "https://acme.test/v1",
      models: [{ id: "alpha" }] as never,
      defaultModel: "alpha",
      createdAt: 1,
      updatedAt: 1,
    }),
    ["id", "label", "protocol", "baseUrl", "models", "enabled", "createdAt", "updatedAt"],
  ],
  ["CustomProviderModel", new CustomProviderModel({ id: "alpha" }), ["id", "enabled"]],
  [
    "ProviderDefault",
    new ProviderDefault({ id: "default", provider: "acme", model: "alpha", updatedAt: 1 }),
    ["provider", "model", "updatedAt"],
  ],
  [
    "BrowserTabRecord",
    // A blank page has neither address nor title.
    new BrowserTabRecord({ id: "t", sessionId: "s", url: "", title: "", openedAt: 1, usedAt: 1, selectedAt: 1 }),
    ["sessionId", "openedAt", "usedAt", "selectedAt"],
  ],
  ["SessionQuotes", new SessionQuotes({ ...row, quotes: "[]" }), ["quotes", "updatedAt"]],
  [
    "HooksSettingsRecord",
    new HooksSettingsRecord({ ...row, settings: DEFAULT_HOOKS_SETTINGS }),
    ["settings", "updatedAt"],
  ],
  [
    "HookTrustRecord",
    new HookTrustRecord({ id: "h", workspace: "/w", sourceId: "s", sha256: "a", trustedAt: 1 }),
    ["workspace", "sourceId", "sha256", "trustedAt"],
  ],
  ["UserHookRecord", new UserHookRecord({ id: "h", hook: "{}", order: 0 }), ["hook", "order"]],
];

describe("required fields of the plugin models", () => {
  test.each(cases)("a default %s is valid, and each required field is missed", (_name, model, required) => {
    expect(model.hasErrors()).toBeUndefined();
    for (const field of required) {
      const value = model[field];
      model[field] = undefined;
      expect(Object.keys(model.hasErrors() ?? {})).toEqual([field]);
      model[field] = value;
    }
  });
});

describe("rows stored before the fields were required", () => {
  let lookup: MockInstance;

  beforeAll(() => {
    new RamAdapter({ user: "harness" }, "required-fields");
    Adapter.setCurrent("required-fields");
  });
  beforeEach(() => {
    lookup = vi
      .spyOn(Service, "get")
      .mockReturnValue({ get: async () => ({ values: {} }) } as never);
  });
  afterEach(() => lookup.mockRestore());

  /** Stores a row as an older version did, without the validation of today. */
  async function seed(model: any): Promise<void> {
    const repo = Repository.forModel(model.constructor) as any;
    await repo.override({ ignoreValidation: true }).create(model);
  }

  test("general settings with an empty permission and language load and save", async () => {
    await seed(new GeneralSettings({ id: "general", sessionPermission: "" as never, language: "" as never, updatedAt: 1 }));
    const stored = () => ModelService.forModel(GeneralSettings).read("general");
    expect(await stored()).toMatchObject({ sessionPermission: "", language: "" });
    const service = new GeneralSettingsService();
    expect(await service.get()).toMatchObject({ sessionPermission: "", language: "", fontSize: 14 });
    expect(await service.save({ fontSize: 18 })).toMatchObject({ sessionPermission: "", language: "", fontSize: 18 });
    expect(await stored()).toMatchObject({ sessionPermission: "server", language: "default" });
    expect((await service.save({ language: "pt" })).language).toBe("pt");
    expect((await service.save({ language: "default" })).language).toBe("");
    expect((await service.save({ sessionPermission: "auto" })).sessionPermission).toBe("auto");
    expect((await service.save({ sessionPermission: "server" })).sessionPermission).toBe("");
  });

  test("general settings without the size of the wide windows read as 16 and save", async () => {
    const service = new GeneralSettingsService();
    await ModelService.forModel(GeneralSettings).delete("general").catch(() => undefined);
    const old = new GeneralSettings({ id: "general", fontSize: 18, updatedAt: 1 });
    // The constructor fills the defaults: an old row is one that lost the field.
    delete (old as any).wideFontSize;
    await seed(old);
    expect(await service.get()).toMatchObject({ fontSize: 18, wideFontSize: 16 });
    expect(await service.save({ fontSize: 12 })).toMatchObject({ fontSize: 12, wideFontSize: 16 });
    expect(await service.save({ wideFontSize: 20 })).toMatchObject({ fontSize: 12, wideFontSize: 20 });
  });

  test.each(["update", "setRedactDiff"] as const)("a git row without the newer fields loads and saves through %s", async (method) => {
    const old = defaultGitSettingsRow({ autoIsolate: true });
    // The constructor fills the defaults: an old row is one that lost them.
    for (const field of ["redactDiff", "agentTool", "commitAiEnabled", "commitModel"] as const) delete (old as any)[field];
    await seed(old);
    const service = new GitSettingsService();
    expect(await service.get()).toEqual({
      autoIsolate: true,
      autoBaseline: "current",
      worktreesPath: ".harness/worktrees",
      agentTool: false,
      commitAiEnabled: true,
      commitModel: "default",
    });
    expect(await service.redactDiff()).toBe(true);
    if (method === "update") await service.update({ autoIsolate: false });
    else await service.setRedactDiff(false);
    expect(await service.redactDiff()).toBe(method === "update");
    expect((await service.get()).autoIsolate).toBe(method !== "update");
    await ModelService.forModel(GitSettings).delete("git");
  });

  test.each(["update", "setRedactDiff"] as const)("a git row with an empty commit model is saved as default through %s", async (method) => {
    await seed(defaultGitSettingsRow({ commitModel: "" }));
    const service = new GitSettingsService();
    expect((await service.get()).commitModel).toBe("default");
    if (method === "update") await service.update({ autoIsolate: true });
    else await service.setRedactDiff(false);
    expect((await ModelService.forModel(GitSettings).read("git")).commitModel).toBe("default");
    await ModelService.forModel(GitSettings).delete("git");
  });

  test("a git row created from an old configuration with an empty commit model holds default", async () => {
    const service = new GitSettingsService();
    service.configureSeed({ commitModel: "" });
    await service.get();
    expect((await ModelService.forModel(GitSettings).read("git")).commitModel).toBe("default");
    await ModelService.forModel(GitSettings).delete("git");
  });

  test("a terminal row without the newer fields loads and saves with the defaults, never with the environment", async () => {
    const terminalRow = () => ModelService.forModel(TerminalSettings).read("terminal");
    process.env.TERMINAL__APPROVAL__TIMEOUT_MS = "80";
    try {
      const old = new TerminalSettings({ approvalTimeoutMs: 0 });
      for (const field of ["enabled", "agentTools", "shell", "fontSize"] as const) delete (old as any)[field];
      await seed(old);
      const service = new TerminalSettingsService();
      const expected = { ...DEFAULT_TERMINAL_SETTINGS, approvalTimeoutMs: 0 };
      expect(await service.get()).toEqual(expected);
      expect(await service.update({ fontFamily: "Mono" })).toEqual({ ...expected, fontFamily: "Mono" });
      expect(await terminalRow()).toMatchObject({ approvalTimeoutMs: 0, fontSize: 12 });
      await ModelService.forModel(TerminalSettings).delete("terminal");

      // Without a row, the first one takes the environment and keeps it.
      expect((await new TerminalSettingsService().get()).approvalTimeoutMs).toBe(80);
    } finally {
      delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
    }
    expect((await terminalRow()).approvalTimeoutMs).toBe(80);
    await ModelService.forModel(TerminalSettings).delete("terminal");
  });

  test("a terminal row that still holds the removed question fields loads and saves", async () => {
    const terminalRow = () => ModelService.forModel(TerminalSettings).read("terminal");
    const old = new TerminalSettings({ approvalTimeoutMs: 120 });
    Object.assign(old as any, {
      questionsEnabled: true,
      questionTimeoutMs: 300000,
    });
    await seed(old);
    const service = new TerminalSettingsService();
    const loaded = await service.get();
    expect(loaded).toMatchObject({
      approvalTimeoutMs: 120,
      fontFamily: "",
      fontSize: 12,
    });
    expect("questionTimeoutMs" in (loaded as any)).toBe(false);
    expect("questionsEnabled" in (loaded as any)).toBe(false);
    const saved = await service.update({ fontSize: 14 });
    expect(saved.fontSize).toBe(14);
    expect(await terminalRow()).toMatchObject({ approvalTimeoutMs: 120, fontSize: 14 });
    await ModelService.forModel(TerminalSettings).delete("terminal");
  });
});
