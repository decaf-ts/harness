/**
 * @module harness-open-in-app/backend/discovery
 * @description Machine application discovery over injectable platform probes.
 * @summary `discoverApps` enumerates the editors, terminals and file managers
 * installed on the machine at request time. Linux reads desktop entries from
 * the XDG, flatpak, snap and JetBrains Toolbox directories; macOS enumerates
 * `.app` bundles; Windows enumerates Start Menu shortcuts and `App Paths`
 * entries. Every probe (platform, environment, filesystem, executable lookup,
 * shortcut/registry listing) is injectable so Jest fixtures drive discovery
 * without touching the host machine.
 */
import { access, readdir, readFile, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, isAbsolute, join } from "node:path";
import { discoverLinuxApps, tokenizeDesktopExec } from "./linux.desktop.js";
import { discoverMacApps } from "./macos.apps.js";
import { discoverWindowsApps } from "./windows.apps.js";
import type {
  OpenInAppKind,
} from "../shared/contracts.js";
import { OPEN_IN_APP_KIND_ORDER } from "../shared/contracts.js";

/** Filesystem operations the discovery adapters and icon resolver need. */
export interface DiscoveryFileSystem {
  /** Names of the direct children of a directory; `[]` when absent or unreadable. */
  listDir(path: string): Promise<string[]>;
  /** UTF-8 contents of a file, or `null` when absent or unreadable. */
  readTextFile(path: string): Promise<string | null>;
  /** Raw bytes of a file, or `null` when absent or unreadable. */
  readBytes(path: string): Promise<Uint8Array | null>;
  /** Whether the path names a regular file. */
  isFile(path: string): Promise<boolean>;
  /** Whether the path names a directory. */
  isDirectory(path: string): Promise<boolean>;
}

/** One Windows `App Paths` registry entry. */
export interface WindowsAppPathEntry {
  /** Display name of the application. */
  readonly name: string;
  /** Executable path registered for the application. */
  readonly executable: string;
}

/** Injectable probes driving machine discovery and icon resolution. */
export interface DiscoveryProbes {
  /** Platform to discover for; defaults to `process.platform`. */
  readonly platform?: NodeJS.Platform;
  /** Environment map; defaults to `process.env`. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Home directory; defaults to the OS home directory. */
  readonly homeDir?: string;
  /** Filesystem seam; defaults to the real node filesystem. */
  readonly fs?: DiscoveryFileSystem;
  /** Executable lookup seam (`TryExec`, PATH); defaults to a PATH scan. */
  readonly resolveExecutable?: (name: string) => Promise<string | null>;
  /** Windows `App Paths` listing seam; defaults to the registry query on win32. */
  readonly listAppPaths?: () => Promise<readonly WindowsAppPathEntry[]>;
  /** macOS `.icns` to PNG converter seam; defaults to `sips` when available. */
  readonly convertIcns?: (path: string) => Promise<Uint8Array | null>;
}

/** Probes filled with their defaults. */
export interface ResolvedDiscoveryProbes {
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homeDir: string;
  readonly fs: DiscoveryFileSystem;
  readonly resolveExecutable: (name: string) => Promise<string | null>;
  readonly listAppPaths: () => Promise<readonly WindowsAppPathEntry[]>;
  readonly convertIcns: (path: string) => Promise<Uint8Array | null>;
}

/** Launch data carried from the machine entry; never serialized to clients. */
export type LaunchEntry =
  | {
      readonly kind: "linux-desktop";
      readonly exec: string;
      readonly terminal: boolean;
      readonly desktopPath: string;
      readonly icon: string | null;
    }
  | {
      readonly kind: "macos-bundle";
      readonly bundlePath: string;
    }
  | {
      readonly kind: "windows-exe";
      readonly executable: string;
    };

/** One application discovered from the machine. */
export interface DiscoveredApp {
  /** Server-derived id matching `/^[a-z0-9][a-z0-9._-]{0,127}$/`. */
  readonly id: string;
  /** The application's own display name. */
  readonly name: string;
  /** Classified menu kind. */
  readonly kind: OpenInAppKind;
  /** Resolved own icon file path, or `null` when no icon file exists. */
  readonly iconPath: string | null;
  /** Platform launch data. */
  readonly launch: LaunchEntry;
}

/** Node filesystem probe used by production discovery. */
export const nodeDiscoveryFileSystem: DiscoveryFileSystem = {
  async listDir(path: string): Promise<string[]> {
    try {
      return await readdir(path);
    } catch {
      return [];
    }
  },
  async readTextFile(path: string): Promise<string | null> {
    try {
      return await readFile(path, "utf8");
    } catch {
      return null;
    }
  },
  async readBytes(path: string): Promise<Uint8Array | null> {
    try {
      const data = await readFile(path);
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } catch {
      return null;
    }
  },
  async isFile(path: string): Promise<boolean> {
    try {
      return (await stat(path)).isFile();
    } catch {
      return false;
    }
  },
  async isDirectory(path: string): Promise<boolean> {
    try {
      return (await stat(path)).isDirectory();
    } catch {
      return false;
    }
  },
};

async function defaultResolveExecutable(
  name: string,
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env
): Promise<string | null> {
  if (!name) return null;
  const candidates = (): string[] => {
    if (isAbsolute(name)) return [name];
    const extensions =
      platform === "win32"
        ? (env["PATHEXT"] ?? ".EXE;.CMD;.BAT;.COM")
            .split(";")
            .map((entry) => entry.trim())
            .filter(Boolean)
        : [""];
    const names = extensions.some((ext) =>
      name.toLowerCase().endsWith(ext.toLowerCase())
    )
      ? [name]
      : [name, ...extensions.map((ext) => `${name}${ext.toLowerCase()}`)];
    const dirs = (env["PATH"] ?? "").split(delimiter).filter(Boolean);
    const out: string[] = [];
    for (const dir of dirs) {
      for (const candidate of names) out.push(join(dir, candidate));
    }
    return out;
  };
  for (const candidate of candidates()) {
    try {
      await access(candidate, constants.F_OK);
      return candidate;
    } catch {
      // keep probing
    }
  }
  return null;
}

async function defaultListAppPaths(): Promise<readonly WindowsAppPathEntry[]> {
  if (process.platform !== "win32") return [];
  const { execFile } = await import("node:child_process");
  const keys = [
    "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths",
    "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths",
  ];
  const out: WindowsAppPathEntry[] = [];
  for (const key of keys) {
    const text = await new Promise<string>((resolve) => {
      execFile(
        "reg",
        ["query", key, "/s"],
        { windowsHide: true },
        (error, stdout) => resolve(error ? "" : String(stdout ?? ""))
      );
    });
    if (!text) continue;
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const keyMatch = /App Paths\\([^\\]+)\s*$/i.exec(line);
      if (keyMatch) {
        const executable = keyMatch[1].trim();
        if (executable) {
          out.push({ name: executable.replace(/\.exe$/i, ""), executable });
        }
      }
    }
  }
  return out;
}

async function defaultConvertIcns(path: string): Promise<Uint8Array | null> {
  const { execFile } = await import("node:child_process");
  const { mkdtemp, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "open-in-app-icns-"));
    const target = join(dir, "icon.png");
    const ok = await new Promise<boolean>((resolve) => {
      execFile(
        "sips",
        ["-s", "format", "png", path, "--out", target],
        { windowsHide: true },
        (error) => resolve(!error)
      );
    });
    if (!ok) return null;
    const bytes = await readFile(target);
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } catch {
    return null;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * @description Fill the optional discovery probes with their production defaults
 * @param {DiscoveryProbes} [probes={}] - probe overrides.
 * @return {ResolvedDiscoveryProbes} the complete probe set.
 * @function resolveDiscoveryProbes
 */
export function resolveDiscoveryProbes(
  probes: DiscoveryProbes = {}
): ResolvedDiscoveryProbes {
  const platform = probes.platform ?? process.platform;
  const env = probes.env ?? process.env;
  return {
    platform,
    env,
    homeDir: probes.homeDir ?? homedir(),
    fs: probes.fs ?? nodeDiscoveryFileSystem,
    resolveExecutable:
      probes.resolveExecutable ??
      ((name: string) => defaultResolveExecutable(name, platform, env)),
    listAppPaths: probes.listAppPaths ?? defaultListAppPaths,
    convertIcns: probes.convertIcns ?? defaultConvertIcns,
  };
}

/**
 * @description Normalize a raw machine name into an open-in-app application id
 * @summary Lowercases, replaces every character outside `[a-z0-9._-]` with
 * `-`, trims leading characters that are not alphanumeric and caps the length
 * at 128 so the result always matches `/^[a-z0-9][a-z0-9._-]{0,127}$/`.
 * @param {string} raw - raw identity (desktop-file id, bundle id, name slug).
 * @param {string} [fallback="app"] - fallback when nothing usable remains.
 * @return {string} the sanitized id.
 * @function sanitizeOpenInAppId
 */
export function sanitizeOpenInAppId(raw: string, fallback = "app"): string {
  let id = String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .replace(/-+$/g, "");
  if (!id) id = fallback;
  return id.slice(0, 128);
}

/**
 * @description Order discovered applications in menu order
 * @summary File manager first, then terminals, then editors; each kind sorted
 * by display name (case-insensitive). Duplicate ids keep the first entry.
 * @param {DiscoveredApp[]} apps - discovered applications.
 * @return {DiscoveredApp[]} the ordered, de-duplicated list.
 * @function orderDiscoveredApps
 */
export function orderDiscoveredApps(
  apps: readonly DiscoveredApp[]
): DiscoveredApp[] {
  const seen = new Set<string>();
  const unique: DiscoveredApp[] = [];
  for (const app of apps) {
    if (seen.has(app.id)) continue;
    seen.add(app.id);
    unique.push(app);
  }
  return unique.sort((left, right) => {
    const kindDelta =
      OPEN_IN_APP_KIND_ORDER.indexOf(left.kind) -
      OPEN_IN_APP_KIND_ORDER.indexOf(right.kind);
    if (kindDelta !== 0) return kindDelta;
    const nameDelta = left.name.localeCompare(right.name, "en", {
      sensitivity: "base",
    });
    if (nameDelta !== 0) return nameDelta;
    return left.id.localeCompare(right.id);
  });
}

/**
 * @description Discover the applications installed on the machine
 * @summary Dispatches to the Linux, macOS or Windows adapter for the resolved
 * platform and returns the results in menu order. Unsupported platforms return
 * an empty list.
 * @param {DiscoveryProbes} [probes={}] - platform, environment and filesystem seams.
 * @return {Promise<DiscoveredApp[]>} discovered applications in menu order.
 * @function discoverApps
 */
export async function discoverApps(
  probes: DiscoveryProbes = {}
): Promise<DiscoveredApp[]> {
  const resolved = resolveDiscoveryProbes(probes);
  let apps: DiscoveredApp[] = [];
  if (resolved.platform === "linux") {
    apps = await discoverLinuxApps(resolved);
  } else if (resolved.platform === "darwin") {
    apps = await discoverMacApps(resolved);
  } else if (resolved.platform === "win32") {
    apps = await discoverWindowsApps(resolved);
  }
  return uniqueExecutables(orderDiscoveredApps(apps));
}

/**
 * Program an `Exec=` line starts: skips the `env VAR=value` prefix and, for
 * `flatpak run`, names the flatpak application instead of `flatpak` itself.
 */
function execProgram(exec: string): string {
  const tokens = tokenizeDesktopExec(exec);
  if (/(^|\/)env$/.test(tokens[0] ?? "")) tokens.shift();
  while (tokens[0]?.includes("=")) tokens.shift();
  const [program = "", verb, ...rest] = tokens;
  return /(^|\/)flatpak$/.test(program) && verb === "run"
    ? `flatpak:${rest.find((token) => !token.startsWith("-"))}`
    : program;
}

/** A bare command (`code`) is the same program as a path ending in it. */
function sameProgram(left: string, right: string): boolean {
  if (left === right) return true;
  if (left.includes("/") && right.includes("/")) return false;
  return basename(left) === basename(right);
}

/** Keeps the first Linux entry in menu order for each kind and program. */
function uniqueExecutables(apps: readonly DiscoveredApp[]): DiscoveredApp[] {
  const seen: [OpenInAppKind, string][] = [];
  return apps.filter((app) => {
    if (app.launch.kind !== "linux-desktop") return true;
    const program = execProgram(app.launch.exec);
    if (seen.some(([kind, other]) => kind === app.kind && sameProgram(other, program))) {
      return false;
    }
    seen.push([app.kind, program]);
    return true;
  });
}
