/**
 * @module harness-commands/ui/transport/token
 * @description How the commands screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { CustomCommandsClient } from "./client";

/** The requests of the screen; the chat only expands a line, with its own client. */
export type CommandsTransport = Omit<CustomCommandsClient, "expand">;

/**
 * @description The transport of the commands plugin
 * @summary The client on the address and token the application gives to the harness components;
 * provide another one to replace it.
 * @const COMMANDS_TRANSPORT
 */
export const COMMANDS_TRANSPORT = new InjectionToken<CommandsTransport>("COMMANDS_TRANSPORT", {
  providedIn: "root",
  factory: () =>
    new CustomCommandsClient(
      inject(HARNESS_UI_API_BASE),
      inject(HARNESS_UI_API_TOKEN, { optional: true })?.()
    ),
});
