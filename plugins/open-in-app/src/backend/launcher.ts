/**
 * @module harness-open-in-app/backend/launcher
 * @description Detached fire-and-forget launcher wrapper.
 * @summary Spawns the launch command without a shell, detached with ignored
 * stdio and a working directory, unrefs it and settles as soon as the process
 * spawns or fails with an `error` event.
 */
import { spawn } from "node:child_process";

/** Minimal child process surface {@link launchDetached} relies on. */
export interface DetachedChild {
  once(event: "error", listener: (error: Error) => void): unknown;
  once(event: "spawn", listener: () => void): unknown;
  unref?(): void;
}

/** Options passed to the spawn call. */
export interface DetachedSpawnOptions {
  readonly detached: true;
  readonly stdio: "ignore";
  readonly cwd: string;
  readonly shell: false;
}

/** Spawn seam used by {@link launchDetached}; defaults to node `spawn`. */
export type DetachedSpawn = (
  command: string,
  args: readonly string[],
  options: DetachedSpawnOptions
) => DetachedChild;

const nodeSpawn: DetachedSpawn = (command, args, options) =>
  spawn(command, [...args], options) as unknown as DetachedChild;

/**
 * @description Spawn a detached application process
 * @summary Calls the spawn seam with
 * `{ detached: true, stdio: "ignore", cwd, shell: false }`, resolves once the
 * process emits `spawn` (or after a short settle window) and rejects with the
 * spawn error when the `error` event fires (for example `ENOENT`).
 * @param {string} command - executable to spawn.
 * @param {readonly string[]} args - argument vector.
 * @param {string} cwd - working directory (the workspace folder).
 * @param {DetachedSpawn} [spawnFn=nodeSpawn] - spawn seam (tests inject a fake).
 * @return {Promise<void>} resolves when spawned, rejects on spawn failure.
 * @function launchDetached
 */
export function launchDetached(
  command: string,
  args: readonly string[],
  cwd: string,
  spawnFn: DetachedSpawn = nodeSpawn
): Promise<void> {
  return new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawnFn(command, args, {
      detached: true,
      stdio: "ignore",
      cwd,
      shell: false,
    });
    let settled = false;
    const settle = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.unref?.();
      if (error) rejectPromise(error);
      else resolvePromise();
    };
    const timer = setTimeout(() => settle(), 500);
    child.once("error", (error: Error) => settle(error));
    child.once("spawn", () => settle());
  });
}
