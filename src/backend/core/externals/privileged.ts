/**
 * @module harness/core/externals/privileged
 * @description System packages installed through the permission dialog of the system
 * @summary `pkexec` with an argument list and no shell: the harness never sees the password.
 */
import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import type { InstallErrorCode } from "../../../shared/externals";
import type { InstallPlan } from "./types";

/** Process launcher; tests give a fake. */
export type InstallSpawn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

/** Longest wait for the dialog and the install together, in milliseconds. */
export const PRIVILEGED_TIMEOUT_MS = 30 * 60_000;

/** `pkexec` exit codes: the dialog was dismissed, or nothing could show it. */
const PKEXEC_DISMISSED = 126;
const PKEXEC_NOT_AUTHORIZED = 127;

/**
 * @description The package manager command of this system for a plan
 * @param {Object} packages - package names by manager.
 * @param {string} osRelease - contents of `/etc/os-release`.
 * @return {string[]|undefined} program and arguments, or `undefined` for another system.
 * @function packageCommand
 */
export function packageCommand(
  packages: Extract<InstallPlan, { packages: unknown }>["packages"],
  osRelease: string
): string[] | undefined {
  const field = (name: string): string =>
    new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease)?.[1]?.toLowerCase() ?? "";
  const families = `${field("ID")} ${field("ID_LIKE")}`.split(/\s+/);
  const has = (...names: string[]): boolean => names.some((name) => families.includes(name));
  if (has("debian", "ubuntu") && packages.apt?.length) return ["apt-get", "install", "-y", ...packages.apt];
  if (has("fedora", "rhel", "centos") && packages.dnf?.length) return ["dnf", "install", "-y", ...packages.dnf];
  if (has("arch") && packages.pacman?.length) {
    return ["pacman", "-S", "--needed", "--noconfirm", ...packages.pacman];
  }
  return undefined;
}

/**
 * @description Runs one command as root through `pkexec`
 * @param {string[]} argv - program and arguments.
 * @param {InstallSpawn} start - process launcher.
 * @return {Object} `outcome` resolves with the failure code, or `undefined` when it ended
 * well; `closed` resolves once the process is gone, which may be later than `outcome`:
 * after the authorization it belongs to root and cannot be signalled. `stop` gives up.
 * @function runPrivileged
 */
export function runPrivileged(
  argv: readonly string[],
  start: InstallSpawn = spawn
): { outcome: Promise<InstallErrorCode | undefined>; closed: Promise<void>; stop(): void } {
  let settle!: (code: InstallErrorCode | undefined) => void;
  let gone!: () => void;
  const outcome = new Promise<InstallErrorCode | undefined>((resolve) => (settle = resolve));
  const closed = new Promise<void>((resolve) => (gone = resolve));
  const child = start("pkexec", argv, { stdio: "ignore" });
  const giveUp = (code: InstallErrorCode): void => {
    child.kill("SIGTERM");
    settle(code);
  };
  const timer = setTimeout(() => giveUp("failed"), PRIVILEGED_TIMEOUT_MS);
  const end = (code: InstallErrorCode | undefined): void => {
    clearTimeout(timer);
    settle(code);
    gone();
  };
  child.once("error", () => end("unavailable"));
  child.once("close", (code) => {
    if (code === 0) end(undefined);
    else if (code === PKEXEC_DISMISSED) end("declined");
    else end(code === PKEXEC_NOT_AUTHORIZED ? "unavailable" : "failed");
  });
  return { outcome, closed, stop: () => giveUp("cancelled") };
}
