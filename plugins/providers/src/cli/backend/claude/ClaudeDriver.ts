import type { CliDriver } from "../CliDriver";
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
  readonly status = claudeStatus;
  readonly models = claudeModels;
  readonly usage = claudeUsage;
  readonly turn = claudeTurn;
}
