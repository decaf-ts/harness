import type { CliDriver } from "../CliDriver";
import { claudeOpen, type ClaudeSdkLoader } from "./live";
import { claudeModels } from "./models";
import { claudeStatus } from "./status";
import { claudeTurn } from "./turn";
import { claudeUsage } from "./usage";

/**
 * @description The installed `claude`, driven as a {@link CliDriver}
 * @summary Each ability is in a file of its own beside this one.
 * @class ClaudeDriver
 * @category Providers
 */
export class ClaudeDriver implements CliDriver {
  readonly id = "claude";
  readonly command = "claude";
  readonly honorsProjectInstructions = true;
  readonly hostTools = true;
  readonly vision = true;
  readonly status = claudeStatus;
  readonly models = claudeModels;
  readonly usage = claudeUsage;
  readonly turn: CliDriver["turn"];
  readonly open: NonNullable<CliDriver["open"]>;

  /** @param {ClaudeSdkLoader} [sdk] - gives the Agent SDK to the messages; a test gives its own. */
  constructor(sdk?: ClaudeSdkLoader) {
    this.turn = (request) => claudeTurn(request, sdk);
    this.open = (request) => claudeOpen(request, sdk);
  }
}
