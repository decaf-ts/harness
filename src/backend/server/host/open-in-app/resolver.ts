import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join, sep } from "node:path";
import {
  DIRECTORY_TOKEN,
  PATH_TOKEN,
  OPEN_IN_APP_CATALOG,
  type OpenInAppApp,
  type OpenInAppLocator,
} from "./catalog";

export interface ResolvedOpenInApp {
  readonly id: string;
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly revealArgs?: readonly string[];
}

export interface OpenInAppCatalogOptions {
  readonly platform?: NodeJS.Platform;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly resolveExecutable?: (name: string) => Promise<string | null>;
  readonly isFile?: (path: string) => Promise<boolean>;
  readonly isDirectory?: (path: string) => Promise<boolean>;
}

async function isExecutableCandidate(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export function executableNames(
  name: string,
  platform: NodeJS.Platform,
  env: Readonly<Record<string, string | undefined>>
): string[] {
  if (platform !== "win32") return [name];
  const pathExt = (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const lower = name.toLowerCase();
  if (pathExt.some((ext) => lower.endsWith(ext.toLowerCase()))) return [name];
  return [name, ...pathExt.map((ext) => `${name}${ext.toLowerCase()}`)];
}

export async function resolveExecutableOnPath(
  name: string,
  platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env
): Promise<string | null> {
  if (name.length === 0) return null;
  if (isAbsolute(name)) {
    return (await isExecutableCandidate(name)) ? name : null;
  }
  if (name.includes("/") || name.includes(sep)) {
    const candidate = join(process.cwd(), name);
    return (await isExecutableCandidate(candidate)) ? candidate : null;
  }
  const rawPath = env.PATH ?? "";
  const directories = rawPath.split(delimiter).filter(Boolean);
  for (const directory of directories) {
    for (const candidateName of executableNames(name, platform, env)) {
      const candidate = join(directory, candidateName);
      if (await isExecutableCandidate(candidate)) return candidate;
    }
  }
  return null;
}

async function defaultIsFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function defaultIsDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export function buildLaunchArgs(
  args: readonly string[],
  path: string
): string[] {
  return args.map((arg) =>
    arg
      .replaceAll(PATH_TOKEN, path)
      .replaceAll(DIRECTORY_TOKEN, dirname(path))
  );
}

async function resolveLocator(
  app: OpenInAppApp,
  locator: OpenInAppLocator,
  options: Required<
    Pick<
      OpenInAppCatalogOptions,
      "platform" | "env" | "resolveExecutable" | "isFile" | "isDirectory"
    >
  >
): Promise<ResolvedOpenInApp | null> {
  if (locator.bundle !== undefined) {
    if (!(await options.isDirectory(locator.bundle))) return null;
    return {
      id: app.id,
      name: app.name,
      command: "open",
      args: ["-a", locator.bundle, ...(locator.args ?? [PATH_TOKEN])],
    };
  }
  if (locator.bin !== undefined) {
    const executable = await options.resolveExecutable(locator.bin);
    if (executable === null) return null;
    return {
      id: app.id,
      name: app.name,
      command: executable,
      args: locator.args ?? [PATH_TOKEN],
      ...(locator.revealArgs === undefined
        ? {}
        : { revealArgs: locator.revealArgs }),
    };
  }
  if (locator.command !== undefined) {
    if (!(await options.isFile(locator.command))) {
      const executable = await options.resolveExecutable(locator.command);
      if (executable === null) return null;
      return {
        id: app.id,
        name: app.name,
        command: executable,
        args: locator.args ?? [PATH_TOKEN],
        ...(locator.revealArgs === undefined
          ? {}
          : { revealArgs: locator.revealArgs }),
      };
    }
    return {
      id: app.id,
      name: app.name,
      command: locator.command,
      args: locator.args ?? [PATH_TOKEN],
      ...(locator.revealArgs === undefined
        ? {}
        : { revealArgs: locator.revealArgs }),
    };
  }
  return null;
}

export async function resolveOpenInAppCatalog(
  options: OpenInAppCatalogOptions = {}
): Promise<Map<string, ResolvedOpenInApp>> {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const completed = {
    platform,
    env,
    resolveExecutable:
      options.resolveExecutable ??
      ((name: string) => resolveExecutableOnPath(name, platform, env)),
    isFile: options.isFile ?? defaultIsFile,
    isDirectory: options.isDirectory ?? defaultIsDirectory,
  };
  const resolved = new Map<string, ResolvedOpenInApp>();
  for (const app of OPEN_IN_APP_CATALOG) {
    const locator = app.platforms[platform];
    if (locator === undefined) continue;
    const entry = await resolveLocator(app, locator, completed);
    if (entry !== null) resolved.set(app.id, entry);
  }
  return resolved;
}
