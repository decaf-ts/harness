/**
 * @module harness-chat/ui/plugin
 * @description The chat plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** The chat: no settings and no panel yet. */
export class ChatPlugin extends HarnessPlugin {
  readonly id = "chat";
}
