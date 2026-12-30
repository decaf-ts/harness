/**
 * @module harness-session-auto-resume/ui/plugin
 * @description The session-auto-resume plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class SessionAutoResumePlugin extends HarnessPlugin {
  readonly id = "session-auto-resume";
}
