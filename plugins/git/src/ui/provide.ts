/**
 * @module harness-git/ui/provide
 * @description The one provider the application adds for the git plugin.
 */
import { type EnvironmentProviders, inject, makeEnvironmentProviders, provideAppInitializer } from "@angular/core";
import { addPluginTexts } from "@harness/ui";
import { DcfHarnessGitHostService, GIT_FILE_OPENER, type GitFileOpener } from "./helpers/host.service";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { GIT_HOST } from "./transport/git-host";

/** What the application gives to the git plugin. */
export interface HarnessGitOptions {
  /** How to open a workspace file; without it the git screens draw no control for it. */
  readonly fileOpener?: GitFileOpener;
}

/**
 * @description Registers the git plugin in the application: its host, its texts and the isolation of new sessions
 * @summary The host is built at start: a new session asks it first, whether or not a git screen was opened.
 * @param {HarnessGitOptions} [options] - what the application gives to the plugin.
 * @returns {EnvironmentProviders} the providers.
 * @function provideHarnessGit
 */
export function provideHarnessGit(options: HarnessGitOptions = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    ...(options.fileOpener ? [{ provide: GIT_FILE_OPENER, useValue: options.fileOpener }] : []),
    { provide: GIT_HOST, useExisting: DcfHarnessGitHostService },
    provideAppInitializer(() => {
      addPluginTexts({ en, pt });
      inject(DcfHarnessGitHostService);
    }),
  ]);
}
