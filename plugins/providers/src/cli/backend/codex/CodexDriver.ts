import type { CliDriver } from "../CliDriver";
import { notMade } from "../not-made";
import { codexModels } from "./models";
import { codexStatus } from "./status";
import { codexUsage } from "./usage";

/**
 * @description The installed `codex`, driven as a {@link CliDriver}
 * @summary Each ability is in a file of its own beside this one; the program is its
 * `app-server`, JSON lines over stdio. It is not in the list of the CLIs yet, and its messages are
 * not made in this slice.
 * @class CodexDriver
 * @category Providers
 */
export class CodexDriver implements CliDriver {
  readonly id = "codex";
  readonly command = "codex";
  readonly status = codexStatus;
  readonly models = codexModels;
  readonly usage = codexUsage;
  readonly turn: CliDriver["turn"];

  constructor() {
    this.turn = () => {
      throw notMade("The Codex turn");
    };
  }
}
