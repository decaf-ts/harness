import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  HARNESS_UI_API_BASE,
  HarnessUiApi,
  WorkspaceService,
  currentNewSessionTarget,
  pendingRightPanelRequest,
  setActivePlugins,
} from "@harness/ui";
import {
  TranslateLoader,
  TranslateService,
  provideTranslateLoader,
  provideTranslateService,
  type TranslationObject,
} from "@ngx-translate/core";
import { Observable, Subject, firstValueFrom, of } from "rxjs";
import type { GitFileOpener } from "./helpers/host.service";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { provideHarnessGit } from "./provide";
import { GIT_HOST } from "./transport/git-host";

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

/** Starts an application with the git provider and no git screen. */
async function start(fileOpener?: GitFileOpener): Promise<TranslateService> {
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ fallbackLang: "en", loader: provideTranslateLoader(Loader) }),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
      {
        provide: HarnessUiApi,
        useValue: { createWorkspace: ({ path }: { path: string }) => of({ workspace: { workspaceId: `new:${path}` } }) },
      },
      { provide: WorkspaceService, useValue: { workspaces: signal([{ workspaceId: "w1", path: "/repo" }]) } },
      provideHarnessGit({ fileOpener }),
    ],
  });
  const translate = TestBed.inject(TranslateService);
  await TestBed.inject(GIT_HOST);
  return translate;
}

describe("provideHarnessGit", () => {
  beforeEach(() => (load = (lang) => of(CATALOGS[lang] ?? {})));
  afterEach(() => {
    setActivePlugins(null);
    vi.unstubAllGlobals();
  });

  it("provides GIT_HOST, whose diff opens in the lower pane, once per change", async () => {
    await start();
    const host = TestBed.inject(GIT_HOST);
    const ref = { kind: "worktree" as const, path: "src/a.ts", staged: false };
    host.openDiff?.("w1", ref);
    const first = pendingRightPanelRequest();
    expect(first?.id).toBe("git.diff");
    expect(first?.data).toEqual({ diff: ref, workspaceId: "w1" });
    expect(first?.instance).toMatchObject({ title: "a.ts", tooltip: "src/a.ts", side: "down" });
    host.openDiff?.("w1", ref);
    expect(pendingRightPanelRequest()?.instance?.key).toBe(first?.instance?.key);
  });

  it("opens a file only while the application can", async () => {
    const open = vi.fn();
    const available = signal(false);
    await start(() => (available() ? open : undefined));
    const host = TestBed.inject(GIT_HOST);
    expect(host.openFile).toBeUndefined();
    available.set(true);
    host.openFile?.("src/a.ts");
    expect(open).toHaveBeenCalledWith("src/a.ts");
  });

  it("draws no file control in an application that gives no opener", async () => {
    await start();
    expect(TestBed.inject(GIT_HOST).openFile).toBeUndefined();
  });

  it("isolates a new session before any git screen is opened, and not while the plugin is off", async () => {
    const answers: Record<string, unknown> = {
      config: { autoIsolate: true, autoBaseline: "current", worktreesHome: "/repo/.trees", redactDiff: true },
      status: { isRepo: true },
      worktrees: { root: "/repo", worktrees: [{ path: "/repo", branch: "main", main: true, current: true }] },
      "worktree-add": { ok: true, path: "/repo/.trees/s-1" },
    };
    const send = vi.fn(async (url: string) => new Response(JSON.stringify(answers[url.split("/git/")[1].split("?")[0]])));
    vi.stubGlobal("fetch", send);
    await start();
    expect(await currentNewSessionTarget()?.("w1")).toBe("new:/repo/.trees/s-1");
    send.mockClear();
    setActivePlugins(["files"]);
    expect(await currentNewSessionTarget()?.("w1")).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  describe("texts", () => {
    it("are there with the first catalogue, in the language the application starts in", async () => {
      const translate = await start();
      await firstValueFrom(translate.use("pt"));
      expect(translate.instant("harness.git.panel.label")).toBe(pt.harness.git.panel.label);
      expect(translate.instant("harness.chat.send")).toBe("Enviar");
    });

    it("never stop the catalogue of the application from being asked, and are written once per load", async () => {
      const answers: Record<string, Subject<TranslationObject>> = {};
      const asked = vi.fn((lang: string) => (answers[lang] = new Subject<TranslationObject>()));
      load = asked;
      const translate = await start();
      const changes = vi.fn();
      translate.onTranslationChange.subscribe(changes);
      const used = firstValueFrom(translate.use("pt"));
      expect(asked).toHaveBeenCalledWith("pt");
      expect(changes).not.toHaveBeenCalled();
      answers["pt"].next(CATALOGS["pt"]);
      answers["pt"].complete();
      await used;
      // The load, and the texts of the plugin.
      expect(changes).toHaveBeenCalledTimes(2);
      expect(translate.instant("harness.git.panel.label")).toBe(pt.harness.git.panel.label);
    });

    it("say the same things in both languages", () => {
      const keys = (value: object, path = ""): string[] =>
        Object.entries(value).flatMap(([key, child]) =>
          typeof child === "object" ? keys(child, `${path}${key}.`) : [`${path}${key}`]
        );
      expect(keys(pt).sort()).toEqual(keys(en).sort());
    });
  });
});
