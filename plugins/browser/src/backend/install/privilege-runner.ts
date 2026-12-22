/**
 * @module harness-browser/backend/install/privilege-runner
 * @description Runs one command as root through the permission dialog of the desktop.
 */
import { spawn } from "node:child_process";
import type { BrowserInstallDepsStatus } from "../../shared/protocol.js";
import type { SpawnProcess } from "./playwright-installer.js";

/** How a privileged command ended. */
export type PrivilegeOutcome = Exclude<BrowserInstallDepsStatus, "running">;

/** The only way the plugin runs something as root. */
export interface IChromePrivilegeRunner {
  /**
   * Runs a command. Aborting it ends as `declined`.
   *
   * @param argv - program and arguments.
   * @param options - `signal` stops the command.
   */
  run(argv: readonly string[], options: { signal: AbortSignal }): Promise<PrivilegeOutcome>;
}

/** `pkexec` exit codes: the dialog was dismissed, or nothing could show it. */
const PKEXEC_DISMISSED = 126;
const PKEXEC_NOT_AUTHORIZED = 127;

/**
 * @description Runs commands through `pkexec`.
 * @summary The desktop shows its own password dialog: the harness never sees nor stores the
 * password. The command and its arguments are passed as they are, without a shell.
 * @param {SpawnProcess} [start] - process launcher.
 * @class PkexecRunner
 */
export class PkexecRunner implements IChromePrivilegeRunner {
  constructor(private readonly start: SpawnProcess = spawn) {}

  /** @inheritdoc */
  run(argv: readonly string[], { signal }: { signal: AbortSignal }): Promise<PrivilegeOutcome> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve("declined");
        return;
      }
      const child = this.start("pkexec", argv, { stdio: "ignore" });
      const stop = (): void => {
        // Once authorized the command belongs to root and cannot be signalled: it ends by itself.
        child.kill("SIGTERM");
        resolve("declined");
      };
      const settle = (outcome: PrivilegeOutcome): void => {
        signal.removeEventListener("abort", stop);
        resolve(outcome);
      };
      signal.addEventListener("abort", stop, { once: true });
      child.once("error", () => settle("unavailable"));
      child.once("close", (code) => {
        if (code === 0) settle("installed");
        else if (code === PKEXEC_DISMISSED) settle("declined");
        else settle(code === PKEXEC_NOT_AUTHORIZED ? "unavailable" : "failed");
      });
    });
  }
}
