import { accessSync, constants, readdirSync, statSync } from "node:fs";
import { homedir, platform } from "node:os";
import { isAbsolute, join } from "node:path";

const WINDOWS_EXTENSIONS = [".EXE", ".CMD", ".BAT", ".COM"];

/** Command and arguments ready for `spawn`. */
export interface SpawnCommand {
  command: string;
  args: string[];
  shell?: boolean;
}

/** A variable by its name, which has no case on Windows. */
function read(env: NodeJS.ProcessEnv, key: string, os: NodeJS.Platform): string | undefined {
  if (env[key] !== undefined || os !== "win32") return env[key];
  return Object.entries(env).find(([name]) => name.toLowerCase() === key.toLowerCase())?.[1];
}

/** Whether a path is a file this user may run; Windows has no such permission. */
function isExecutableFile(path: string, os: NodeJS.Platform): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    if (os !== "win32") accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The path itself and, on Windows, the path with each extension a program may have. */
function spellings(path: string, env: NodeJS.ProcessEnv, os: NodeJS.Platform): string[] {
  if (os !== "win32") return [path];
  const listed = (read(env, "PATHEXT", os) ?? "")
    .split(";")
    .map((extension) => extension.trim())
    .filter(Boolean);
  const extensions = listed.length ? listed : WINDOWS_EXTENSIONS;
  if (extensions.some((extension) => path.toLowerCase().endsWith(extension.toLowerCase()))) {
    return [path];
  }
  return extensions.map((extension) => `${path}${extension.toLowerCase()}`);
}

/** Folders where installers put programs, which a server started by a desktop has not on `PATH`. */
function usualFolders(env: NodeJS.ProcessEnv, os: NodeJS.Platform): string[] {
  if (os !== "win32") {
    return [join(read(env, "HOME", os) || homedir(), ".local", "bin"), "/usr/local/bin", "/opt/homebrew/bin"];
  }
  const home = read(env, "USERPROFILE", os) || homedir();
  const local = read(env, "LOCALAPPDATA", os) || join(home, "AppData", "Local");
  const programs = join(local, "Programs");
  let installed: string[] = [];
  try {
    installed = readdirSync(programs).flatMap((name) => [
      join(programs, name),
      join(programs, name, "bin"),
    ]);
  } catch {
    // no such folder
  }
  return [
    join(read(env, "APPDATA", os) || join(home, "AppData", "Roaming"), "npm"),
    join(home, ".local", "bin"),
    join(local, "pnpm"),
    join(home, ".bun", "bin"),
    ...installed,
  ];
}

/**
 * @description Find the program of a CLI
 * @summary A name is searched on `PATH`, then in the folders installers use. A path has to be
 * absolute, because a CLI starts in more than one folder. A folder, and a file this user may not
 * run, are not a program.
 * @param {string} command - a name or an absolute path.
 * @param {NodeJS.ProcessEnv} env - environment that holds `PATH`.
 * @param {NodeJS.Platform} [os] - platform, the one of this computer by default.
 * @return {string | undefined} the absolute path, `undefined` when there is none.
 * @function findExecutable
 * @category Providers
 */
export function findExecutable(
  command: string,
  env: NodeJS.ProcessEnv,
  os: NodeJS.Platform = platform()
): string | undefined {
  const name = command.trim();
  if (!name) return undefined;
  const find = (path: string) =>
    spellings(path, env, os).find((candidate) => isExecutableFile(candidate, os));
  if (/[\\/]/.test(name)) return isAbsolute(name) ? find(name) : undefined;
  const listed = (read(env, "PATH", os) ?? "")
    .split(os === "win32" ? ";" : ":")
    .map((folder) => folder.trim().replace(/^"+|"+$/g, ""))
    .filter((folder) => isAbsolute(folder));
  for (const folder of [...listed, ...usualFolders(env, os)]) {
    const found = find(join(folder, name));
    if (found) return found;
  }
  return undefined;
}

/** One argument quoted for `cmd.exe`. */
function quoted(value: string): string {
  if (!value) return '""';
  if (!/[\s"&|<>^()%!]/.test(value)) return value;
  const escaped = value
    .replace(/(\\*)"/g, '$1$1\\"')
    .replace(/(\\+)$/, "$1$1")
    .replace(/%/g, "%%");
  return `"${escaped}"`;
}

/**
 * @description Command and arguments as `spawn` takes them
 * @summary The same ones, except for a `.cmd` or `.bat` file on Windows, which only runs through
 * `cmd.exe` and needs its arguments quoted.
 * @param {string} command - path of the program.
 * @param {string[]} args - its arguments.
 * @param {NodeJS.Platform} [os] - platform, the one of this computer by default.
 * @return {SpawnCommand} what to give to `spawn`.
 * @function spawnCommand
 * @category Providers
 */
export function spawnCommand(
  command: string,
  args: readonly string[],
  os: NodeJS.Platform = platform()
): SpawnCommand {
  if (os !== "win32" || !/\.(cmd|bat)$/i.test(command)) return { command, args: [...args] };
  return { command: quoted(command), args: args.map(quoted), shell: true };
}
