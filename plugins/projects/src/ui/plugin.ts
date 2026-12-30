/**
 * @module harness-projects/ui/plugin
 * @description The projects plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { ProjectsOrchestrationGraphPanel } from "./panels";

/**
 * @description The projects plugin: its texts and its view Graph of the orchestration page.
 * @summary The panel joins `orchestration.view` with the id `projects.orchestration-graph`; the
 * board draws one tab for it while the plugin is on.
 * @class ProjectsPlugin
 * @extends HarnessPlugin
 */
export class ProjectsPlugin extends HarnessPlugin {
  readonly id = "projects";
  override readonly texts = { en, pt };
  override readonly panels = [ProjectsOrchestrationGraphPanel];

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    inject(DestroyRef).onDestroy(() => {
      if (/^\/projects(?:[/?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
