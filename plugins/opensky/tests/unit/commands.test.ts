import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  DESKTOP_APP_ALIASES,
  DESKTOP_FOLDERS,
  DESKTOP_PROGRAMS,
  DESKTOP_WINDOWS_APPS,
  allowlistedWindows,
  appName,
  desktopAppNames,
  isAllowedApp,
  isDesktopProgram,
  isFolderName,
  programLaunchTarget,
} from "../../src/shared/allowlists.js";
import {
  LocalCommands,
  cleanTranscript,
  local,
  navigation,
} from "../../src/shared/commands.js";
import {
  chineseCommands,
  languageCode,
  phraseLanguages,
  phraseRowFor,
  quickCommand,
  settingsCommand,
  spoken,
  spokenStop,
  stopsListening,
  withoutCommandPrefix,
  withoutTrailingPunctuation,
} from "../../src/shared/language.js";
import { shortcut, shortcutKeys } from "../../src/shared/shortcuts.js";

describe("OpenSky allowlists", () => {
  it("normalizes app aliases and strips the .app suffix", () => {
    expect(DESKTOP_FOLDERS).toEqual([
      "desktop",
      "downloads",
      "documents",
      "pictures",
      "videos",
    ]);
    expect(DESKTOP_APP_ALIASES["google chrome"]).toBe("chrome");
    expect(appName("  Google   Chrome  ")).toBe("chrome");
    expect(appName("Google Chrome.app")).toBe("chrome");
    expect(appName("Safari")).toBe("browser");
    expect(appName("File Explorer")).toBe("files");
    expect(appName("Visual Studio Code")).toBe("vscode");
    expect(appName("System Preferences")).toBe("settings");
    expect(Object.keys(DESKTOP_PROGRAMS)).toContain("chrome");
  });

  it("lists platform app names and checks allowed apps", () => {
    const linux = desktopAppNames("linux");
    expect(linux).toEqual(expect.arrayContaining(["chrome", "downloads", "browser"]));
    expect(linux).not.toContain("edge");
    const windows = desktopAppNames("win32");
    for (const name of DESKTOP_WINDOWS_APPS) {
      expect(windows, name).toContain(name);
    }
    expect(isAllowedApp("Google Chrome", "linux")).toBe(true);
    expect(isAllowedApp("downloads", "linux")).toBe(true);
    expect(isAllowedApp("Microsoft Word", "win32")).toBe(true);
    expect(isAllowedApp("word", "linux")).toBe(false);
    expect(isAllowedApp("not-a-real-app", "linux")).toBe(false);
    expect(isFolderName("downloads")).toBe(true);
    expect(isFolderName("chrome")).toBe(false);
    expect(isDesktopProgram("chrome")).toBe(true);
    expect(isDesktopProgram("downloads")).toBe(false);
  });

  it("resolves launch targets per platform and filters window allowlists", () => {
    expect(programLaunchTarget("chrome", "darwin")).toBe("Google Chrome");
    expect(programLaunchTarget("chrome", "linux")).toBe("chrome");
    expect(programLaunchTarget("browser", "darwin")).toBe("Safari");
    expect(programLaunchTarget("browser", "linux")).toBe("https://www.google.com");
    expect(programLaunchTarget("unknown", "linux")).toBeUndefined();

    const windows = [
      { id: "1", app: "Google Chrome", title: "Docs" },
      { id: "2", app: "code", title: "Editor" },
      { id: "3", title: "No app" },
    ];
    expect(allowlistedWindows(windows)).toHaveLength(3);
    expect(allowlistedWindows(windows, { apps: ["chrome"] })).toEqual([
      { id: "1", app: "Google Chrome", title: "Docs" },
    ]);
    expect(allowlistedWindows(windows, { apps: ["chrome", "code"] })).toHaveLength(2);
    expect(allowlistedWindows(windows, { apps: ["safari"] })).toEqual([]);
  });
});

describe("OpenSky local command router", () => {
  it("routes open, type, label, record and click commands", () => {
    expect(local("type hello world")).toEqual({ action: "type", text: "hello world" });
    expect(local("label Review")).toEqual({
      action: "label",
      text: "Review",
      x: 500,
      y: 400,
    });
    expect(local("open chrome")).toEqual({ action: "open", text: "chrome" });
    expect(local("open download folder")).toEqual({ action: "open", text: "downloads" });
    expect(local("open my documents")).toEqual({ action: "open", text: "documents" });
    expect(local("open calculator")).toEqual({ action: "open", text: "calculator" });
    expect(local("open safari")).toEqual({ action: "open", text: "browser" });
    expect(local("open file explorer")).toEqual({ action: "open", text: "files" });
    expect(local("open nonexistent")).toBeUndefined();
    expect(local("open nonexistent app", "auto", "linux")).toBeUndefined();
    expect(local("click")).toEqual({ action: "click" });
    expect(local("record 5 seconds")).toEqual({ action: "record", seconds: 5 });
    expect(local("record 8")).toEqual({ action: "record", seconds: 8 });
    expect(local("hello there")).toBeUndefined();
  });

  it("normalizes press shortcuts and rejects modifier-only chords", () => {
    expect(local("press cmd-l")).toEqual({ action: "press", text: "primary+l" });
    expect(local("press control shift tab")).toEqual({
      action: "press",
      text: "ctrl+shift+tab",
    });
    expect(local("press primary + l")).toEqual({
      action: "press",
      text: "primary+l",
    });
    expect(local("press esc")).toEqual({ action: "press", text: "escape" });
    expect(local("press next")).toEqual({ action: "press", text: "pagedown" });
    expect(local("press prior")).toEqual({ action: "press", text: "pageup" });
    expect(local("press left arrow")).toEqual({ action: "press", text: "left" });
    expect(local("press the up arrow key")).toEqual({ action: "press", text: "up" });
    expect(local("press banana")).toBeUndefined();
  });

  it("routes Chinese commands", () => {
    expect(local("打开 Chrome")).toEqual({ action: "open", text: "chrome" });
    expect(local("按下向左键")).toEqual({ action: "press", text: "left" });
    expect(local("按下向下的键")).toBeUndefined();
    expect(local("按下向右键")).toEqual({ action: "press", text: "right" });
    expect(local("按下上键", "fr")).toBeUndefined();
  });

  it("maps natural shortcuts, scrolls and screenshots", () => {
    expect(local("new tab")).toEqual({ action: "press", text: "primary+t" });
    expect(local("address bar")).toEqual({ action: "press", text: "primary+l" });
    expect(local("go back", "auto", "linux")).toEqual({
      action: "press",
      text: "alt+left",
    });
    expect(local("go back", "auto", "darwin")).toEqual({
      action: "press",
      text: "primary+[",
    });
    expect(local("tab 3")).toEqual({ action: "press", text: "primary+3" });
    expect(local("scroll up")).toEqual({ action: "scroll", dy: -600 });
    expect(local("scroll down 200")).toEqual({ action: "scroll", dy: 200 });
    expect(local("scroll down a little")).toEqual({ action: "scroll", dy: 200 });
    expect(local("right click")).toEqual({ action: "right_click" });
    expect(local("double-click")).toEqual({ action: "double_click" });
    expect(local("screenshot")).toEqual({
      action: "copy_region",
      x: 0,
      y: 0,
      w: 1000,
      h: 1000,
    });
  });

  it("handles spoken prefixes, punctuation and stop phrases", () => {
    expect(spoken("  OpenSky, open chrome.  ")).toBe("open chrome");
    expect(spoken("Hey open sky, scroll down please")).toBe("scroll down");
    expect(spoken("could you click please?")).toBe("click");
    expect(withoutCommandPrefix("please scroll down")).toBe("scroll down");
    expect(withoutTrailingPunctuation("Click Save!!!")).toBe("Click Save");
    expect(withoutTrailingPunctuation("保存。")).toBe("保存");
    expect(spokenStop("Stop")).toBe(true);
    expect(spokenStop("Stop listening")).toBe(true);
    expect(spokenStop("停止")).toBe(true);
    expect(spokenStop("stop now")).toBe(false);
    expect(stopsListening("Stop listening")).toBe(true);
    expect(stopsListening("Stop")).toBe(false);
    expect(settingsCommand("open sky settings")).toBe(true);
    expect(settingsCommand("打开 OpenSky 设置")).toBe(true);
    expect(settingsCommand("hello")).toBe(false);
    expect(chineseCommands("auto")).toBe(true);
    expect(chineseCommands("zh-Hant")).toBe(true);
    expect(chineseCommands("en")).toBe(false);
    expect(languageCode("en")).toBe("en");
    expect(languageCode("pt-BR")).toBe("pt-BR");
    expect(languageCode("xx-bad")).toBe("auto");
    expect(languageCode(undefined)).toBe("auto");
    expect(phraseLanguages()).toContain("en");
    expect(phraseRowFor("en")).toBeDefined();
    expect(phraseRowFor("zh-Hans")).toBe(phraseRowFor("zh"));
    expect(phraseRowFor("unknown")).toBeUndefined();
  });

  it("resolves phrasebook quick commands by language", () => {
    expect(quickCommand("Open calculator")).toEqual({
      action: "open",
      text: "calculator",
    });
    expect(quickCommand("Scroll up")).toEqual({ action: "scroll", dy: -600 });
    expect(quickCommand("Scroll down")).toEqual({ action: "scroll", dy: 600 });
    expect(quickCommand("打开计算器", "zh")).toEqual({
      action: "open",
      text: "calculator",
    });
    expect(quickCommand("打开计算器", "fr")).toBeUndefined();
    expect(quickCommand("nonsense")).toBeUndefined();
    expect(shortcutKeys()).toContain("new tab");
  });

  it("exposes direct shortcut lookups per platform", () => {
    expect(shortcut("new tab")).toEqual({ action: "press", text: "primary+t" });
    expect(shortcut("previous tab")).toEqual({
      action: "press",
      text: "ctrl+shift+tab",
    });
    expect(shortcut("go forward", "linux")).toEqual({
      action: "press",
      text: "alt+right",
    });
    expect(shortcut("switch apps", "darwin")).toEqual({
      action: "press",
      text: "primary+tab",
    });
    expect(shortcut("scroll to the bottom", "darwin")).toEqual({
      action: "press",
      text: "primary+down",
    });
    expect(shortcut("select next word", "linux")).toEqual({
      action: "press",
      text: "ctrl+shift+right",
    });
    expect(shortcut("go to next tab")).toEqual({
      action: "press",
      text: "ctrl+tab",
    });
    expect(shortcut("tab 5")).toEqual({ action: "press", text: "primary+5" });
    expect(shortcut("scroll down a little bit")).toEqual({
      action: "scroll",
      dy: 200,
    });
    expect(shortcut("scroll down more")).toEqual({ action: "scroll", dy: 600 });
    expect(shortcut("scroll up 250")).toEqual({ action: "scroll", dy: -250 });
    expect(shortcut("take a screenshot")).toEqual({
      action: "copy_region",
      x: 0,
      y: 0,
      w: 1000,
      h: 1000,
    });
    expect(shortcut("unknown")).toBeUndefined();
  });

  it("cleans transcripts without breaking workflow trailing with", () => {
    expect(cleanTranscript("Hello!")).toBe("Hello");
    expect(cleanTranscript("Click Save.")).toBe("Click Save");
    expect(cleanTranscript("保存。")).toBe("保存");
    expect(cleanTranscript("run workflow foo with")).toBe("run workflow foo with");
    expect(cleanTranscript("run workflow foo with.")).toBe("run workflow foo with.");
    expect(cleanTranscript("run workflow foo with", "en")).toBe("run workflow foo with");
  });

  it("classifies navigation steps", () => {
    expect(navigation({ action: "scroll", dy: 10 })).toBe(true);
    expect(navigation({ action: "open", text: "chrome" })).toBe(true);
    expect(navigation({ action: "press", text: "primary+t" })).toBe(true);
    expect(navigation({ action: "press", text: "ctrl+shift+tab" })).toBe(true);
    expect(navigation({ action: "press", text: "pageup" })).toBe(true);
    expect(navigation({ action: "press", text: "left" })).toBe(true);
    expect(navigation({ action: "press", text: "tab" })).toBe(false);
    expect(navigation({ action: "click" })).toBe(false);
    expect(navigation(undefined)).toBe(false);
  });
});

describe("OpenSky LocalCommands scroll follow-up window", () => {
  it("allows one follow-up scroll inside fifteen seconds in both directions", () => {
    let now = 1000;
    const commands = new LocalCommands(() => now);
    expect(commands.match("scroll down")).toEqual({ action: "scroll", dy: 600 });
    commands.completed({ action: "scroll", dy: 600 });
    now = 1000 + 14999;
    expect(commands.peek("a little more")).toEqual({ action: "scroll", dy: 200 });
    expect(commands.peek("a bit more")).toEqual({ action: "scroll", dy: 200 });
    expect(commands.peek("scroll a little more")).toEqual({
      action: "scroll",
      dy: 200,
    });

    now = 1000 + 15000;
    expect(commands.peek("a little more")).toBeUndefined();
  });

  it("resets the follow-up window on match, reset and new scrolls", () => {
    let now = 100;
    const commands = new LocalCommands(() => now);
    commands.completed({ action: "scroll", dy: -600 });
    now = 200;
    expect(commands.peek("再滚动一点", "zh")).toEqual({
      action: "scroll",
      dy: -200,
    });
    expect(commands.peek("再滾動一點", "zh")).toEqual({
      action: "scroll",
      dy: -200,
    });
    expect(commands.match("a little more")).toEqual({ action: "scroll", dy: -200 });
    expect(commands.peek("a little more")).toBeUndefined();

    commands.completed({ action: "scroll", dy: 600 });
    commands.reset();
    expect(commands.peek("a little more")).toBeUndefined();
  });

  it("ignores zero scrolls and speech artifacts press next/prior", () => {
    let now = 0;
    const commands = new LocalCommands(() => now);
    commands.completed({ action: "scroll", dy: 0 });
    expect(commands.peek("a little more")).toBeUndefined();
    commands.completed({ action: "scroll", dy: 600 });
    commands.completed({ action: "click" });
    expect(commands.peek("press next")).toBeUndefined();
    expect(commands.peek("press prior")).toBeUndefined();
    expect(commands.peek("press tab")).toEqual({ action: "press", text: "tab" });
    expect(commands.peek("press next")).toBeUndefined();
    now = 20000;
    expect(commands.peek("press tab")).toEqual({ action: "press", text: "tab" });
  });
});
