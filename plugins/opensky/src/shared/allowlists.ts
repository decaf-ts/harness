/**
 * @description Allowlisted desktop folder names.
 * @summary The only folder names the `open` action may launch, ported from
 * OpenSky's allowlist.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_FOLDERS = [
  "desktop",
  "downloads",
  "documents",
  "pictures",
  "videos",
] as const;

/**
 * @description Union of the allowlisted desktop folder names.
 * @typedef {"desktop"|"downloads"|"documents"|"pictures"|"videos"} DesktopFolderName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopFolderName = (typeof DESKTOP_FOLDERS)[number];

/**
 * @description Platform launch targets for a desktop program.
 * @summary Holds the macOS application name and the non-macOS launch target
 * used when opening an allowlisted program.
 * @interface DesktopProgramEntry
 * @property {string} darwin - macOS application name.
 * @property {string} other - launch target used on non-macOS platforms.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopProgramEntry {
  darwin: string;
  other: string;
}

/**
 * @description Allowlisted desktop programs and their platform launch targets.
 * @summary Maps normalized program names to the macOS application name and the
 * non-macOS launch target. Ported from OpenSky's allowlist.
 * @constant
 * @type {Readonly<Record<string, DesktopProgramEntry>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_PROGRAMS: Readonly<Record<string, DesktopProgramEntry>> = {
  calendar: { darwin: "Calendar", other: "outlookcal:" },
  mail: { darwin: "Mail", other: "mailto:" },
  calculator: { darwin: "Calculator", other: "calc.exe" },
  notes: { darwin: "Notes", other: "notepad.exe" },
  files: { darwin: "Finder", other: "explorer.exe" },
  browser: { darwin: "Safari", other: "https://www.google.com" },
  settings: { darwin: "System Settings", other: "ms-settings:" },
  music: { darwin: "Music", other: "spotify:" },
  camera: { darwin: "Photo Booth", other: "microsoft.windows.camera:" },
  spotify: { darwin: "Spotify", other: "spotify:" },
  chrome: { darwin: "Google Chrome", other: "chrome" },
  slack: { darwin: "Slack", other: "slack:" },
  discord: { darwin: "Discord", other: "discord:" },
  textedit: { darwin: "TextEdit", other: "notepad.exe" },
  notepad: { darwin: "TextEdit", other: "notepad.exe" },
};

/**
 * @description Additional desktop apps allowlisted on Windows.
 * @summary Names merged into {@link desktopAppNames} when the platform is
 * `win32`.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_WINDOWS_APPS = [
  "chrome",
  "edge",
  "word",
  "excel",
  "vscode",
  "whatsapp",
  "teams",
] as const;

/**
 * @description Spoken-name aliases for allowlisted desktop apps.
 * @summary Maps lowercase alternate app names to their normalized allowlist
 * key.
 * @constant
 * @type {Readonly<Record<string, string>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_APP_ALIASES: Readonly<Record<string, string>> = {
  safari: "browser",
  "web browser": "browser",
  "default browser": "browser",
  "google chrome": "chrome",
  "microsoft edge": "edge",
  "microsoft word": "word",
  "microsoft excel": "excel",
  "microsoft teams": "teams",
  "visual studio code": "vscode",
  "vs code": "vscode",
  finder: "files",
  "file explorer": "files",
  "system settings": "settings",
  "system preferences": "settings",
  "photo booth": "camera",
  "apple music": "music",
};

/**
 * @description Lists the app and folder names allowed for the platform.
 * @summary Returns the keys of {@link DESKTOP_PROGRAMS} plus
 * {@link DESKTOP_FOLDERS}, adding {@link DESKTOP_WINDOWS_APPS} on Windows.
 * @param {string} [platform=process.platform] - platform identifier such as
 * `darwin`, `win32` or `linux`.
 * @returns {string[]} normalized allowlisted app and folder names.
 * @function desktopAppNames
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function desktopAppNames(platform: string = process.platform): string[] {
  const names = [...Object.keys(DESKTOP_PROGRAMS), ...DESKTOP_FOLDERS];
  if (platform === "win32") {
    for (const name of DESKTOP_WINDOWS_APPS) {
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

/**
 * @description Normalizes a spoken or typed app name.
 * @summary Trims, lowercases, collapses whitespace, drops a trailing `.app`
 * suffix and resolves {@link DESKTOP_APP_ALIASES} aliases.
 * @param {string} text - raw app name.
 * @returns {string} normalized allowlist key.
 * @function appName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function appName(text: string): string {
  const name = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\.app$/, "");
  return Object.prototype.hasOwnProperty.call(DESKTOP_APP_ALIASES, name)
    ? DESKTOP_APP_ALIASES[name]
    : name;
}

/**
 * @description Checks whether an app name is on the platform allowlist.
 * @param {string} name - raw or alias app name.
 * @param {string} [platform] - platform identifier passed to
 * {@link desktopAppNames}.
 * @returns {boolean} `true` when the normalized name is allowlisted.
 * @function isAllowedApp
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isAllowedApp(name: string, platform?: string): boolean {
  const normalized = appName(name);
  return desktopAppNames(platform).includes(normalized);
}

/**
 * @description Type guard for allowlisted desktop folder names.
 * @param {string} name - candidate folder name.
 * @returns {boolean} `true` when `name` is a `DesktopFolderName`.
 * @function isFolderName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isFolderName(name: string): name is DesktopFolderName {
  return (DESKTOP_FOLDERS as readonly string[]).includes(name);
}

/**
 * @description Checks whether a normalized name is a known desktop program.
 * @param {string} name - normalized program name.
 * @returns {boolean} `true` when {@link DESKTOP_PROGRAMS} has the key.
 * @function isDesktopProgram
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isDesktopProgram(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(DESKTOP_PROGRAMS, name);
}

/**
 * @description Resolves the launch target for an allowlisted program.
 * @param {string} name - normalized program name.
 * @param {string} [platform=process.platform] - platform identifier; `darwin`
 * selects the macOS application name.
 * @returns {string|undefined} platform launch target, or `undefined` when the
 * program is not allowlisted.
 * @function programLaunchTarget
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function programLaunchTarget(
  name: string,
  platform: string = process.platform
): string | undefined {
  const entry = DESKTOP_PROGRAMS[name];
  if (!entry) return undefined;
  return platform === "darwin" ? entry.darwin : entry.other;
}

/**
 * @description Filters desktop windows to allowlisted applications.
 * @summary When `options.apps` is provided, keeps only windows whose `app`
 * normalizes to one of the listed apps. Windows without a string `app` are
 * dropped in that case; otherwise all windows pass through.
 * @param {Array<{id: string, app?: string, title?: string}>} windows - windows
 * to filter.
 * @param {object} [options] - filtering options.
 * @param {string[]} [options.apps] - allowlisted app names.
 * @param {boolean} [options.includeHidden] - reserved passthrough flag.
 * @returns {Array<{id: string, app?: string, title?: string}>} matching
 * windows.
 * @function allowlistedWindows
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function allowlistedWindows(
  windows: Array<{ id: string; app?: string; title?: string }>,
  options: { apps?: string[]; includeHidden?: boolean } = {}
): Array<{ id: string; app?: string; title?: string }> {
  const allowedApps = options.apps?.map((app) => appName(app));
  return windows.filter((window) => {
    if (allowedApps && allowedApps.length) {
      if (typeof window.app !== "string") return false;
      if (!allowedApps.includes(appName(window.app))) return false;
    }
    return true;
  });
}
