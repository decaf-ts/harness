/**
 * @module harness-browser/backend/platform
 * @description Every rule of the browser plugin that depends on the operating system.
 * @summary Pure functions over an explicit platform, architecture, environment and home folder,
 * so one host can test all of them. Paths are joined with the separator of the platform asked
 * for, never the one of the host. No other module branches on the platform.
 */
import { posix, win32 } from "node:path";
import type { BrowserChromeSource, IBrowserInstallDownload } from "../shared/protocol.js";

/** Browser version of the `playwright-core` registry this plugin is pinned to. */
export const CHROMIUM_VERSION = "158.0.8127.18";
/** File Playwright writes in a build folder once the build is complete. */
export const INSTALLATION_MARKER = "INSTALLATION_COMPLETE";
/** Playwright CLI as a user types it from the harness folder. */
export const PLAYWRIGHT_CLI = "node_modules/playwright-core/cli.js";

const DOWNLOAD_BASE = "https://cdn.playwright.dev/builds/cft";

/**
 * Families of the Chrome discovery, in the order they are tried. This constant and the table in
 * the spec section "Chrome discovery" are the only homes of the order.
 */
export const CHROME_DISCOVERY_ORDER = [
  "exec-path",
  "externals",
  "configured",
  "env",
  "google-chrome",
  "chromium",
  "microsoft-edge",
  "playwright-cache",
] as const;

/** One family of {@link CHROME_DISCOVERY_ORDER}. */
export type ChromeFamily = (typeof CHROME_DISCOVERY_ORDER)[number];

type SystemFamily = "google-chrome" | "chromium" | "microsoft-edge";

/** Host facts the platform rules are computed from. */
export interface IPlatformInput {
  readonly platform: string;
  /** Raw or normalized architecture. */
  readonly arch: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homedir: string;
}

/** Input of {@link chromeCandidates}. */
export interface IDiscoveryInput extends IPlatformInput {
  /** `BROWSER__EXECUTABLE_PATH`. */
  readonly executablePath?: string;
  /** `BrowserSettings.chromePath`. */
  readonly chromePath?: string;
  readonly externalsDir: string;
}

/** Folder reads needed to list the installed builds. */
export interface IDiscoveryFs {
  /** Names inside a folder; empty when it does not exist. */
  list(directory: string): readonly string[];
  exists(path: string): boolean;
}

/** One place where a browser may be. */
export interface IChromeCandidate {
  readonly source: BrowserChromeSource;
  readonly family: ChromeFamily;
  /** What is reported to the user: a path, or the name of a key that is not set. */
  readonly candidate: string;
  /** Executable to check; absent when there is nothing to check. */
  readonly path?: string;
  /** Known outcome of a candidate without a path. */
  readonly outcome?: "unset" | "missing";
}

/** Chrome for Testing build of one platform. */
export interface IChromeBuild {
  /** Path segments of the executable inside a `chromium-<revision>` folder. */
  readonly executable: readonly string[];
  /** Download address of the portable archive. */
  readonly url: string;
}

const MAC_EXECUTABLE = ["Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"];

const BUILDS: Readonly<Record<string, { readonly archive: string; readonly executable: readonly string[] }>> = {
  "linux-x64": { archive: "linux64/chrome-linux64.zip", executable: ["chrome-linux64", "chrome"] },
  "linux-arm64": { archive: "linux-arm64/chrome-linux-arm64.zip", executable: ["chrome-linux-arm64", "chrome"] },
  "darwin-x64": { archive: "mac-x64/chrome-mac-x64.zip", executable: ["chrome-mac-x64", ...MAC_EXECUTABLE] },
  "darwin-arm64": { archive: "mac-arm64/chrome-mac-arm64.zip", executable: ["chrome-mac-arm64", ...MAC_EXECUTABLE] },
  "win32-x64": { archive: "win64/chrome-win64.zip", executable: ["chrome-win64", "chrome.exe"] },
};

const LINUX_FAMILIES: Readonly<Record<SystemFamily, { names: string[]; paths: string[]; flatpak: string }>> = {
  "google-chrome": {
    names: ["google-chrome", "google-chrome-stable", "google-chrome-beta"],
    paths: ["/opt/google/chrome/chrome"],
    flatpak: "com.google.Chrome",
  },
  chromium: {
    names: ["chromium", "chromium-browser"],
    paths: ["/snap/bin/chromium"],
    flatpak: "org.chromium.Chromium",
  },
  "microsoft-edge": {
    names: ["microsoft-edge", "microsoft-edge-stable"],
    paths: ["/opt/microsoft/msedge/msedge"],
    flatpak: "com.microsoft.Edge",
  },
};

const DARWIN_BUNDLES: Readonly<Record<SystemFamily, readonly string[]>> = {
  "google-chrome": ["Google Chrome", "Google Chrome Canary"],
  chromium: ["Chromium"],
  "microsoft-edge": ["Microsoft Edge"],
};

const WIN32_PATHS: Readonly<Record<SystemFamily, string>> = {
  "google-chrome": "Google\\Chrome\\Application\\chrome.exe",
  chromium: "Chromium\\Application\\chrome.exe",
  "microsoft-edge": "Microsoft\\Edge\\Application\\msedge.exe",
};

/** Path functions of a platform. */
export function pathOf(platform: string): typeof posix {
  return platform === "win32" ? win32 : posix;
}

/**
 * @description Name an architecture the way the build table does.
 * @param {string} arch - architecture as the runtime or the system reports it.
 * @returns {string} `x64`, `arm64`, or the input when it is neither.
 * @function normalizeArch
 */
export function normalizeArch(arch: string): string {
  if (/^(x64|x86_64|amd64)$/i.test(arch)) return "x64";
  if (/^(arm64|aarch64)$/i.test(arch)) return "arm64";
  return arch;
}

/** Environment lookup; Windows variable names have no case. */
function envOf(input: IPlatformInput, name: string): string | undefined {
  const direct = input.env[name];
  const value =
    direct === undefined && input.platform === "win32"
      ? Object.entries(input.env).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]
      : direct;
  return value === undefined || value.trim() === "" ? undefined : value.trim();
}

/**
 * @description Chrome for Testing build of a platform and architecture.
 * @param {string} platform - Node platform name.
 * @param {string} arch - raw or normalized architecture.
 * @returns {IChromeBuild | undefined} the build, or undefined when none is published.
 * @function chromeBuild
 */
export function chromeBuild(platform: string, arch: string): IChromeBuild | undefined {
  const build = BUILDS[`${platform}-${normalizeArch(arch)}`];
  return build === undefined
    ? undefined
    : { executable: build.executable, url: `${DOWNLOAD_BASE}/${CHROMIUM_VERSION}/${build.archive}` };
}

/**
 * @description Folder one downloaded browser version lives in.
 * @param {string} externalsDir - root of the downloaded builds.
 * @param {string} platform - Node platform name.
 * @param {string} arch - raw or normalized architecture.
 * @param {string} [version] - browser version; omit it for the folder holding every version.
 * @returns {string} `<externals>/chromium/<platform>-<arch>[/<version>]`.
 * @function externalsBuildDir
 */
export function externalsBuildDir(externalsDir: string, platform: string, arch: string, version?: string): string {
  const base = pathOf(platform).join(externalsDir, "chromium", `${platform}-${normalizeArch(arch)}`);
  return version === undefined ? base : pathOf(platform).join(base, version);
}

/** Orders dotted numbers from the newest to the oldest. */
function newestFirst(left: string, right: string): number {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (b[index] ?? 0) - (a[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * @description Executables of the complete Playwright builds inside a folder, newest revision first.
 * @param {string} root - folder holding `chromium-<revision>` folders.
 * @param {string} platform - Node platform name.
 * @param {string} arch - raw or normalized architecture.
 * @param {IDiscoveryFs} fs - folder reads.
 * @returns {string[]} executable paths.
 * @function installedBuilds
 */
export function installedBuilds(root: string, platform: string, arch: string, fs: IDiscoveryFs): string[] {
  const build = chromeBuild(platform, arch);
  if (build === undefined) return [];
  const { join } = pathOf(platform);
  return fs
    .list(root)
    .flatMap((name) => /^chromium-(\d+)$/.exec(name)?.[1] ?? [])
    .sort(newestFirst)
    .map((revision) => join(root, `chromium-${revision}`))
    .filter((directory) => fs.exists(join(directory, INSTALLATION_MARKER)))
    .map((directory) => join(directory, ...build.executable));
}

/**
 * @description Folder where Playwright keeps the browsers it downloads.
 * @param {IPlatformInput} input - host facts.
 * @returns {string} cache folder.
 * @function playwrightCacheRoot
 */
export function playwrightCacheRoot(input: IPlatformInput): string {
  const { join } = pathOf(input.platform);
  const configured = envOf(input, "PLAYWRIGHT_BROWSERS_PATH");
  if (configured !== undefined && configured !== "0") return configured;
  if (input.platform === "win32") {
    return join(envOf(input, "LOCALAPPDATA") ?? join(input.homedir, "AppData", "Local"), "ms-playwright");
  }
  if (input.platform === "darwin") return join(input.homedir, "Library", "Caches", "ms-playwright");
  return join(envOf(input, "XDG_CACHE_HOME") ?? join(input.homedir, ".cache"), "ms-playwright");
}

/**
 * @description Paths where an installed browser of one family may be.
 * @param {SystemFamily} family - browser family.
 * @param {IPlatformInput} input - host facts.
 * @returns {string[]} absolute paths, in the order they are tried.
 * @function systemPaths
 */
export function systemPaths(family: SystemFamily, input: IPlatformInput): string[] {
  const { join } = pathOf(input.platform);
  if (input.platform === "win32") {
    return ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
      .flatMap((name) => envOf(input, name) ?? [])
      .map((root) => join(root, WIN32_PATHS[family]));
  }
  if (input.platform === "darwin") {
    return DARWIN_BUNDLES[family].flatMap((bundle) =>
      ["/Applications", join(input.homedir, "Applications")].map((root) =>
        join(root, `${bundle}.app`, "Contents", "MacOS", bundle)
      )
    );
  }
  const { names, paths, flatpak } = LINUX_FAMILIES[family];
  const folders = [
    ...(envOf(input, "PATH") ?? "").split(":").filter((folder) => folder.startsWith("/")),
    "/usr/bin",
    "/usr/local/bin",
  ];
  return [
    ...names.flatMap((name) => folders.map((folder) => join(folder, name))),
    ...paths,
    join("/var/lib/flatpak/exports/bin", flatpak),
    join(input.homedir, ".local/share/flatpak/exports/bin", flatpak),
  ];
}

function keyed(
  source: BrowserChromeSource,
  family: ChromeFamily,
  key: string,
  value: string | undefined
): IChromeCandidate {
  const path = value?.trim();
  return path === undefined || path === ""
    ? { source, family, candidate: key, outcome: "unset" }
    : { source, family, candidate: path, path };
}

function listed(
  source: BrowserChromeSource,
  family: ChromeFamily,
  root: string,
  paths: readonly string[]
): IChromeCandidate[] {
  return paths.length === 0
    ? [{ source, family, candidate: root, outcome: "missing" }]
    : paths.map((path) => ({ source, family, candidate: path, path }));
}

function familyCandidates(family: ChromeFamily, input: IDiscoveryInput, fs: IDiscoveryFs): IChromeCandidate[] {
  switch (family) {
    case "exec-path":
      return [keyed("exec-path", family, "BROWSER__EXECUTABLE_PATH", input.executablePath)];
    case "externals": {
      const root = externalsBuildDir(input.externalsDir, input.platform, input.arch);
      const versions = fs
        .list(root)
        .filter((name) => /^\d+(\.\d+)*$/.test(name))
        .sort(newestFirst);
      const builds = versions.flatMap((version) =>
        installedBuilds(pathOf(input.platform).join(root, version), input.platform, input.arch, fs)
      );
      return listed("externals", family, input.externalsDir, builds);
    }
    case "configured":
      return [keyed("configured", family, "chromePath", input.chromePath)];
    case "env":
      return [keyed("env", family, "CHROME_PATH", envOf(input, "CHROME_PATH"))];
    case "playwright-cache": {
      const root = playwrightCacheRoot(input);
      return listed("playwright-cache", family, root, installedBuilds(root, input.platform, input.arch, fs));
    }
    default:
      return systemPaths(family, input).map((path) => ({ source: "system", family, candidate: path, path }));
  }
}

/**
 * @description Every place a browser may be on this host, in {@link CHROME_DISCOVERY_ORDER}.
 * @summary A path produced twice is kept at its first position only.
 * @param {IDiscoveryInput} input - host facts, settings and folders.
 * @param {IDiscoveryFs} fs - folder reads used to list the installed builds.
 * @returns {IChromeCandidate[]} candidates in the order they must be tried.
 * @function chromeCandidates
 */
export function chromeCandidates(input: IDiscoveryInput, fs: IDiscoveryFs): IChromeCandidate[] {
  const seen = new Set<string>();
  return CHROME_DISCOVERY_ORDER.flatMap((family) => familyCandidates(family, input, fs)).filter((entry) => {
    if (entry.path === undefined) return true;
    if (seen.has(entry.path)) return false;
    seen.add(entry.path);
    return true;
  });
}

/**
 * @description Commands a user can run to install a browser by hand.
 * @param {string} platform - Node platform name.
 * @returns {string[]} commands; the package-manager ones are suggestions that vary by release.
 * @function manualInstallCommands
 */
export function manualInstallCommands(platform: string): string[] {
  const playwright = `node ${PLAYWRIGHT_CLI} install chromium`;
  if (platform === "win32") {
    return [playwright, "winget install --id Google.Chrome", "choco install googlechrome"];
  }
  if (platform === "darwin") {
    return [playwright, "brew install --cask google-chrome", "brew install --cask chromium"];
  }
  return [
    playwright,
    "sudo apt-get install -y chromium",
    "sudo dnf install -y chromium",
    "sudo pacman -S --needed chromium",
  ];
}

/** Explanation shown next to the manual commands. */
export const INSTALL_NOTE =
  "Download the browser from the panel, run one of the commands on the server, or point BROWSER__EXECUTABLE_PATH to an installed Chrome, Chromium or Edge.";

/**
 * @description Facts of the build the in-app installer downloads.
 * @param {string} platform - Node platform name.
 * @param {string} arch - raw or normalized architecture.
 * @param {number} maxBytes - size limit of the install.
 * @returns {IBrowserInstallDownload | undefined} download facts, or undefined on an unsupported platform.
 * @function installDownload
 */
export function installDownload(platform: string, arch: string, maxBytes: number): IBrowserInstallDownload | undefined {
  const build = chromeBuild(platform, arch);
  return build === undefined
    ? undefined
    : { browser: "Chrome for Testing", version: CHROMIUM_VERSION, url: build.url, maxBytes };
}

/** How the Linux libraries of Chromium are installed on one distribution. */
export interface ILinuxDepsPlan {
  readonly manager: "apt" | "dnf" | "pacman" | "playwright";
  /** Program and arguments to run as root. */
  readonly argv: readonly string[];
  /** The privileged command the server runs, as shown to the user. */
  readonly command: string;
  /** The command the user can run in a terminal instead. */
  readonly manualCommand: string;
}

// Unverified package names: they come from the distributions' own Chromium packages.
const DNF_PACKAGES = [
  "nss",
  "nspr",
  "atk",
  "at-spi2-atk",
  "at-spi2-core",
  "cups-libs",
  "libdrm",
  "libxkbcommon",
  "libXcomposite",
  "libXdamage",
  "libXfixes",
  "libXrandr",
  "mesa-libgbm",
  "pango",
  "cairo",
  "alsa-lib",
];
const PACMAN_PACKAGES = [
  "nss",
  "nspr",
  "at-spi2-core",
  "libcups",
  "libdrm",
  "libxkbcommon",
  "libxcomposite",
  "libxdamage",
  "libxfixes",
  "libxrandr",
  "mesa",
  "pango",
  "cairo",
  "alsa-lib",
];

const shown = (argv: readonly string[]): string =>
  argv.map((part) => (/^[\w@%+=:,./-]+$/.test(part) ? part : `'${part.replace(/'/g, "'\\''")}'`)).join(" ");

/**
 * @description Command that installs the system libraries Chromium needs on Linux.
 * @param {string | undefined} osRelease - contents of `/etc/os-release`.
 * @param {string} [node="node"] - Node executable; absolute when the command is run as root.
 * @param {string} [cli] - Playwright CLI; absolute when the command is run as root.
 * @returns {ILinuxDepsPlan} the plan of the distribution family, or Playwright's own when unknown.
 * @function linuxDepsPlan
 */
export function linuxDepsPlan(
  osRelease: string | undefined,
  node: string = "node",
  cli: string = PLAYWRIGHT_CLI
): ILinuxDepsPlan {
  const field = (name: string): string =>
    new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease ?? "")?.[1]?.toLowerCase() ?? "";
  const families = `${field("ID")} ${field("ID_LIKE")}`.split(/\s+/);
  const has = (...names: string[]): boolean => names.some((name) => families.includes(name));
  const plan = (manager: ILinuxDepsPlan["manager"], argv: string[]): ILinuxDepsPlan => ({
    manager,
    argv,
    command: `pkexec ${shown(argv)}`,
    manualCommand: `sudo ${shown(argv)}`,
  });
  if (has("fedora", "rhel", "centos")) return plan("dnf", ["dnf", "install", "-y", ...DNF_PACKAGES]);
  if (has("arch")) return plan("pacman", ["pacman", "-S", "--needed", "--noconfirm", ...PACMAN_PACKAGES]);
  return plan(has("debian", "ubuntu") ? "apt" : "playwright", [node, cli, "install-deps", "chromium"]);
}

/**
 * @description Whether the host can show a browser window.
 * @param {string} platform - Node platform name.
 * @param {object} env - process environment.
 * @returns {boolean} false only on Linux without an X or Wayland display.
 * @function hostHasDisplay
 */
export function hostHasDisplay(platform: string, env: Readonly<Record<string, string | undefined>>): boolean {
  return platform !== "linux" || Boolean(env["DISPLAY"]) || Boolean(env["WAYLAND_DISPLAY"]);
}

/** Whether the browser prints its version with `--version`; on Windows that opens a window instead. */
export function answersVersionFlag(platform: string): boolean {
  return platform !== "win32";
}

/** Whether the process output says a shared library is missing (Linux loader message). */
export function missesSharedLibrary(output: string): boolean {
  return /error while loading shared libraries/i.test(output);
}
