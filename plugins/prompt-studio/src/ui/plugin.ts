/**
 * @module harness-prompt-studio/ui/plugin
 * @description The Prompt Studio plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The Prompt Studio plugin: its texts and the components the studio page places.
 * @summary The pages `/studio/prompts` and `/studio/prompts/:promptId` are routes of the
 * application, mounting the workspace component; turning the plugin off leaves the page when it
 * is open.
 * @class PromptStudioPlugin
 * @extends HarnessPlugin
 */
export class PromptStudioPlugin extends HarnessPlugin {
  readonly id = "prompt-studio";
  override readonly texts = { en, pt };
  override readonly components = [
    "ngx-decaf-harness-prompt-studio-workspace",
    "ngx-decaf-harness-prompt-studio-side-menu",
    "ngx-decaf-harness-prompt-studio-row",
    "ngx-decaf-harness-prompt-studio-editor",
    "ngx-decaf-harness-evaluator-list",
    "ngx-decaf-harness-evaluator-form",
    "ngx-decaf-harness-prompt-studio-details",
    "ngx-decaf-harness-prompt-studio-model-bar",
    "ngx-decaf-harness-prompt-studio-cost-estimate",
    "ngx-decaf-harness-prompt-studio-completion-card",
    "ngx-decaf-harness-prompt-studio-variables",
    "ngx-decaf-harness-prompt-studio-project-settings",
    "ngx-decaf-harness-prompt-studio-preview",
    "ngx-decaf-harness-prompt-studio-fingerprint",
    "ngx-decaf-harness-prompt-studio-dataset",
    "ngx-decaf-harness-prompt-studio-affix-templates",
    "ngx-decaf-harness-prompt-studio-dashboard",
    "ngx-decaf-harness-prompt-studio-export-prompt",
    "ngx-decaf-harness-prompt-studio-export-completions",
  ];

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    inject(DestroyRef).onDestroy(() => {
      if (/^\/studio\/prompts(?:[/?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
