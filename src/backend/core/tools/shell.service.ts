import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import { buildPwshCommand, quotePwshArg } from "./shell.pwsh";
import { discoverShell } from "./shell.discovery";
import type {
  ShellDescriptor,
  ShellDiscoveryOptions,
  ShellMarkers,
  ShellState,
  ShellStateView,
} from "./shell.types";

export * from "./shell.types";
export { detectShellKind, discoverShell } from "./shell.discovery";
export {
  PWSH_ENCODING_PREAMBLE,
  PWSH_FLAGS,
  buildPwshCommand,
  candidatePwshPaths,
  quoteForPwsh,
  quotePwshArg,
  resolvePwshPath,
} from "./shell.pwsh";

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Quote one argument as a POSIX shell single-quoted literal. Single quotes are
 * escaped as `'\''`; NUL bytes are rejected because they cannot appear in a
 * shell word.
 * @param value - raw argument value.
 * @returns the quoted argument.
 * @throws {HarnessError} when the value contains a NUL byte.
 */
export function quotePosixArg(value: string): string {
  if (value.includes("\0")) {
    throw new HarnessError("shell quotation rejects NUL bytes");
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * Quote an argv array into one injection-safe POSIX command line. Each element
 * is single-quoted, so spaces, globs, substitutions and control operators in
 * an argument are data rather than shell syntax.
 * @param argv - command and arguments.
 * @returns the quoted command line.
 */
export function quotePosixArgv(argv: readonly string[]): string {
  return argv.map((argument) => quotePosixArg(argument)).join(" ");
}

/**
 * Allocate nonce-delimited framing markers for one persistent-shell command.
 * @param prefix - marker namespace; defaults to `HARNESS_SHELL`.
 * @returns fresh start/end/cwd markers.
 */
export function shellMarkers(prefix = "HARNESS_SHELL"): ShellMarkers {
  const nonce = randomUUID().replace(/-/g, "");
  return {
    start: `__${prefix}_START_${nonce}__`,
    end: `__${prefix}_END_${nonce}:`,
    cwd: `__${prefix}_CWD_${nonce}:`,
  };
}

/**
 * Build the nonce-framed wrapper that evaluates `command` in a persistent
 * POSIX shell and reports its exit status and current directory. The command
 * text is escaped into a single-quoted `printf %b` argument, so it is decoded
 * and evaluated as the model's program rather than as wrapper syntax.
 * @param command - POSIX shell source to evaluate.
 * @param markers - nonce-delimited framing markers.
 * @returns the wrapper script to write to the persistent shell.
 */
export function buildPosixCommand(
  command: string,
  markers: ShellMarkers
): string {
  const quoted = command
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "'\\''")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
  return [
    `printf '%s\\n' '${markers.start}'`,
    `{ __harness_cmd=$(printf '%b' '${quoted}'); __harness_status=0; eval -- "$__harness_cmd" || __harness_status=$?; set +e; printf '%s%s\\n' '${markers.end}' "$__harness_status"; printf '%s%s\\n' '${markers.cwd}' "$PWD"; }`,
  ].join("\n");
}

/**
 * Build the persistent-command wrapper for a discovered shell, selecting the
 * POSIX or PowerShell framing.
 * @param descriptor - the discovered shell.
 * @param command - shell source to evaluate.
 * @param markers - nonce-delimited framing markers.
 * @returns the wrapper script to write to the persistent shell.
 */
export function buildShellCommand(
  descriptor: ShellDescriptor,
  command: string,
  markers: ShellMarkers
): string {
  return descriptor.powershell
    ? buildPwshCommand(command, markers)
    : buildPosixCommand(command, markers);
}

/**
 * Harness shell seam (`harness-shell`).
 *
 * Owns shell discovery, injection-safe quoting/framing, and per-owner cwd and
 * environment state so a persistent shell can restore its working directory
 * and exported environment after a respawn. Tools consume the seam; the live
 * shell process itself remains the source of truth while it is running.
 */
@service("harness-shell")
export class ShellService extends Service {
  private readonly states = new Map<string, ShellState>();

  constructor() {
    super();
  }

  /**
   * Discover the platform shell (or an explicit override).
   * @param options - override, platform, environment and existence probe.
   * @returns the resolved shell descriptor.
   */
  discover(options: ShellDiscoveryOptions = {}): ShellDescriptor {
    return discoverShell(options);
  }

  /**
   * Read the retained state for one owner.
   * @param owner - session/owner id.
   * @returns an immutable snapshot; an unknown owner has no cwd and no env.
   */
  state(owner: string): ShellStateView {
    const state = this.states.get(owner);
    if (state === undefined) return { env: {} };
    return {
      ...(state.cwd !== undefined ? { cwd: state.cwd } : {}),
      env: { ...state.env },
    };
  }

  private mutable(owner: string): ShellState {
    let state = this.states.get(owner);
    if (state === undefined) {
      state = { env: {} };
      this.states.set(owner, state);
    }
    return state;
  }

  /**
   * Record the current working directory for one owner.
   * @param owner - session/owner id.
   * @param cwd - absolute working directory, or `undefined` to forget it.
   */
  setCwd(owner: string, cwd: string | undefined): void {
    const state = this.mutable(owner);
    if (cwd === undefined) delete state.cwd;
    else state.cwd = cwd;
  }

  /**
   * Merge exported environment entries for one owner; an `undefined` value
   * removes the entry.
   * @param owner - session/owner id.
   * @param env - entries to set or remove.
   */
  mergeEnv(
    owner: string,
    env: Record<string, string | undefined>
  ): void {
    const state = this.mutable(owner);
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete state.env[key];
      else state.env[key] = value;
    }
  }

  /**
   * Drop all retained state for one owner.
   * @param owner - session/owner id.
   */
  reset(owner: string): void {
    this.states.delete(owner);
  }

  /**
   * Build the spawn environment for an owner: the caller's base environment
   * with the owner's retained exported variables layered on top.
   * @param owner - session/owner id.
   * @param base - base environment; defaults to empty so callers control the
   * inherited set explicitly.
   * @returns the merged environment.
   */
  environmentFor(
    owner: string,
    base: NodeJS.ProcessEnv = {}
  ): NodeJS.ProcessEnv {
    return { ...base, ...this.state(owner).env };
  }

  /**
   * Build a startup script that restores retained cwd and exported environment
   * in a freshly spawned shell. Empty when there is nothing to restore.
   * @param descriptor - the discovered shell.
   * @param state - retained owner state.
   * @returns the restore script, or an empty string.
   * @throws {HarnessError} when an environment key is not a valid identifier.
   */
  startupScript(
    descriptor: ShellDescriptor,
    state: ShellStateView
  ): string {
    const lines: string[] = [];
    if (state.cwd !== undefined && state.cwd.length > 0) {
      lines.push(
        descriptor.powershell
          ? `Set-Location -LiteralPath ${quotePwshArg(state.cwd)}`
          : `cd ${quotePosixArg(state.cwd)}`
      );
    }
    for (const [key, value] of Object.entries(state.env)) {
      if (!ENV_KEY.test(key)) {
        throw new HarnessError(
          `shell environment key "${key}" is not a valid identifier`
        );
      }
      lines.push(
        descriptor.powershell
          ? `$env:${key} = ${quotePwshArg(value)}`
          : `export ${key}=${quotePosixArg(value)}`
      );
    }
    return lines.join("\n");
  }

  /**
   * Release every retained owner state.
   * @returns a resolved promise once cleared.
   */
  async dispose(): Promise<void> {
    this.states.clear();
  }
}
