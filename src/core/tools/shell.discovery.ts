/**
 * Shell discovery for the shell seam. Resolves the executable and argv shape
 * for the platform shell, honoring an explicit override, so the persistent
 * bash tool and any future shell adapter share one deterministic probe.
 * @module shell/discovery
 */
import { basename, delimiter, isAbsolute, join, win32 } from "node:path";
import {
  PWSH_FLAGS,
  defaultExists,
  resolvePwshPath,
} from "./shell.pwsh";
import type {
  ExistsProbe,
  ShellDescriptor,
  ShellDiscoveryOptions,
  ShellKind,
  ShellPlatform,
} from "./shell.types";

const POSIX_KINDS = new Set<ShellKind>(["bash", "sh", "zsh", "dash"]);

function stripWindowsExtension(name: string): string {
  return name.toLowerCase().replace(/\.(exe|cmd|bat|com)$/i, "");
}

/**
 * Infer the shell family from an executable name.
 *
 * Windows paths are parsed with the win32 basename so injected win32
 * resolution is a pure function of its inputs regardless of the host platform;
 * POSIX paths keep using the host basename.
 * @param executable - path or bare command name.
 * @returns the inferred {@link ShellKind}; unknown POSIX names fall back to
 * `sh`, which drives the same quoting/wrapper path.
 */
export function detectShellKind(executable: string): ShellKind {
  const name = stripWindowsExtension(
    executable.includes("\\") ? win32.basename(executable) : basename(executable)
  );
  if (name === "pwsh" || name === "powershell" || name === "cmd") return name;
  if (POSIX_KINDS.has(name as ShellKind)) return name as ShellKind;
  return "sh";
}

function onPath(
  name: string,
  env: NodeJS.ProcessEnv,
  platform: ShellPlatform,
  exists: ExistsProbe
): string | undefined {
  const pathValue = env.PATH ?? env.Path ?? "";
  const separator = platform === "win32" ? ";" : delimiter;
  const candidateJoin = platform === "win32" ? win32.join : join;
  const extensions =
    platform === "win32"
      ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .filter((entry) => entry.length > 0)
      : [""];
  for (const entry of pathValue.split(separator)) {
    const directory = entry.trim().replace(/^"|"$/g, "");
    if (directory.length === 0) continue;
    for (const extension of extensions) {
      const candidate = candidateJoin(directory, `${name}${extension}`);
      if (exists(candidate)) return candidate;
    }
  }
  return undefined;
}

function resolveCandidate(
  candidate: string,
  platform: ShellPlatform,
  env: NodeJS.ProcessEnv,
  exists: ExistsProbe
): string | undefined {
  if (isAbsolute(candidate) || candidate.includes("/") || candidate.includes("\\")) {
    return exists(candidate) ? candidate : undefined;
  }
  return onPath(candidate, env, platform, exists);
}

function descriptorFor(kind: ShellKind, executable: string): ShellDescriptor {
  const powershell = kind === "pwsh" || kind === "powershell";
  let interactiveArgv: string[];
  if (powershell) interactiveArgv = [executable, ...PWSH_FLAGS];
  else if (kind === "bash") interactiveArgv = [executable, "--noprofile", "--norc"];
  else interactiveArgv = [executable];
  return { kind, executable, label: kind, powershell, interactiveArgv };
}

/**
 * Discover the shell to drive.
 *
 * On POSIX the order is: an explicit override, `$SHELL` when it names bash/sh,
 * `bash`, `sh`, then any other `$SHELL`, finally `/bin/sh`. On Windows an
 * explicit override wins, otherwise `pwsh` resolution probes well-known
 * PowerShell 7, PATH and Windows PowerShell 5.1 locations.
 * @param options - override, platform, environment and existence probe.
 * @returns the resolved shell descriptor.
 */
export function discoverShell(
  options: ShellDiscoveryOptions = {}
): ShellDescriptor {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const exists = options.exists ?? defaultExists;
  const configured = options.configured?.trim();

  if (configured !== undefined && configured.length > 0) {
    const kind = detectShellKind(configured);
    const executable = resolveCandidate(configured, platform, env, exists);
    return descriptorFor(kind, executable ?? configured);
  }

  if (platform === "win32") {
    const executable = resolvePwshPath(undefined, env, platform, exists);
    return descriptorFor(detectShellKind(executable), executable);
  }

  const candidates: string[] = [];
  const envShell = env.SHELL;
  if (
    envShell !== undefined &&
    /(^|[\\/])(bash|sh)(\.exe)?$/i.test(envShell)
  ) {
    candidates.push(envShell);
  }
  candidates.push("bash", "sh");
  if (envShell !== undefined && !candidates.includes(envShell)) {
    candidates.push(envShell);
  }
  for (const candidate of candidates) {
    const executable = resolveCandidate(candidate, platform, env, exists);
    if (executable !== undefined) {
      return descriptorFor(detectShellKind(executable), executable);
    }
  }
  return descriptorFor("sh", "/bin/sh");
}
