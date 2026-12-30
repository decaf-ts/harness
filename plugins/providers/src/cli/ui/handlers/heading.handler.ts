/**
 * @module harness-providers/cli/ui/handlers/heading.handler
 * @description The refresh button over the frame of the CLIs.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessProvidersCliService } from "../services/cli.service";

/**
 * @description Handler of the refresh button
 * @summary A handler member is called on the button, which gives no injector: the quota rows of the
 * same section hand the service over when they are drawn. After a sign-in or an installation in a
 * terminal, this is how the screen sees it.
 * @class CliHeadingHandler
 * @extends NgxEventHandler
 */
export class CliHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessProvidersCliService;

  override async handleClick(): Promise<void> {
    await CliHeadingHandler.state?.refresh();
  }
}
