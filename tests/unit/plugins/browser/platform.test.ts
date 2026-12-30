import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CHROMIUM_VERSION,
  chromeBuild,
  chromeCandidates,
  externalsBuildDir,
  hostHasDisplay,
  type IDiscoveryInput,
  installDownload,
  linuxDepsPlan,
  manualInstallCommands,
  normalizeArch,
  playwrightCacheRoot,
  systemPaths,
} from "../../../../plugins/browser/src/backend/platform";
import { describe, it, expect } from "vitest";

const LINUX = { platform: "linux", arch: "x64", env: { PATH: "/custom/bin:relative" }, homedir: "/home/u" };
const DARWIN = { platform: "darwin", arch: "arm64", env: {}, homedir: "/Users/u" };
const WIN32 = {
  platform: "win32",
  arch: "x64",
  env: {
    PROGRAMFILES: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)",
    LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local",
  },
  homedir: "C:\\Users\\u",
};
const noFiles = { list: () => [], exists: () => false };

function candidatePaths(input: Omit<IDiscoveryInput, "externalsDir">): string[] {
  return chromeCandidates({ ...input, externalsDir: "/ext" }, noFiles)
    .filter((entry) => entry.source === "system")
    .map((entry) => entry.candidate);
}

describe("browser platform rules", () => {
  it("[C49] lists the linux browsers by name in PATH, then fixed and flatpak paths", () => {
    const folders = (name: string) => [`/custom/bin/${name}`, `/usr/bin/${name}`, `/usr/local/bin/${name}`];
    const flatpak = (id: string) => [
      `/var/lib/flatpak/exports/bin/${id}`,
      `/home/u/.local/share/flatpak/exports/bin/${id}`,
    ];
    expect(candidatePaths(LINUX)).toEqual([
      ...folders("google-chrome"),
      ...folders("google-chrome-stable"),
      ...folders("google-chrome-beta"),
      "/opt/google/chrome/chrome",
      ...flatpak("com.google.Chrome"),
      ...folders("chromium"),
      ...folders("chromium-browser"),
      "/snap/bin/chromium",
      ...flatpak("org.chromium.Chromium"),
      ...folders("microsoft-edge"),
      ...folders("microsoft-edge-stable"),
      "/opt/microsoft/msedge/msedge",
      ...flatpak("com.microsoft.Edge"),
    ]);
  });

  it("[C49] tries a path found twice once, at its first position", () => {
    const paths = candidatePaths({ ...LINUX, env: { PATH: "/snap/bin:/usr/bin" } });
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.indexOf("/snap/bin/chromium")).toBeLessThan(paths.indexOf("/usr/bin/chromium"));
  });

  it("[C49] lists the macOS bundles in the system folder, then in the user folder", () => {
    const bundle = (name: string) => [
      `/Applications/${name}.app/Contents/MacOS/${name}`,
      `/Users/u/Applications/${name}.app/Contents/MacOS/${name}`,
    ];
    expect(candidatePaths(DARWIN)).toEqual([
      ...bundle("Google Chrome"),
      ...bundle("Google Chrome Canary"),
      ...bundle("Chromium"),
      ...bundle("Microsoft Edge"),
    ]);
  });

  it("[C49] lists the Windows paths under the three roots and skips an unset one", () => {
    const roots = ["C:\\Program Files", "C:\\Program Files (x86)", "C:\\Users\\u\\AppData\\Local"];
    const under = (tail: string) => roots.map((root) => `${root}\\${tail}`);
    expect(candidatePaths(WIN32)).toEqual([
      ...under("Google\\Chrome\\Application\\chrome.exe"),
      ...under("Chromium\\Application\\chrome.exe"),
      ...under("Microsoft\\Edge\\Application\\msedge.exe"),
    ]);
    expect(systemPaths("chromium", { ...WIN32, env: { ProgramFiles: "D:\\P" } })).toEqual([
      "D:\\P\\Chromium\\Application\\chrome.exe",
    ]);
  });

  it("[C49] resolves the Playwright cache folder of each system", () => {
    expect(playwrightCacheRoot(LINUX)).toBe("/home/u/.cache/ms-playwright");
    expect(playwrightCacheRoot({ ...LINUX, env: { XDG_CACHE_HOME: "/c" } })).toBe("/c/ms-playwright");
    expect(playwrightCacheRoot({ ...LINUX, env: { PLAYWRIGHT_BROWSERS_PATH: "/pw" } })).toBe("/pw");
    expect(playwrightCacheRoot({ ...LINUX, env: { PLAYWRIGHT_BROWSERS_PATH: "0" } })).toBe("/home/u/.cache/ms-playwright");
    expect(playwrightCacheRoot(DARWIN)).toBe("/Users/u/Library/Caches/ms-playwright");
    expect(playwrightCacheRoot(WIN32)).toBe("C:\\Users\\u\\AppData\\Local\\ms-playwright");
  });

  it("[C49] normalizes the architecture and lays the builds out by platform, architecture and version", () => {
    expect(["x64", "amd64", "x86_64", "arm64", "aarch64"].map(normalizeArch)).toEqual([
      "x64",
      "x64",
      "x64",
      "arm64",
      "arm64",
    ]);
    expect(externalsBuildDir("/ext", "linux", "aarch64", "1.2")).toBe("/ext/chromium/linux-arm64/1.2");
    expect(externalsBuildDir("C:\\ext", "win32", "x64", "1.2")).toBe("C:\\ext\\chromium\\win32-x64\\1.2");
  });

  it("[C49] selects the published build of each platform and none for win32 arm64", () => {
    const executable = (platform: string, arch: string) => chromeBuild(platform, arch)?.executable.join("/");
    const mac = "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
    expect(executable("linux", "x64")).toBe("chrome-linux64/chrome");
    expect(executable("linux", "arm64")).toBe("chrome-linux-arm64/chrome");
    expect(executable("darwin", "x64")).toBe(`chrome-mac-x64/${mac}`);
    expect(executable("darwin", "arm64")).toBe(`chrome-mac-arm64/${mac}`);
    expect(executable("win32", "x64")).toBe("chrome-win64/chrome.exe");
    expect(chromeBuild("win32", "arm64")).toBeUndefined();
    expect(installDownload("win32", "arm64", 1)).toBeUndefined();
    expect(installDownload("linux", "x64", 7)).toEqual({
      browser: "Chrome for Testing",
      version: CHROMIUM_VERSION,
      url: "https://cdn.playwright.dev/builds/cft/158.0.8127.18/linux64/chrome-linux64.zip",
      maxBytes: 7,
    });
  });

  it("[C49] is pinned to the browser version of the installed playwright-core", () => {
    const file = join(__dirname, "../../../../node_modules/playwright-core/browsers.json");
    const { browsers } = JSON.parse(readFileSync(file, "utf8")) as { browsers: { name: string; browserVersion: string }[] };
    expect(browsers.find((entry) => entry.name === "chromium")?.browserVersion).toBe(CHROMIUM_VERSION);
  });

  it("[C49] resolves the libraries command from os-release", () => {
    const apt = linuxDepsPlan('NAME="Linux Mint"\nID=linuxmint\nID_LIKE="ubuntu debian"\n');
    expect(apt.manager).toBe("apt");
    expect(apt.command).toBe("pkexec node node_modules/playwright-core/cli.js install-deps chromium");
    expect(apt.manualCommand).toBe("sudo node node_modules/playwright-core/cli.js install-deps chromium");
    const dnf = linuxDepsPlan('ID="rocky"\nID_LIKE="rhel centos fedora"');
    expect(dnf.command).toMatch(/^pkexec dnf install -y nss /);
    const pacman = linuxDepsPlan("ID=arch");
    expect(pacman.command).toMatch(/^pkexec pacman -S --needed --noconfirm nss /);
    expect(linuxDepsPlan("ID=void").manager).toBe("playwright");
    expect(linuxDepsPlan(undefined).argv).toEqual(apt.argv);
    expect(linuxDepsPlan("ID=debian", "/my node/bin/node", "/cli.js").command).toBe(
      "pkexec '/my node/bin/node' /cli.js install-deps chromium"
    );
  });

  it("[C49] lists the manual commands of each system", () => {
    for (const platform of ["linux", "darwin", "win32"]) {
      expect(manualInstallCommands(platform)[0]).toBe("node node_modules/playwright-core/cli.js install chromium");
    }
    expect(manualInstallCommands("linux").join()).toContain("apt-get");
    expect(manualInstallCommands("darwin").join()).toContain("brew");
    expect(manualInstallCommands("win32").join()).toContain("winget");
  });

  it("[C49] needs a display on linux only, and spawns nothing itself", () => {
    expect(hostHasDisplay("linux", {})).toBe(false);
    expect(hostHasDisplay("linux", { WAYLAND_DISPLAY: "wayland-0" })).toBe(true);
    expect(hostHasDisplay("win32", {})).toBe(true);
    const source = readFileSync(join(__dirname, "../../../../plugins/browser/src/backend/platform.ts"), "utf8");
    expect(source).not.toMatch(/child_process|localhost|process\.platform/);
  });
});
