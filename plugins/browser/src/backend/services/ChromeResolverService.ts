/**
 * @module harness-browser/backend/services/ChromeResolverService
 * @description Finds the browser the plugin launches.
 */
import "reflect-metadata";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { type MaybeContextualArg, Service, service } from "@decaf-ts/core";
import { BrowserError, BrowserNoChromeError } from "../../shared/errors.js";
import type { BrowserChromeSource, IBrowserNoChromeInfo, IBrowserSearchedCandidate } from "../../shared/protocol.js";
import type { IBrowserSettings } from "../../shared/settings.js";
import { ChromeProbe, type IChromeProbe } from "../browser/chrome-probe.js";
import { PlaywrightDriver } from "../browser/playwright-driver.js";
import { withContext } from "../context.js";
import { type IBrowserConfig, resolveBrowserConfig } from "../config.js";
import {
  chromeCandidates,
  type IDiscoveryFs,
  INSTALL_NOTE,
  installDownload,
  manualInstallCommands,
  normalizeArch,
} from "../platform.js";

/** Browser found by the discovery. */
export interface IChromeFound {
  readonly source: Exclude<BrowserChromeSource, "none">;
  readonly path: string;
  readonly version?: string;
}

/** Result of one discovery run. */
export interface IChromeResolution {
  /** Absent when no candidate passed. */
  readonly chrome?: IChromeFound;
  /** Candidates checked, in discovery order, up to the one that passed. */
  readonly searched: readonly IBrowserSearchedCandidate[];
}

/** Collaborators of the resolver; the defaults read the host. */
export interface IChromeResolverOptions {
  readonly config?: IBrowserConfig;
  readonly settings?: () => Promise<Pick<IBrowserSettings, "chromePath" | "noSandbox">>;
  readonly probe?: IChromeProbe;
  readonly fs?: IDiscoveryFs;
  readonly platform?: string;
  readonly arch?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly homedir?: string;
}

const stopped = (): BrowserError => new BrowserError("The browser discovery stopped");

const hostFs: IDiscoveryFs = {
  list(directory) {
    try {
      return readdirSync(directory);
    } catch {
      return [];
    }
  },
  exists: existsSync,
};

/**
 * @description Walks the Chrome candidates in order and returns the first one that launches.
 * @summary Registered as `harness-browser-chrome`. A browser that passed is remembered until
 * {@link invalidate} is called; a run where nothing passed is never remembered. Callers that ask
 * at the same time share one run.
 * @class ChromeResolverService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-chrome")
export class ChromeResolverService extends Service {
  private options: IChromeResolverOptions = {};
  private life = new AbortController();
  private config: IBrowserConfig | undefined;
  private probe: IChromeProbe | undefined;
  private passed: IChromeResolution | undefined;
  private running: Promise<IChromeResolution> | undefined;

  constructor() {
    super();
  }

  /**
   * @description Set the collaborators and forget the last result.
   * @param {IChromeResolverOptions} [options] - overrides; the defaults read the host.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  configure(options: IChromeResolverOptions = {}, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.configure).log.debug("Configured the browser discovery");
    this.life.abort(stopped());
    this.life = new AbortController();
    this.options = options;
    this.config = options.config ?? resolveBrowserConfig();
    this.probe = options.probe ?? new ChromeProbe(new PlaywrightDriver());
    this.invalidate();
  }

  /**
   * Ends the search that runs: no further candidate is launched.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  dispose(...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.dispose).log.debug("Stopping the browser discovery");
    this.life.abort(stopped());
    this.invalidate();
  }

  /**
   * Forgets the browser found, so that the next call checks the candidates again.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  invalidate(...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.invalidate).log.debug("Forgot the browser found");
    this.passed = undefined;
    this.running = undefined;
  }

  /**
   * @description Find a browser.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IChromeResolution>} the browser, when one passed, and what was searched.
   * @throws {BrowserError} when the plugin stopped.
   */
  async resolve(...args: MaybeContextualArg<any>): Promise<IChromeResolution> {
    const { log } = (await this.logCtx(args, "resolve", true)).for(this.resolve);
    if (this.passed !== undefined) return this.passed;
    if (this.running !== undefined) return this.running;
    const run = this.search();
    this.running = run;
    try {
      const resolution = await run;
      // An invalidation during the run makes its result stale: it is answered, not remembered.
      if (this.running === run && resolution.chrome !== undefined) this.passed = resolution;
      log.info("Searched for a browser", {
        source: resolution.chrome?.source ?? "none",
        version: resolution.chrome?.version,
      });
      return resolution;
    } finally {
      if (this.running === run) this.running = undefined;
    }
  }

  /**
   * @description Find a browser or fail with the no-chrome payload.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IChromeFound>} the browser to launch.
   * @throws {BrowserNoChromeError} when no candidate passed.
   */
  async require(...args: MaybeContextualArg<any>): Promise<IChromeFound> {
    const { chrome, searched } = await this.resolve(...args);
    if (chrome === undefined) throw new BrowserNoChromeError(this.noChrome(searched));
    return chrome;
  }

  /**
   * @description Build the payload that explains the no-chrome state.
   * @param {IBrowserSearchedCandidate[]} searched - candidates checked.
   * @returns {IBrowserNoChromeInfo} platform facts, candidates and install options.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  noChrome(searched: readonly IBrowserSearchedCandidate[], ...args: MaybeContextualArg<any>): IBrowserNoChromeInfo {
    this.logCtx(withContext(args), this.noChrome).log.silly("Explaining the missing browser");
    const { platform, arch } = this.host();
    const download = installDownload(platform, arch, this.settledConfig().installMaxBytes);
    return {
      state: "no-chrome",
      platform,
      arch,
      searched,
      install: {
        commands: manualInstallCommands(platform),
        note: INSTALL_NOTE,
        ...(download === undefined ? {} : { download }),
      },
    };
  }

  private settledConfig(): IBrowserConfig {
    this.config ??= resolveBrowserConfig();
    return this.config;
  }

  private host(): { platform: string; arch: string } {
    return {
      platform: this.options.platform ?? process.platform,
      arch: normalizeArch(this.options.arch ?? process.arch),
    };
  }

  private async search(): Promise<IChromeResolution> {
    const { signal } = this.life;
    signal.throwIfAborted();
    const config = this.settledConfig();
    const settings = await this.options.settings?.();
    const probe = (this.probe ??= new ChromeProbe(new PlaywrightDriver()));
    const candidates = chromeCandidates(
      {
        ...this.host(),
        env: this.options.env ?? process.env,
        homedir: this.options.homedir ?? homedir(),
        executablePath: config.executablePath,
        externalsDir: config.externalsDir,
        ...(settings?.chromePath === undefined ? {} : { chromePath: settings.chromePath }),
      },
      this.options.fs ?? hostFs
    );
    const searched: IBrowserSearchedCandidate[] = [];
    for (const { source, candidate, path, outcome } of candidates) {
      signal.throwIfAborted();
      if (path === undefined) {
        searched.push({ source, candidate, outcome: outcome ?? "missing" });
        continue;
      }
      const result = await probe.probe(path, { noSandbox: settings?.noSandbox === true });
      searched.push({ source, candidate, outcome: result.outcome });
      if (result.outcome === "ok" && source !== "none") {
        const version = result.version === undefined ? {} : { version: result.version };
        return { chrome: { source, path, ...version }, searched };
      }
    }
    return { searched };
  }
}
