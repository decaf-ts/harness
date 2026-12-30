/**
 * @module harness-browser/backend/config
 * @description Backend limits and folders of the browser plugin, read from the environment.
 */
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { LoggedEnvironment } from "@decaf-ts/logging";
import { BROWSER_MAX_TABS, SCREENCAST_GRACE_MS } from "../shared/constants.js";
import { BrowserError } from "../shared/errors.js";

/** Resolved backend configuration of the browser plugin. */
export interface IBrowserConfig {
  /** Folder of the plugin output files; `BrowserSettings.outputDir` must stay inside it. */
  readonly dataDir: string;
  /** Root folder of the downloaded browser builds. */
  readonly externalsDir: string;
  /** Comma-separated loopback authorities the viewer may open. */
  readonly allowedLoopback: string;
  /** Most browser tabs the server keeps; past it the least recently used one is closed. */
  readonly maxViews: number;
  /** Time an owned page survives without a viewer, in ms. */
  readonly graceMs: number;
  /** Explicit browser executable, or an empty string. */
  readonly executablePath: string;
  /** Longest duration of one install job, in ms. */
  readonly installTimeoutMs: number;
  /** Largest size an install may reach on disk, in bytes. */
  readonly installMaxBytes: number;
}

// The unpacked build plus the headless shell the CLI installs with it take about 730 MB on linux x64.
const DEFAULTS: IBrowserConfig = {
  dataDir: "",
  externalsDir: "",
  allowedLoopback: "",
  maxViews: BROWSER_MAX_TABS,
  graceMs: SCREENCAST_GRACE_MS,
  executablePath: "",
  installTimeoutMs: 600_000,
  installMaxBytes: 1_073_741_824,
};

/**
 * @description Accumulated `browser` environment group.
 * @summary Declares the `BROWSER__*` variables and their defaults to the harness environment.
 * Use {@link resolveBrowserConfig} to read values with the folders resolved.
 * @const BrowserEnvironment
 * @category Plugins
 */
export const BrowserEnvironment = LoggedEnvironment.accumulate<{ browser: IBrowserConfig }>({
  browser: { ...DEFAULTS },
});

function expandHome(value: string, home: string): string {
  const expanded = value === "~" ? home : /^~[\\/]/.test(value) ? join(home, value.slice(2)) : value;
  return isAbsolute(expanded) ? expanded : resolve(expanded);
}

function text(value: string | undefined, fallback: string): string {
  return value === undefined || value.trim() === "" ? fallback : value.trim();
}

function positive(value: string | undefined, fallback: number): number {
  const parsed = Number(text(value, ""));
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * @description Resolve the browser backend configuration.
 * @summary Folders default to `browser` and `externals` inside the harness home
 * given by the host (`ctx.harnessHome`); with neither that folder nor
 * `BROWSER__DATA_DIR`/`BROWSER__EXTERNALS_DIR` set they never fall back to the
 * current folder. An invalid number falls back to its default.
 * @param {NodeJS.ProcessEnv} [env=process.env] - environment to read.
 * @param {string} [home] - user home folder.
 * @param {string} [harnessHome] - global harness folder given by the host (`ctx.harnessHome`).
 * @returns {IBrowserConfig} resolved configuration.
 * @function resolveBrowserConfig
 */
export function resolveBrowserConfig(env: NodeJS.ProcessEnv = process.env, home: string = homedir(), harnessHome?: string): IBrowserConfig {
  const homeRoot = typeof harnessHome === "string" && harnessHome.trim()
    ? expandHome(harnessHome.trim(), home)
    : "";
  const dataRaw = text(env["BROWSER__DATA_DIR"], homeRoot ? join(homeRoot, "browser") : "");
  const externalsRaw = text(env["BROWSER__EXTERNALS_DIR"], homeRoot ? join(homeRoot, "externals") : "");
  if (!dataRaw || !externalsRaw) {
    throw new BrowserError(
      "The browser folders need the harness home given by the host",
      "BrowserError",
      500
    );
  }
  const executablePath = text(env["BROWSER__EXECUTABLE_PATH"], DEFAULTS.executablePath);
  return {
    dataDir: expandHome(dataRaw, home),
    externalsDir: expandHome(externalsRaw, home),
    allowedLoopback: text(env["BROWSER__ALLOWED_LOOPBACK"], DEFAULTS.allowedLoopback),
    maxViews: positive(env["BROWSER__MAX_VIEWS"], DEFAULTS.maxViews),
    graceMs: positive(env["BROWSER__GRACE_MS"], DEFAULTS.graceMs),
    executablePath,
    installTimeoutMs: positive(env["BROWSER__INSTALL_TIMEOUT_MS"], DEFAULTS.installTimeoutMs),
    installMaxBytes: positive(env["BROWSER__INSTALL_MAX_BYTES"], DEFAULTS.installMaxBytes),
  };
}
