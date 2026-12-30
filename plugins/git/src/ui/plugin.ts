/**
 * @module harness-git/ui/plugin
 * @description The git plugin in the browser.
 */
import { inject } from "@angular/core";
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { ProvidersClient } from "@decaf-ts/harness-providers/ui/shell";
import { providerModelOptions, SELECT_DEFAULT_VALUE } from "@decaf-ts/harness-plugin-sdk/utils";
import { GitSettings, setGitCommitModelOptions } from "../shared/models/GitSettings";
import { DcfHarnessGitHostService } from "./helpers/host.service";
import { DcfHarnessGitInfoService } from "./helpers/info.service";
import { DcfHarnessGitPullRequestStore } from "./helpers/pull-request.service";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { GIT_PANELS } from "./panels";
import { GIT_HOST } from "./transport/git-host";

/** Fields of the form the server takes: `id`, `enabled` and the diff masking are not set by it. */
const FORM_FIELDS = [
  "autoIsolate",
  "autoBaseline",
  "worktreesPath",
  "agentTool",
  "commitAiEnabled",
  "commitModel",
] as const;

/** The Changes and Diff tabs, the branch selector, the isolation of new sessions, the branch and changes of the session info box and the settings section. */
export class GitPlugin extends HarnessPlugin {
  readonly id = "git";
  override readonly settingsGroup = "tools";
  override readonly settings = GitSettings;
  override readonly panels = GIT_PANELS;
  /** Screens a page may place by hand: they inject the services of the plugin (`GIT_HOST`, the info and pull-request ones). */
  override readonly components = [
    "ngx-decaf-harness-git-pull-request",
    "ngx-decaf-harness-git-pull-request-button",
    "ngx-decaf-harness-git-branch-line",
    "ngx-decaf-harness-git-changes-summary",
  ];
  override readonly texts = { en, pt };
  override readonly providers = [
    DcfHarnessGitHostService,
    { provide: GIT_HOST, useExisting: DcfHarnessGitHostService },
    DcfHarnessGitInfoService,
    DcfHarnessGitPullRequestStore,
  ];
  override readonly sections = [
    {
      key: "worktrees",
      title: "settings.menu.worktrees",
      icon: "ti-git-branch",
      order: 30,
      group: "data" as const,
      layout: () => import("./layout/WorktreesLayoutModel").then((m) => m.WorktreesLayoutModel),
    },
  ];

  /** Builds the host: a new session asks it first, whether or not a git screen was opened. */
  override start(): void {
    inject(DcfHarnessGitHostService);
  }

  /** Also reads the models the commit-message select offers. */
  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    const [stored, providers] = await Promise.all([
      super.loadSettings(api),
      // The providers plugin may be off: the select then keeps the default and the stored model.
      new ProvidersClient(api.baseUrl, { token: api.token }).available().catch(() => []),
    ]);
    setGitCommitModelOptions(
      providerModelOptions(providers, (provider, model) => `${provider}/${model}`, {
        defaultText: "harness.git.settings.commitModel.options.default",
        // A stored pick the catalogue no longer lists stays visible and selectable.
        stored: stored["commitModel"] as string,
      })
    );
    return stored;
  }

  /**
   * Sends the fields of the form as typed, for the server to refuse. A commit model the form does not
   * give (its field is hidden while commit messages are off) is left as stored.
   */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const filled = this.withDefaults(values, { autoBaseline: "current", commitModel: SELECT_DEFAULT_VALUE });
    return super.saveSettings(
      api,
      Object.fromEntries(
        FORM_FIELDS.map((field) => [field, filled[field]]).filter(
          ([field, value]) => value !== undefined && value !== null && !(field === "commitModel" && value === "")
        )
      )
    );
  }
}
