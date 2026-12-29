import type { CliDriver } from "../CliDriver";
import { codexModels } from "./models";
import { codexStatus } from "./status";
import { codexOpen, codexTurn } from "./thread";
import { codexUsage } from "./usage";

/**
 * @description The installed `codex`, driven as a {@link CliDriver}
 * @summary Each ability is in a file of its own beside this one; the program is its
 * `app-server`, JSON lines over stdio. It is not in the list of the CLIs yet.
 * @class CodexDriver
 * @category Providers
 */
export class CodexDriver implements CliDriver {
  readonly id = "codex";
  readonly command = "codex";
  readonly honorsProjectInstructions = true;
  readonly status = codexStatus;
  readonly models = codexModels;
  readonly usage = codexUsage;
  readonly turn: CliDriver["turn"] = codexTurn;
  readonly open: NonNullable<CliDriver["open"]> = codexOpen;
}
