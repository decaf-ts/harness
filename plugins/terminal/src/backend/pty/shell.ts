import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { join, win32 as win32Path } from "node:path";
import { ShellNotFoundError } from "../../shared/errors";

/**
 * @description Inputs for {@link defaultShell} resolution
 * @summary Every field is optional and defaults to the live process, so tests
 * can pin the platform, environment, login shell and existence probe.
 * @interface ShellResolutionOptions
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface ShellResolutionOptions {
  /** Platform override; defaults to `process.platform`. */
  platform?: NodeJS.Platform;
  /** Environment override; the resolver reads `SHELL`, `PATH` and the Windows install variables. */
  env?: NodeJS.ProcessEnv;
  /** Explicit configured shell; wins over every automatic source. Empty means unset. */
  explicit?: string;
  /** Account login shell override; read from the operating system when absent. */
  loginShell?: string;
  /** File-existence probe override; defaults to `existsSync`. */
  exists?: (path: string) => boolean;
}

/** Inputs for {@link resolveShellExecutable}. */
export interface ShellExecutableResolutionOptions {
  /** Platform override; defaults to `process.platform`. */
  platform?: NodeJS.Platform;
  /** Environment override; Windows reads `PATH`, `PATHEXT` and the PowerShell locations. */
  env?: NodeJS.ProcessEnv;
  /** File-existence probe override; defaults to `existsSync`. */
  exists?: (path: string) => boolean;
}

function windowsEnv(
  env: NodeJS.ProcessEnv,
  name: string
): string | undefined {
  const direct = env[name];
  if (direct !== undefined) return direct;
  const lowered = name.toLowerCase();
  for (const [key, value] of Object.entries(env)) {
    if (key.toLowerCase() === lowered) return value;
  }
  return undefined;
}

function windowsPwshCandidateDirs(env: NodeJS.ProcessEnv): string[] {
  const dirs: string[] = [];
  const pathEntries = windowsEnv(env, "PATH");
  if (pathEntries !== undefined) {
    for (const entry of pathEntries.split(";")) {
      const trimmed = entry.trim();
      if (trimmed !== "") dirs.push(trimmed);
    }
  }
  for (const programFiles of [
    windowsEnv(env, "ProgramW6432"),
    windowsEnv(env, "ProgramFiles"),
  ]) {
    if (programFiles === undefined || programFiles.trim() === "") continue;
    dirs.push(win32Path.join(programFiles, "PowerShell", "7"));
    dirs.push(win32Path.join(programFiles, "PowerShell", "7-preview"));
  }
  const localAppData = windowsEnv(env, "LOCALAPPDATA");
  if (localAppData !== undefined && localAppData.trim() !== "") {
    dirs.push(win32Path.join(localAppData, "Microsoft", "PowerShell", "7"));
    dirs.push(
      win32Path.join(localAppData, "Microsoft", "PowerShell", "7-preview")
    );
    dirs.push(win32Path.join(localAppData, "Programs", "PowerShell", "7"));
    dirs.push(
      win32Path.join(localAppData, "Programs", "PowerShell", "7-preview")
    );
  }
  return [...new Set(dirs)];
}

/**
 * @description Resolve the configured shell executable before spawning
 * @summary Probes POSIX and Windows before spawn so a wrong configured name
 * becomes a stable `ShellNotFoundError` (422) carrying the name instead of an
 * opaque native failure. An explicit path must exist; a bare name is searched
 * along `PATH` (Windows also `System32` and the PowerShell 7 locations, with
 * `PATHEXT` suffix probing).
 * @param {string} shell - configured or default shell name or path.
 * @param {ShellExecutableResolutionOptions} [options] - platform, env and existence probe overrides.
 * @returns {string} the resolved executable path.
 * @throws {ShellNotFoundError} (422) when no candidate exists.
 * @function resolveShellExecutable
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function resolveShellExecutable(
  shell: string,
  options: ShellExecutableResolutionOptions = {}
): string {
  const configured = unquotePath(shell.trim());
  const platform = options.platform ?? process.platform;
  if (configured === "") return configured;
  const env = options.env ?? process.env;
  const exists = options.exists ?? existsSync;
  const notFound = (): ShellNotFoundError =>
    new ShellNotFoundError(`shell executable not found: "${configured}"`);

  if (platform === "win32") {
    const rawPathext = windowsEnv(env, "PATHEXT");
    const executableExts = (rawPathext ?? ".COM;.EXE")
      .split(";")
      .map((extension) => extension.trim())
      .filter((extension) => /^\.(?:com|exe)$/i.test(extension));
    if (executableExts.length === 0) executableExts.push(".EXE", ".COM");
    const hasExtension = win32Path.extname(configured) !== "";
    const names = hasExtension
      ? [configured]
      : executableExts.map((extension) => configured + extension.toLowerCase());
    const hasPath =
      win32Path.isAbsolute(configured) || /[\\/]/.test(configured);
    const candidates: string[] = [];
    if (hasPath) {
      candidates.push(...names);
    } else {
      const path = windowsEnv(env, "PATH");
      if (path !== undefined) {
        for (const dir of path.split(";").map((entry) => entry.trim()).filter(Boolean)) {
          for (const name of names) candidates.push(win32Path.join(dir, name));
        }
      }
      const systemRoot = windowsEnv(env, "SystemRoot");
      if (systemRoot !== undefined && systemRoot.trim() !== "") {
        for (const name of names) {
          candidates.push(win32Path.join(systemRoot, "System32", name));
        }
      }
      if (/^pwsh(?:\.exe)?$/i.test(configured)) {
        for (const dir of windowsPwshCandidateDirs(env)) {
          candidates.push(win32Path.join(dir, "pwsh.exe"));
        }
      }
    }
    for (const candidate of [...new Set(candidates)]) {
      if (exists(candidate)) return candidate;
    }
    throw notFound();
  }

  if (configured.includes("/")) {
    if (!exists(configured)) throw notFound();
    return configured;
  }
  const path = env.PATH ?? "/usr/bin:/bin";
  for (const dir of path.split(":").map((entry) => entry.trim()).filter(Boolean)) {
    const candidate = join(dir, configured);
    if (exists(candidate)) return candidate;
  }
  throw notFound();
}

/**
 * @description Resolve the interactive shell for the platform
 * @summary An explicitly configured shell wins, then `$SHELL` on POSIX, then
 * the account's login shell, then `/bin/bash`. On Windows the chain is the
 * explicit shell, then the first `pwsh.exe` found, then `powershell.exe`.
 * @param {ShellResolutionOptions} [options] - platform, env, explicit shell and existence overrides.
 * @returns {string} the shell executable or name.
 * @function defaultShell
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function defaultShell(options: ShellResolutionOptions = {}): string {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const exists = options.exists ?? existsSync;
  const explicit = options.explicit;
  if (explicit !== undefined && explicit.trim() !== "") return explicit.trim();
  if (platform === "win32") {
    for (const dir of windowsPwshCandidateDirs(env)) {
      const candidate = win32Path.join(dir, "pwsh.exe");
      if (exists(candidate)) return candidate;
    }
    return "powershell.exe";
  }
  const envShell = env.SHELL;
  if (envShell !== undefined && envShell.trim() !== "") return envShell.trim();
  const loginShell =
    options.loginShell !== undefined
      ? options.loginShell
      : (() => {
          try {
            return userInfo().shell;
          } catch {
            return undefined;
          }
        })();
  if (typeof loginShell === "string" && loginShell.trim() !== "") {
    return loginShell.trim();
  }
  return "/bin/bash";
}

/**
 * @description Short display name of a shell executable
 * @summary `/bin/zsh` becomes `zsh` and `powershell.exe` becomes
 * `powershell`; the raw value is returned when no basename can be derived.
 * @param {string} shell - shell executable or name.
 * @returns {string} the display name.
 * @function shellDisplayName
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function shellDisplayName(shell: string): string {
  const normalized = shell.replace(/\\/g, "/");
  const base = normalized.slice(normalized.lastIndexOf("/") + 1);
  if (base === "") return shell;
  return base.replace(/\.(exe|cmd|bat)$/i, "");
}

/**
 * @description Spawn arguments for the shell
 * @summary Configured arguments replace the platform defaults entirely; without
 * them POSIX shells start as login shells (`-l`) and Windows takes no flag.
 * @param {string[]} [configured] - explicit shell arguments.
 * @param {NodeJS.Platform} [platform] - platform override; defaults to the live one.
 * @returns {string[]} the arguments after the executable.
 * @function shellSpawnArgs
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function shellSpawnArgs(
  configured: readonly string[] = [],
  platform: NodeJS.Platform = process.platform
): string[] {
  if (configured.length > 0) return [...configured];
  return platform === "win32" ? [] : ["-l"];
}

/**
 * @description Strip one surrounding quote pair from a configured path
 * @param {string} value - configured path that may be wrapped in quotes.
 * @returns {string} the unquoted path.
 * @function unquotePath
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function unquotePath(value: string): string {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }
  return value;
}

/**
 * @description Split a shell-arguments settings string into argv
 * @summary Single and double quotes group whitespace and their content is
 * literal (a backslash never escapes), so paths with spaces survive; an
 * unclosed quote folds the remainder into the current token and an empty quote
 * pair yields no argument.
 * @param {string} input - the settings string.
 * @returns {string[]} the argument tokens.
 * @function splitShellArgs
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function splitShellArgs(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let started = false;
  for (const ch of input) {
    if (quote !== null) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (started) {
        args.push(current);
        current = "";
        started = false;
      }
      continue;
    }
    current += ch;
    started = true;
  }
  if (started) args.push(current);
  return args.filter((arg) => arg !== "");
}
