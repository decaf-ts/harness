/**
 * Shared types for the shell seam: shell discovery, persistent-shell quoting,
 * and per-owner cwd/environment state. Kept dependency-free so the discovery,
 * PowerShell and service modules can share one vocabulary without import
 * cycles.
 * @module shell/types
 */

/** Shell families the seam can discover and drive. */
export type ShellKind =
  | "bash"
  | "sh"
  | "zsh"
  | "dash"
  | "pwsh"
  | "powershell"
  | "cmd";

/** Platform used for discovery; defaults to `process.platform`. */
export type ShellPlatform = NodeJS.Platform;

/**
 * Predicate used to probe whether a candidate executable exists. Injectable so
 * discovery is a pure function of its inputs on every platform.
 */
export type ExistsProbe = (candidate: string) => boolean;

/** A resolved shell executable plus the argv shapes needed to drive it. */
export interface ShellDescriptor {
  /** Shell family inferred from the executable name. */
  kind: ShellKind;
  /** Absolute path, PATH-resolved name, or bare command used to spawn it. */
  executable: string;
  /** Human-readable label (`bash`, `pwsh`, …). */
  label: ShellKind;
  /** True for the PowerShell family (`pwsh`/`powershell`). */
  powershell: boolean;
  /** argv that starts the shell for a persistent/interactive session. */
  interactiveArgv: string[];
}

/** Inputs to {@link discoverShell}. Every field is optional. */
export interface ShellDiscoveryOptions {
  /** Explicit executable path or shell family name. */
  configured?: string;
  platform?: ShellPlatform;
  env?: NodeJS.ProcessEnv;
  exists?: ExistsProbe;
}

/** Nonce-delimited markers used to frame one command inside a persistent shell. */
export interface ShellMarkers {
  /** Printed before the command body is evaluated. */
  start: string;
  /** Prefix of the completion line; the numeric status is concatenated. */
  end: string;
  /** Prefix of the current-directory line; `$PWD`/`Get-Location` is concatenated. */
  cwd: string;
}

/** Mutable per-owner state retained by {@link ShellService}. */
export interface ShellState {
  cwd?: string;
  env: Record<string, string>;
}

/** Immutable snapshot of {@link ShellState} handed to callers. */
export interface ShellStateView {
  cwd?: string;
  env: Readonly<Record<string, string>>;
}
