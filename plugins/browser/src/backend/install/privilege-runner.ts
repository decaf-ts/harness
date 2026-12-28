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
   * Runs a command. Aborting it ends the dialog as `declined` while it still waits for the
   * password; after the authorization the root command cannot be stopped and its own result
   * is answered once it closes.
   *
   * @param argv - program and arguments.
   * @param options - `signal` stops the command while the dialog waits.
   */
  run(argv: readonly string[], options: { signal: AbortSignal }): Promise<PrivilegeOutcome>;
}

/** `pkexec` exit codes: the dialog was dismissed, or nothing could show it. */
const PKEXEC_DISMISSED = 126;
const PKEXEC_NOT_AUTHORIZED = 127;

/**
 * @description Runs commands through `pkexec`.
 * @summary The desktop shows its own password dialog: the harness never sees nor stores the
 * password. The command and its arguments are passed as they are, without a shell. Once the
 * authorization is given the process belongs to root: a refused signal is not the end, and
 * the job waits for `close`.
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
      let stopping = false;
      let cancelled = false;
      let settled = false;
      const settle = (outcome: PrivilegeOutcome): void => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", stop);
        resolve(outcome);
      };
      const stop = (): void => {
        if (settled) return;
        stopping = true;
        cancelled = true;
        try {
          child.kill("SIGTERM");
        } catch {
          // the error from kill is handled below: the root command goes on until close
        }
      };
      signal.addEventListener("abort", stop, { once: true });
      child.once("error", () => {
        if (stopping) {
          // The signal was refused: the command belongs to root and cannot be stopped.
          stopping = false;
          cancelled = false;
          return;
        }
        settle("unavailable");
      });
      child.once("close", (code) => {
        if (cancelled) settle("declined");
        else if (code === 0) settle("installed");
        else if (code === PKEXEC_DISMISSED) settle("declined");
        else settle(code === PKEXEC_NOT_AUTHORIZED ? "unavailable" : "failed");
      });
    });
  }
}
