import { CommanderError } from "commander";
import { writeErr } from "./output";
import { createHarnessCli } from "./program";

const ZERO_EXIT_CODES = new Set([
  "commander.helpDisplayed",
  "commander.version",
  "commander.help",
]);

export async function runCli(argv: string[] = process.argv): Promise<number> {
  const program = createHarnessCli();
  try {
    await program.parseAsync(argv);
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (ZERO_EXIT_CODES.has(error.code) || error.exitCode === 0) return 0;
      return error.exitCode || 1;
    }
    const message = error instanceof Error ? error.message : String(error);
    writeErr(`harness: ${message}`);
    return 1;
  }
}
