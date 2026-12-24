/**
 * @module tests/unit/plugins/open-with/discovery-macos-windows.test
 * @description macOS bundle and Windows Start Menu/App Paths discovery proofs (C4).
 */
import { discoverApps } from "../../../../plugins/open-with/src/backend/discovery.js";
import { OPEN_WITH_APP_ID_PATTERN } from "../../../../plugins/open-with/src/shared/contracts.js";
import { MemoryFs } from "./support.js";
import { describe, test, expect } from "vitest";

function plist(fields: Record<string, string>): string {
  const entries = Object.entries(fields)
    .map(([key, value]) => `  <key>${key}</key>\n  <string>${value}</string>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n${entries}\n</dict></plist>\n`;
}

function macFs(): MemoryFs {
  const fs = new MemoryFs();
  const bundle = (
    root: string,
    name: string,
    info: Record<string, string>,
    icon?: string
  ): void => {
    const path = `${root}/${name}.app`;
    fs.addFile(`${path}/Contents/Info.plist`, plist(info));
    if (icon) fs.addFile(`${path}/Contents/Resources/${icon}`, new Uint8Array([1, 2, 3]));
  };
  bundle("/Applications", "Visual Studio Code", {
    CFBundleDisplayName: "Visual Studio Code",
    CFBundleIdentifier: "com.microsoft.VSCode",
    LSApplicationCategoryType: "public.app-category.developer-tools",
    CFBundleIconFile: "Code",
  }, "Code.icns");
  bundle("/Applications", "Cursor", {
    CFBundleName: "Cursor",
    CFBundleIdentifier: "com.todesktop.230313mzl4w4u92",
    LSApplicationCategoryType: "public.app-category.developer-tools",
  });
  bundle("/Applications", "Zed", {
    CFBundleName: "Zed",
    CFBundleIdentifier: "dev.zed.Zed",
    LSApplicationCategoryType: "public.app-category.developer-tools",
  });
  bundle("/Applications", "Sublime Text", {
    CFBundleName: "Sublime Text",
    CFBundleIdentifier: "com.sublimetext.4",
    LSApplicationCategoryType: "public.app-category.developer-tools",
  });
  bundle("/Applications", "iTerm2", {
    CFBundleDisplayName: "iTerm2",
    CFBundleIdentifier: "com.googlecode.iterm2",
    LSApplicationCategoryType: "public.app-category.utilities",
  });
  bundle("/Applications", "Acme", {
    CFBundleDisplayName: "Acme",
    CFBundleIdentifier: "com.acme.Acme",
    LSApplicationCategoryType: "public.app-category.developer-tools",
  });
  return fs;
}

function windowsFs(): MemoryFs {
  const fs = new MemoryFs();
  fs.addFile(
    "C:/Users/me/AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Windows Terminal.lnk",
    "Shortcut\r\nTarget=C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe\r\n"
  );
  fs.addFile(
    "C:/ProgramData/Microsoft/Windows/Start Menu/Programs/Acme Editor.lnk",
    "\u0000\u0000Target=C:\\Program Files\\Acme\\acme-editor.exe\u0000\u0000"
  );
  fs.addFile(
    "C:/Users/me/AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Broken Shortcut.lnk",
    "no executable target here"
  );
  return fs;
}

describe("macOS and Windows machine application discovery", () => {
  test("C4 macOS and Windows discovery list installed editors and terminals without an allowlist", async () => {
    const macApps = await discoverApps({
      platform: "darwin",
      env: {},
      homeDir: "/Users/tester",
      fs: macFs(),
    });
    const macNames = macApps.map((app) => app.name);
    for (const name of [
      "Visual Studio Code",
      "Cursor",
      "Zed",
      "Sublime Text",
      "iTerm2",
      "Acme",
    ]) {
      expect(macNames).toContain(name);
    }
    const macByName = new Map(macApps.map((app) => [app.name, app]));
    expect(macByName.get("iTerm2")?.kind).toBe("terminal");
    expect(macByName.get("Acme")?.kind).toBe("editor");
    expect(macByName.get("Visual Studio Code")?.kind).toBe("editor");
    expect(macByName.get("Visual Studio Code")?.iconPath).toBe(
      "/Applications/Visual Studio Code.app/Contents/Resources/Code.icns"
    );
    expect(macByName.get("Not Installed")).toBeUndefined();
    for (const app of macApps) {
      expect(OPEN_WITH_APP_ID_PATTERN.test(app.id)).toBe(true);
    }

    const winApps = await discoverApps({
      platform: "win32",
      env: {
        APPDATA: "C:/Users/me/AppData/Roaming",
        PROGRAMDATA: "C:/ProgramData",
      },
      homeDir: "C:/Users/me",
      fs: windowsFs(),
      listAppPaths: async () => [
        {
          name: "Visual Studio Code",
          executable: "C:\\Program Files\\Microsoft VS Code\\Code.exe",
        },
      ],
    });
    const winNames = winApps.map((app) => app.name);
    expect(winNames).toContain("Windows Terminal");
    expect(winNames).toContain("Acme Editor");
    expect(winNames).toContain("Visual Studio Code");
    expect(winNames).not.toContain("Broken Shortcut");
    const winByName = new Map(winApps.map((app) => [app.name, app]));
    expect(winByName.get("Windows Terminal")?.kind).toBe("terminal");
    expect(winByName.get("Acme Editor")?.kind).toBe("editor");
    expect(winByName.get("Visual Studio Code")?.kind).toBe("editor");
    for (const app of winApps) {
      expect(OPEN_WITH_APP_ID_PATTERN.test(app.id)).toBe(true);
    }
    expect(new Set(winApps.map((app) => app.id)).size).toBe(winApps.length);
  });
});
