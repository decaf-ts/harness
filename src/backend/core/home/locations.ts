/**
 * @module home/locations
 * @description The one place that knows where the global folder of the harness
 * lives: `HARNESS__HOME`, the stored choice file in the OS config folder, the
 * default `~/.decaf-harness` (or `HARNESS__DEFAULT_HOME`), and the protected
 * places derived from them.
 * @summary No other file builds the path of the harness home or reads
 * `HARNESS__HOME` to find it. The guards of the workspace and of the sandbox
 * read {@link harnessHomeProtectedPlaces}, which the owner keeps up to date
 * with the folder in use, the pending one, the earlier folders of the record
 * and the config folder of `home.json`.
 */
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

/** Environment, home and platform overrides used by the owner and its callers. */
export interface HarnessHomeEnvOptions {
  /** Environment read (defaults to `process.env`). */
  readonly env?: NodeJS.ProcessEnv;
  /** User home directory (defaults to `os.homedir()`). */
  readonly homeDir?: string;
  /** Platform for the config folder convention (defaults to `process.platform`). */
  readonly platform?: NodeJS.Platform;
  /** Explicit default folder when neither environment nor stored choice sets one. */
  readonly defaultHome?: string;
  /** Explicit config file (defaults to the OS config convention). */
  readonly configFile?: string;
}

/** Location defaults configured for the running server (desktop app and tests). */
export interface HarnessHomeLocationOptions {
  /** Default folder when neither environment nor stored choice sets one. */
  readonly defaultHome?: string;
  /** Record file kept outside the folder. */
  readonly configFile?: string;
}

let configuredLocation: HarnessHomeLocationOptions = {};

/**
 * @description Configure the default location of the running server
 * @summary The desktop app gives its own default folder and its own record
 * place through this owner, so runtime readers and `GET`/`PUT /harness-home`
 * resolve the same paths the start used. Calling it with no option clears the
 * configured location.
 * @param {HarnessHomeLocationOptions} [options] - default folder and record file.
 * @return {void}
 * @function configureHarnessHomeLocation
 * @category Home
 */
export function configureHarnessHomeLocation(
  options?: HarnessHomeLocationOptions
): void {
  configuredLocation = {
    ...(options?.defaultHome?.trim()
      ? { defaultHome: options.defaultHome.trim() }
      : {}),
    ...(options?.configFile?.trim()
      ? { configFile: options.configFile.trim() }
      : {}),
  };
}

/**
 * Display form of the default global folder, used as the configuration default.
 * @const DEFAULT_HARNESS_HOME
 * @category Home
 */
export const DEFAULT_HARNESS_HOME = "~/.decaf-harness";

/** Fallback folder name inside the OS config base that holds `home.json`. */
const CONFIG_FOLDER_NAME = "decaf-harness";

function envOf(options?: HarnessHomeEnvOptions): NodeJS.ProcessEnv {
  return options?.env ?? process.env;
}

function homeOf(options?: HarnessHomeEnvOptions): string {
  return options?.homeDir ?? homedir();
}

function platformOf(options?: HarnessHomeEnvOptions): NodeJS.Platform {
  return options?.platform ?? process.platform;
}

/**
 * Expand a leading `~` into the given home directory.
 * @param {string} value - configured path.
 * @param {string} home - user home directory.
 * @return {string} expanded path.
 * @function expandHarnessHomePath
 * @category Home
 */
export function expandHarnessHomePath(value: string, home: string): string {
  if (!value) return value;
  if (value === "~") return home;
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return join(home, value.slice(2));
  }
  return value;
}

function absolute(value: string, home: string): string {
  const expanded = expandHarnessHomePath(value.trim(), home);
  return isAbsolute(expanded) ? resolve(expanded) : resolve(expanded);
}

/**
 * @description Default global folder (`~/.decaf-harness`)
 * @summary The order is the explicit start option `defaultHome` (also the
 * location configured by the desktop app), then the `HARNESS__DEFAULT_HOME`
 * environment variable, then `~/.decaf-harness`. `HARNESS__DEFAULT_HOME` only
 * changes the default folder: it never sets the folder read-only and
 * `HARNESS__HOME` still wins over it.
 * @param {HarnessHomeEnvOptions} [options] - environment overrides.
 * @return {string} the absolute default folder.
 * @function defaultHarnessHome
 * @category Home
 */
export function defaultHarnessHome(options?: HarnessHomeEnvOptions): string {
  const configured =
    options?.defaultHome?.trim() ||
    configuredLocation.defaultHome ||
    envOf(options).HARNESS__DEFAULT_HOME?.trim();
  if (configured) return absolute(configured, homeOf(options));
  return join(homeOf(options), ".decaf-harness");
}

/**
 * @description Value of the `HARNESS__HOME` environment variable
 * @param {HarnessHomeEnvOptions} [options] - environment overrides.
 * @return {string|undefined} the trimmed absolute folder, or `undefined` when unset.
 * @function harnessHomeEnv
 * @category Home
 */
export function harnessHomeEnv(
  options?: HarnessHomeEnvOptions
): string | undefined {
  const configured = envOf(options).HARNESS__HOME?.trim();
  if (!configured) return undefined;
  return absolute(configured, homeOf(options));
}

/**
 * @description Config file that keeps the choice outside the folder
 * @summary Uses the OS conventions: `$XDG_CONFIG_HOME/<name>/home.json`
 * (or `~/.config/<name>/home.json`) on POSIX, `%APPDATA%` or
 * `~/AppData/Roaming/<name>/home.json` on Windows and
 * `~/Library/Application Support/<name>/home.json` on macOS. The folder
 * `<name>` is the default folder's name without a leading dot, so a different
 * default folder keeps its own record beside `decaf-harness`: `decaf-harness`
 * for `~/.decaf-harness` and `decaf-harness-dev` for `~/.decaf-harness-dev`.
 * @param {HarnessHomeEnvOptions} [options] - environment, home and platform overrides.
 * @return {string} the absolute config file path.
 * @function harnessHomeConfigFile
 * @category Home
 */
export function harnessHomeConfigFile(
  options?: HarnessHomeEnvOptions
): string {
  const configured = options?.configFile?.trim() || configuredLocation.configFile;
  if (configured) return absolute(configured, homeOf(options));
  const env = envOf(options);
  const home = homeOf(options);
  const platform = platformOf(options);
  let base: string;
  if (platform === "win32") {
    base = env.APPDATA?.trim() || join(home, "AppData", "Roaming");
  } else if (platform === "darwin") {
    base = join(home, "Library", "Application Support");
  } else {
    base = env.XDG_CONFIG_HOME?.trim() || join(home, ".config");
  }
  const name =
    basename(defaultHarnessHome(options)).replace(/^\.+/, "") ||
    CONFIG_FOLDER_NAME;
  return join(base, name, "home.json");
}

/**
 * @description Config folder that holds `home.json`
 * @summary The folder the record lives in; protected as a workspace, from file
 * tools and from confined commands. When the config file was given explicitly
 * this is its parent folder.
 * @param {HarnessHomeEnvOptions} [options] - environment, home and platform overrides.
 * @return {string} the absolute config folder path.
 * @function harnessHomeConfigDir
 * @category Home
 */
export function harnessHomeConfigDir(options?: HarnessHomeEnvOptions): string {
  return dirname(harnessHomeConfigFile(options));
}

/** Active harness home resolved at start by the owner, or `undefined` before start. */
let resolvedHarnessHome: string | undefined;
/** `HARNESS__HOME` of the process when the owner resolved the folder. */
let resolvedEnvAtSet: string | undefined;

/**
 * Recorded protected places of the homes known to the owner (the folder in
 * use, the pending one, the earlier ones of the record and the config folder).
 */
let recordedHomePlaces: string[] = [];

/**
 * @description Set the harness home resolved at start
 * @summary Called once by the home owner with the folder the server must use
 * (the environment variable, the stored choice after its verified copy, or the
 * default). Clearing it also clears the recorded protected places.
 * @param {string|undefined} path - the absolute folder to use, or `undefined` to clear it.
 * @return {void}
 * @function setResolvedHarnessHome
 * @category Core
 */
export function setResolvedHarnessHome(path: string | undefined): void {
  if (path) {
    resolvedHarnessHome = resolve(expandHarnessHomePath(path, homedir()));
    resolvedEnvAtSet = harnessHomeEnv();
  } else {
    resolvedHarnessHome = undefined;
    resolvedEnvAtSet = undefined;
    recordedHomePlaces = [];
  }
}

/**
 * @description Folder resolved at start, when there is one
 * @return {string|undefined} the resolved folder or `undefined`.
 * @function currentResolvedHarnessHome
 * @category Core
 */
export function currentResolvedHarnessHome(): string | undefined {
  return resolvedHarnessHome;
}

/**
 * @description Record the protected home places known to the owner
 * @summary The folder in use, the pending one, the earlier folders of the
 * record and the config folder of `home.json`; the guards read them through
 * {@link harnessHomeProtectedPlaces}.
 * @param {readonly string[]|undefined} places - absolute paths, or `undefined` to clear.
 * @return {void}
 * @function setHarnessHomeProtectedPlaces
 * @category Home
 */
export function setHarnessHomeProtectedPlaces(
  places: readonly string[] | undefined
): void {
  recordedHomePlaces = [];
  for (const place of places ?? []) {
    if (typeof place !== "string" || !place.trim()) continue;
    const absolutePlace = resolve(place);
    if (!recordedHomePlaces.includes(absolutePlace)) {
      recordedHomePlaces.push(absolutePlace);
    }
  }
}

/**
 * @description Protected places of the harness home
 * @summary The default folder, the config folder of `home.json`, the folder
 * resolved at start and every place the owner recorded (folder in use, pending
 * choice, earlier folders of the record). Each stands for all it holds and for
 * every folder that holds it.
 * @param {NodeJS.Platform} [platform] - path flavour; defaults to the current process.
 * @return {string[]} absolute paths without repeats.
 * @function harnessHomeProtectedPlaces
 * @category Home
 */
export function harnessHomeProtectedPlaces(
  platform: NodeJS.Platform = process.platform
): string[] {
  const places: string[] = [];
  const add = (value: string | undefined): void => {
    if (!value) return;
    const absolutePlace = resolve(value);
    if (!places.includes(absolutePlace)) places.push(absolutePlace);
  };
  add(defaultHarnessHome({ platform }));
  add(harnessHomeConfigDir({ platform }));
  add(resolvedHarnessHome);
  add(harnessHomeEnv({ platform }));
  for (const place of recordedHomePlaces) add(place);
  return places;
}

/**
 * @description Resolve the harness home directory
 * @summary Returns the folder resolved at start when the owner set one; else
 * `HARNESS__HOME`, else the default (`HARNESS__DEFAULT_HOME` or
 * `~/.decaf-harness`).
 * @return {string} the absolute harness home path.
 * @function resolveHarnessHome
 * @category Core
 */
export function resolveHarnessHome(): string {
  const iface = harnessHomeEnv();
  // A `HARNESS__HOME` set or changed after the resolution wins; one that was
  // already there when the owner resolved the folder keeps the resolved choice.
  if (iface && iface !== resolvedEnvAtSet) return iface;
  if (resolvedHarnessHome) return resolvedHarnessHome;
  return iface ?? resolve(defaultHarnessHome());
}
