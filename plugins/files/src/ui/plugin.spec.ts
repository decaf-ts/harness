import { TestBed } from "@angular/core/testing";
import { setActivePlugins, HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "@decaf-ts/harness-workspaces/ui/shell";
import { rightPanelEntries } from "@decaf-ts/harness-side-panel/ui/shell";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { GENUI_ENGINE_SOURCE } from "@decaf-ts/harness-genui/ui/shell";
import { signal } from "@angular/core";
import { provideTranslateService } from "@ngx-translate/core";
import { HarnessWorkspaceFilesTab } from "./components/tab/tab.component";
import { dropFileBuffer, keepFileBuffer } from "./helpers/buffers";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { FILES_PANEL_ID } from "./panels";
import { FilesPlugin } from "./plugin";
import { provideHarnessFiles } from "./provide";
import { WORKSPACE_FILES_CHAT } from "./transport/chat";
import { WORKSPACE_FILES_EXTRAS } from "./transport/extras.transport";
import { WORKSPACE_FILES_TABS } from "./transport/tabs";

const entries = () => rightPanelEntries().filter((entry) => entry.id === FILES_PANEL_ID);

describe("FilesPlugin", () => {
  afterEach(() => setActivePlugins(null));

  function start(): void {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: WorkspaceService, useExisting: HARNESS_WORKSPACE_PAGE },
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: signal(null), draftSessionId: signal(null), activeWorkspaceId: signal(null), activeWorkspace: signal(null), sessions: signal([]) } },
        { provide: WORKSPACE_FILES_EXTRAS, useValue: { list: async () => [] } },
        provideHarnessFiles(),
        provideHarnessPlugins([new WorkspacesPlugin(), new FilesPlugin()], true),
      ],
    });
    TestBed.inject(GENUI_ENGINE_SOURCE);
    TestBed.tick();
  }

  it("has one Files tab while on, and only its card while off", async () => {
    start();
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({
      labelKey: "harness.workspace.rightPanel.files.label",
      descriptionKey: "harness.workspace.rightPanel.files.description",
      icon: "folder-open",
      order: 20,
      shortcut: "Mod+P",
      settingsKey: "files",
      pluginId: "files",
    });
    expect(await entries()[0].loadComponent!()).toBe(HarnessWorkspaceFilesTab);
    expect(entries()[0].unsaved).toBeDefined();
    setActivePlugins(["workspaces"]);
    TestBed.tick();
    expect(entries()).toHaveLength(1);
    expect(entries()[0].loadComponent).toBeUndefined();
    // Closing a tab with unsaved text still asks while the plugin is off.
    keepFileBuffer("/repo::a.txt", { text: "changed", saved: "saved", version: "1" });
    expect(entries()[0].unsaved?.("a.txt", { workspaceId: "w1", workspacePath: "/repo", apiBaseUrl: "" })).toBe(true);
    dropFileBuffer("/repo::a.txt");
    setActivePlugins(["workspaces", "files"]);
    TestBed.tick();
    expect(entries()).toHaveLength(1);
    expect(entries()[0].loadComponent).toBeDefined();
  });

  it("answers the chat, other plugins and the generated UI with the plugin off", () => {
    setActivePlugins(["workspaces"]);
    start();
    expect(TestBed.inject(WORKSPACE_FILES_CHAT)).toBeDefined();
    expect(TestBed.inject(WORKSPACE_FILES_TABS)).toBeDefined();
    expect(TestBed.inject(GENUI_ENGINE_SOURCE)).toBeDefined();
  });

  it("says the same things in both languages", () => {
    const keys = (value: object, path = ""): string[] =>
      Object.entries(value).flatMap(([key, child]) =>
        typeof child === "object" ? keys(child as object, `${path}${key}.`) : [`${path}${key}`]
      );
    expect(keys(pt).sort()).toEqual(keys(en).sort());
  });
});
