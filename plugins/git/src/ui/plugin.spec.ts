import { EnvironmentInjector, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HARNESS_UI_API_BASE, HarnessUiApi, HARNESS_WORKSPACE_PAGE, currentNewSessionIsolation, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { pendingRightPanelRequest } from "@decaf-ts/harness-side-panel/ui/shell";
import { WORKSPACE_FILES_TABS } from "@decaf-ts/harness-files/ui/shell";
import { DcfHarnessConnectionService, provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfRendererComponent, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { DcfHarnessGitChangesSummaryComponent } from "./components/changes-summary/changes-summary.component";
import { GIT_TRANSPORT, type IGitTransport } from "./transport/git.transport";
import {
  TranslateLoader,
  TranslateService,
  provideTranslateLoader,
  provideTranslateService,
  type TranslationObject,
} from "@ngx-translate/core";
import { Observable, firstValueFrom, of } from "rxjs";
import { getGitCommitModelOptions } from "../shared/models/GitSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { GitPlugin } from "./plugin";
import { GIT_HOST, type IGitHost } from "./transport/git-host";

const CATALOGS: Record<string, TranslationObject> = {
  en: { harness: { chat: { send: "Send" } }, title: "Harness" },
  pt: { harness: { chat: { send: "Enviar" } } },
};

/** What the loader answers for a language; one per test. */
let load: (lang: string) => Observable<TranslationObject>;
class Loader extends TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return load(lang);
  }
}

/** The plugin, keeping the host its injector built. */
class Probe extends GitPlugin {
  host?: IGitHost;
  starts = 0;
  override start(): void {
    super.start();
    this.starts++;
    this.host = inject(GIT_HOST);
  }
}

/** Starts an application with the git plugin and no git screen. */
async function start(openFile?: (path: string) => void) {
  const plugin = new Probe();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ fallbackLang: "en", loader: provideTranslateLoader(Loader) }),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
      {
        provide: HarnessUiApi,
        useValue: { createWorkspace: ({ path }: { path: string }) => of({ workspace: { workspaceId: `new:${path}` } }) },
      },
      { provide: HARNESS_WORKSPACE_PAGE, useValue: { workspaces: signal([{ workspaceId: "w1", path: "/repo" }]) } },
      ...(openFile ? [{ provide: WORKSPACE_FILES_TABS, useValue: { openFile } }] : []),
      provideHarnessPlugins([plugin], true),
    ],
  });
  const translate = TestBed.inject(TranslateService);
  TestBed.tick();
  return { translate, plugin };
}

@uilayout("ngx-decaf-section", 1)
@model()
class GitPage extends HarnessPageModel {
  constructor(args: ModelArg<GitPage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessGitChangesSummaryComponent, { workspaceId: "w1" })
  override main!: string;
}

describe("GitPlugin", () => {
  beforeEach(() => (load = (lang) => of(CATALOGS[lang] ?? {})));
  afterEach(() => {
    setActivePlugins(null);
    vi.unstubAllGlobals();
  });

  it("provides GIT_HOST, whose diff opens in the lower pane, once per change", async () => {
    const host = (await start()).plugin.host!;
    const ref = { kind: "worktree" as const, path: "src/a.ts", staged: false };
    host.openDiff?.("w1", ref);
    const first = pendingRightPanelRequest();
    expect(first?.id).toBe("git.diff");
    expect(first?.data).toEqual({ diff: ref, workspaceId: "w1" });
    expect(first?.instance).toMatchObject({ title: "a.ts", tooltip: "src/a.ts", side: "down" });
    host.openDiff?.("w1", ref);
    expect(pendingRightPanelRequest()?.instance?.key).toBe(first?.instance?.key);
  });

  it("opens a file only while the files plugin is on", async () => {
    const open = vi.fn();
    const host = (await start(open)).plugin.host!;
    host.openFile?.("src/a.ts");
    expect(open).toHaveBeenCalledWith("src/a.ts");
    setActivePlugins(["git"]);
    expect(host.openFile).toBeUndefined();
  });

  it("draws no file control in an application that has no files tabs", async () => {
    expect((await start()).plugin.host!.openFile).toBeUndefined();
  });

  it("offers and creates the new-session worktree before any git screen is opened, and removes it while the plugin is off", async () => {
    const answers: Record<string, unknown> = {
      config: { autoIsolate: true, autoBaseline: "current", worktreesHome: "/repo/.trees", redactDiff: true },
      status: { isRepo: true },
      worktrees: { root: "/repo", worktrees: [{ path: "/repo", branch: "main", main: true, current: true }] },
      "worktree-add": { ok: true, path: "/repo/.trees/s-1" },
    };
    const send = vi.fn(async (url: string) => new Response(JSON.stringify(answers[url.split("/git/")[1].split("?")[0]])));
    vi.stubGlobal("fetch", send);
    const { plugin } = await start();
    const provider = currentNewSessionIsolation();
    expect(await provider?.inspect("w1")).toEqual({ available: true, defaultEnabled: true });
    expect(await provider?.isolate("w1")).toBe("new:/repo/.trees/s-1");
    setActivePlugins(["files"]);
    TestBed.tick();
    expect(currentNewSessionIsolation()).toBeNull();
    setActivePlugins(["files", "git"]);
    TestBed.tick();
    expect(plugin.starts).toBe(2);
    expect(currentNewSessionIsolation()).not.toBeNull();
    expect(currentNewSessionIsolation()).not.toBe(provider);
    // Turned off again, nothing of the first run is left behind it.
    setActivePlugins([]);
    TestBed.tick();
    expect(currentNewSessionIsolation()).toBeNull();
  });

  it("reads the settings with the models of the providers, and sends only the fields of the form", async () => {
    const stored = { id: "git", autoIsolate: false, commitAiEnabled: true, commitModel: "gone/m" };
    const send = vi.fn(async (...[url]: [string, RequestInit?]) =>
      new Response(url.endsWith("/ai/providers") ? '[{"id":"p","label":"P","models":["m"]}]' : JSON.stringify(stored))
    );
    vi.stubGlobal("fetch", send);
    const plugin = new GitPlugin();
    expect(await plugin.loadSettings({ baseUrl: "http://x" })).toEqual(stored);
    // The default first, and the stored model that left the list last.
    expect(getGitCommitModelOptions().map(({ value }) => value)).toEqual(["default", "p/m", "gone/m"]);
    send.mockClear();
    await plugin.saveSettings(
      { baseUrl: "http://x" },
      { id: "git", enabled: true, redactDiff: false, updatedAt: 1, worktreesPath: "../x", commitModel: "" }
    );
    expect(send.mock.calls[0][0]).toBe("http://x/git/settings");
    expect(send.mock.calls[0][1]?.method).toBe("PUT");
    // As typed, for the server to refuse; a hidden commit model is not sent.
    expect(JSON.parse(send.mock.calls[0][1]?.body as string)).toEqual({ worktreesPath: "../x" });
    vi.stubGlobal("fetch", async () => new Response('{"error":"bad folder"}', { status: 400 }));
    await expect(plugin.saveSettings({ baseUrl: "http://x" }, { worktreesPath: "../x" })).rejects.toThrow("bad folder");
  });

  it("sends a cleared select as its default", async () => {
    const send = vi.fn(async (_url: string, init?: RequestInit) => new Response(init?.body as string));
    vi.stubGlobal("fetch", send);
    await new GitPlugin().saveSettings({ baseUrl: "http://x" }, { autoBaseline: null, commitModel: null });
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({ autoBaseline: "current", commitModel: "default" });
  });

  describe("texts", () => {
    it("are there with the first catalogue, in the language the application starts in", async () => {
      const { translate } = await start();
      await firstValueFrom(translate.use("pt"));
      expect(translate.instant("harness.git.panel.label")).toBe(pt.harness.git.panel.label);
      expect(translate.instant("harness.chat.send")).toBe("Enviar");
    });

    it("say the same things in both languages", () => {
      const keys = (value: object, path = ""): string[] =>
        Object.entries(value).flatMap(([key, child]) =>
          typeof child === "object" ? keys(child, `${path}${key}.`) : [`${path}${key}`]
        );
      expect(keys(pt).sort()).toEqual(keys(en).sort());
    });
  });

  it("draws a git component that a page places by hand with the providers of the plugin, and drops it while the plugin is off", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: HarnessUiApi, useValue: { createWorkspace: () => of({ workspace: { workspaceId: "new:/repo" } }) } },
        {
          provide: HARNESS_WORKSPACE_PAGE,
          useValue: {
            workspaces: signal([{ workspaceId: "w1", path: "/repo" }]),
            activeWorkspaceId: signal("w1"),
            activeSessionId: signal("s1"),
          },
        },
        {
          provide: GIT_TRANSPORT,
          useValue: {
            status: vi.fn(async () => ({
              isRepo: true,
              branch: "main",
              entries: [{ path: "a", xy: "MM", staged: { additions: 1, deletions: 0 }, unstaged: { additions: 0, deletions: 0 } }],
              truncated: false,
            })),
          } as unknown as IGitTransport,
        },
        {
          provide: DcfHarnessConnectionService,
          useValue: { for: () => ({ observe: (_name: string, _id: string, changed: () => void) => (changed(), () => undefined) }) },
        },
        provideHarnessPlugins([new GitPlugin()], true),
      ],
    });
    NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
    setActivePlugins(["git"]);
    TestBed.tick();
    const fixture = TestBed.createComponent(DcfRendererComponent);
    fixture.componentRef.setInput("model", new GitPage());
    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 8; turn += 1) {
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve));
      }
    };
    const drawn = (): string | null =>
      document.querySelector<HTMLElement>("ngx-decaf-harness-git-changes-summary")?.textContent ?? null;
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    await settle();
    expect(drawn()).toContain("+1 −0");

    setActivePlugins([]);
    TestBed.tick();
    await settle();
    expect(drawn()).toBeNull();

    setActivePlugins(["git"]);
    TestBed.tick();
    await settle();
    expect(drawn()).toContain("+1 −0");
    fixture.destroy();
    document.body.replaceChildren();
  });
});
