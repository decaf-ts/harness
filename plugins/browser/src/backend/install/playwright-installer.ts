/**
 * @module harness-browser/backend/install/playwright-installer
 * @description Downloads the portable Chrome for Testing build with the Playwright CLI.
 */
import { type ChildProcess, spawn, type SpawnOptions } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { BrowserInstallError } from "../../shared/errors.js";
import type { IChromeInstaller, IChromeInstallOptions } from "./installer.js";

/** Time the download has to stop by itself before it is killed, in ms. */
export const INSTALL_KILL_GRACE_MS = 5_000;

/** Arguments of the Playwright CLI for the download. */
export const INSTALL_ARGS = ["install", "chromium"] as const;

/** Starts a process; replaced by tests. */
export type SpawnProcess = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

/** Variables the download needs. The rest of the server environment, which holds keys, stays out. */
const PASSED_VARIABLES =
  /^(PATH|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|LC_ALL|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|PLAYWRIGHT_(\w+_)?DOWNLOAD_(HOST|CONNECTION_TIMEOUT))$/i;

const MIB = 1024 * 1024;

/**
 * @description Locate the Playwright CLI the plugin depends on.
 * @param {string} pluginDirectory - folder of the installed plugin package.
 * @returns {string} absolute path of `cli.js`.
 * @throws {Error} when `playwright-core` is not installed.
 * @function resolvePlaywrightCli
 */
export function resolvePlaywrightCli(pluginDirectory: string): string {
  const { resolve } = createRequire(join(pluginDirectory, "package.json"));
  return join(dirname(resolve("playwright-core/package.json")), "cli.js");
}

/**
 * @description Runs `cli.js install chromium` in a process of its own.
 * @summary The CLI takes the target folder from `PLAYWRIGHT_BROWSERS_PATH` and starts another
 * process for each archive, so stopping it stops the whole process group.
 * @param {string} cli - absolute path of the Playwright CLI.
 * @param {SpawnProcess} [start] - process launcher.
 * @param {NodeJS.ProcessEnv} [env] - environment to take the needed variables from.
 * @class PlaywrightInstaller
 */
export class PlaywrightInstaller implements IChromeInstaller {
  constructor(
    private readonly cli: string,
    private readonly start: SpawnProcess = spawn,
    private readonly env: NodeJS.ProcessEnv = process.env
  ) {}

  /** @inheritdoc */
  async install({ directory, maxBytes, signal, onProgress, onExtracting }: IChromeInstallOptions): Promise<void> {
    signal.throwIfAborted();
    const passed = Object.entries(this.env).filter(([name]) => PASSED_VARIABLES.test(name));
    const child = this.start(process.execPath, [this.cli, ...INSTALL_ARGS], {
      env: { ...Object.fromEntries(passed), PLAYWRIGHT_BROWSERS_PATH: directory },
      stdio: ["ignore", "pipe", "pipe"],
      // Its own process group, so that the download processes end with it.
      detached: true,
      windowsHide: true,
    });
    let tooLarge = false;
    let downloaded = false;
    const read = (chunk: Buffer | string): void => {
      for (const [, percent, size] of String(chunk).matchAll(/(\d+)% of ([\d.]+) MiB/g)) {
        if (Number(size) * MIB > maxBytes && !tooLarge) {
          tooLarge = true;
          stop();
        }
        // The browser archive comes first; the smaller ones after it are part of the same step.
        if (downloaded || tooLarge) continue;
        onProgress(Number(percent) / 100);
        downloaded = percent === "100";
        if (downloaded) onExtracting();
      }
    };
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const stop = (): void => {
      if (killTimer !== undefined) return;
      killGroup(child, "SIGTERM");
      killTimer = setTimeout(() => killGroup(child, "SIGKILL"), INSTALL_KILL_GRACE_MS);
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    signal.addEventListener("abort", stop, { once: true });
    try {
      const code = await new Promise<number | null>((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
      }).catch(() => {
        throw new BrowserInstallError("install-failed", "The browser download could not start");
      });
      if (tooLarge) throw new BrowserInstallError("install-too-large", "The browser archive is larger than allowed");
      signal.throwIfAborted();
      if (code !== 0) throw new BrowserInstallError("install-failed", `The browser download ended with code ${code}`);
    } finally {
      clearTimeout(killTimer);
      signal.removeEventListener("abort", stop);
    }
  }
}

/** Signals a process and the ones it started. */
function killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  try {
    process.kill(-child.pid!, signal);
  } catch {
    // Windows has no process groups; elsewhere the group is already gone.
    child.kill(signal);
  }
}
