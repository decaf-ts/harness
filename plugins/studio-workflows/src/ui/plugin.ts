/**
 * @module harness-studio-workflows/ui/plugin
 * @description The studio-workflows plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/**
 * @description The studio-workflows plugin: its texts and the Workflows page.
 * @summary The pages `/studio/workflows` and `/studio/workflows/:workflowId` are routes of the application,
 * mounting the canvas; turning the plugin off leaves the page when it is open.
 * @class StudioWorkflowsPlugin
 * @extends HarnessPlugin
 */
export class StudioWorkflowsPlugin extends HarnessPlugin {
  readonly id = "studio.workflows";

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      if (/^\/studio\/workflows(?:[/?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
