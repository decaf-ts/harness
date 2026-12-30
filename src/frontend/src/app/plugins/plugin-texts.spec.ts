import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Model } from "@decaf-ts/decorator-validation";
import { GitPlugin } from "@decaf-ts/harness-git/ui/shell";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import { CommandsPlugin } from "@decaf-ts/harness-commands/ui/shell";
import { ProvidersPlugin } from "@decaf-ts/harness-providers/ui/shell";
import { TerminalPlugin } from "@decaf-ts/harness-terminal/ui/shell";
import { HARNESS_UI_API_BASE, HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "@decaf-ts/harness-workspaces/ui/shell";
import {
  TranslateLoader,
  TranslateService,
  TranslateStore,
  provideTranslateLoader,
  provideTranslateService,
  type TranslationObject,
} from "@ngx-translate/core";
import { type Observable, firstValueFrom, of } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import commandsEn from "../../../../../plugins/commands/src/ui/i18n/en.json";
import commandsPt from "../../../../../plugins/commands/src/ui/i18n/pt.json";
import gitEn from "../../../../../plugins/git/src/ui/i18n/en.json";
import gitPt from "../../../../../plugins/git/src/ui/i18n/pt.json";
import providersEn from "../../../../../plugins/providers/src/ui/i18n/en.json";
import providersPt from "../../../../../plugins/providers/src/ui/i18n/pt.json";
import terminalEn from "../../../../../plugins/terminal/src/ui/i18n/en.json";
import terminalPt from "../../../../../plugins/terminal/src/ui/i18n/pt.json";
import en from "../../assets/i18n/en.json";
import pt from "../../assets/i18n/pt.json";

/** The catalogues of the application, with one terminal text of its own. */
const APP: Record<string, TranslationObject> = {
  en: { ...en, settings: { ...en.settings, terminal: { shell: { label: "Mine" } } } },
  pt,
};

class Loader extends TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return of(APP[lang]);
  }
}

const leaves = (value: object, path = ""): [string, unknown][] =>
  Object.entries(value).flatMap(([key, child]) =>
    child && typeof child === "object" ? leaves(child, `${path}${key}.`) : [[`${path}${key}`, child] as [string, unknown]]
  );

describe("texts of the plugins", () => {
  it("are all there after each language switch, under those of the application", async () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ fallbackLang: "en", loader: provideTranslateLoader(Loader) }),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: HarnessUiApi, useValue: {} },
        {
          provide: WorkspaceService,
          useValue: { workspaces: signal([]), activeSessionId: signal(null), activeWorkspaceId: signal(null) },
        },
        provideHarnessPlugins([new GitPlugin(), new TerminalPlugin(), new ProvidersPlugin()], true),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    for (const [lang, git, terminal, providers] of [
      ["en", gitEn, terminalEn, providersEn],
      ["pt", gitPt, terminalPt, providersPt],
      ["en", gitEn, terminalEn, providersEn],
    ] as const) {
      await firstValueFrom(translate.use(lang));
      const texts = new Map(leaves(TestBed.inject(TranslateStore).getTranslations(lang)));
      for (const [key, value] of [...leaves(git), ...leaves(terminal), ...leaves(providers), ...leaves(APP[lang])]) {
        if (key === "settings.terminal.shell.label" && lang === "en") continue;
        expect(texts.get(key), `${lang} ${key}`).toBe(value);
      }
    }
    expect(translate.instant("settings.terminal.shell.label")).toBe("Mine");
    vi.unstubAllGlobals();
  });

  it("say the same things about the terminal in both languages, and no longer in the application", () => {
    const keys = leaves(terminalEn).map(([key]) => key);
    expect(leaves(terminalPt).map(([key]) => key)).toEqual(keys);
    for (const [key, value] of [...leaves(terminalEn), ...leaves(terminalPt)]) expect(String(value).trim(), key).not.toBe("");
    for (const catalogue of [en, pt]) {
      const own = new Set(leaves(catalogue).map(([key]) => key));
      expect(keys.filter((key) => own.has(key))).toEqual([]);
    }
  });

  it("keeps the texts of the providers in the plugin, in both languages", () => {
    const keys = leaves(providersEn).map(([key]) => key);
    expect(leaves(providersPt).map(([key]) => key)).toEqual(keys);
    expect(keys).toContain(getPluginContributions(ProvidersPlugin, "panel")[0].title);
    for (const catalogue of [en, pt]) {
      const own = new Set(leaves(catalogue).map(([key]) => key));
      expect(keys.filter((key) => own.has(key))).toEqual([]);
    }
  });

  it("keeps the texts of the custom commands in the plugin, in both languages", () => {
    const keys = leaves(commandsEn).map(([key]) => key);
    expect(leaves(commandsPt).map(([key]) => key)).toEqual(keys);
    expect(keys).toEqual(expect.arrayContaining(["settings.menu.commands", "settings.off.about.commands", "settings.commands.scope.global"]));
    for (const catalogue of [en, pt]) {
      const own = new Set(leaves(catalogue).map(([key]) => key));
      expect(keys.filter((key) => own.has(key))).toEqual([]);
    }
  });

  it("every label of the terminal settings is one of its texts", () => {
    const texts = new Set(leaves(terminalEn).map(([key]) => key));
    const model = new (new TerminalPlugin().settings)();
    const ui = Model as unknown as { uiElementOf(model: unknown, field: string): { props?: { label?: string } } | undefined };
    const labels = Object.keys(model)
      .filter((field) => field !== "id")
      .flatMap((field) => ui.uiElementOf(model.constructor, field)?.props?.label ?? []);
    expect(labels).toHaveLength(8);
    expect(labels.filter((label) => !texts.has(label))).toEqual([]);
  });

  it("C16 the pin mark names its values in the syntax the application fills", () => {
    for (const { harness } of [terminalEn, terminalPt]) {
      // The application's parser fills single braces; doubled ones stay on screen.
      expect(harness.workspace.rightPanel.terminal.pinnedFrom).toMatch(/\{name\}.*\{session\}/);
      expect(harness.workspace.rightPanel.terminal.pinnedFrom).not.toContain("{{");
    }
  });
});
