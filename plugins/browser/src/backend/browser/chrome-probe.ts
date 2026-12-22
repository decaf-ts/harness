/**
 * @module harness-browser/backend/browser/chrome-probe
 * @description Launch check of a Chrome candidate.
 */
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import type { BrowserCandidateOutcome } from "../../shared/protocol.js";
import type { IBrowserDriver, IDriverBrowser } from "./driver.js";

/** Longest duration of one launch check, in ms. */
export const CHROME_PROBE_TIMEOUT_MS = 10_000;

/** Result of checking one executable. */
export interface IChromeProbeResult {
  readonly outcome: Exclude<BrowserCandidateOutcome, "unset">;
  /** Browser version, when it launched. */
  readonly version?: string;
}

/** Checks whether an executable is a browser this plugin can drive. */
export interface IChromeProbe {
  probe(path: string, options?: { noSandbox?: boolean }): Promise<IChromeProbeResult>;
}

/**
 * @description Checks that a file exists, is executable and launches for the protocol.
 * @summary `--version` is not enough: a confined snap or a flatpak wrapper can answer it and
 * still fail to launch. The driver uses a temporary profile and removes it.
 * @param {IBrowserDriver} driver - driver used to launch.
 * @param {number} [timeoutMs] - bound of the whole launch check.
 * @class ChromeProbe
 * @category Plugins
 */
export class ChromeProbe implements IChromeProbe {
  constructor(
    private readonly driver: IBrowserDriver,
    private readonly timeoutMs: number = CHROME_PROBE_TIMEOUT_MS
  ) {}

  /**
   * @description Check one executable.
   * @param {string} path - absolute path of the executable.
   * @param {object} [options] - launch options.
   * @param {boolean} [options.noSandbox] - launch without the Chromium sandbox, as the settings ask.
   * @returns {Promise<IChromeProbeResult>} outcome, and the version when it launched.
   */
  async probe(path: string, options: { noSandbox?: boolean } = {}): Promise<IChromeProbeResult> {
    const file = await stat(path).catch(() => undefined);
    if (file === undefined) return { outcome: "missing" };
    // On Windows X_OK only tells that the file is there, which is all there is to check.
    const executable =
      file.isFile() &&
      (await access(path, constants.X_OK).then(
        () => true,
        () => false
      ));
    if (!executable) return { outcome: "not-executable" };
    return this.launch(path, options.noSandbox === true);
  }

  private async launch(executablePath: string, noSandbox: boolean): Promise<IChromeProbeResult> {
    let browser: IDriverBrowser | undefined;
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async (): Promise<IChromeProbeResult> => {
      browser = await this.driver.launch({
        executablePath,
        headless: true,
        args: noSandbox ? ["--no-sandbox", "--disable-setuid-sandbox"] : [],
        pipe: true,
        viewport: null,
        timeoutMs: this.timeoutMs,
      });
      if (expired) browser.kill();
      const { version } = browser;
      await browser.close();
      return { outcome: "ok", version };
    };
    const timeout = new Promise<IChromeProbeResult>((resolve) => {
      timer = setTimeout(() => {
        expired = true;
        browser?.kill();
        resolve({ outcome: "launch-failed" });
      }, this.timeoutMs);
    });
    try {
      return await Promise.race([run().catch((): IChromeProbeResult => ({ outcome: "launch-failed" })), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
