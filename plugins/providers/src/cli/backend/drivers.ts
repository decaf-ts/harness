import { CLIS } from "../../shared/clis";
import type { CliDriver } from "./CliDriver";
import { ClaudeDriver } from "./claude/ClaudeDriver";
import { CodexDriver } from "./codex/CodexDriver";

/** A CLI the harness knows, with the name shown to people. */
export interface KnownCli {
  label: string;
  driver: CliDriver;
}

/** The driver of each CLI of the shared list. */
const DRIVERS: Readonly<Record<string, () => CliDriver>> = {
  claude: () => new ClaudeDriver(),
  codex: () => new CodexDriver(),
};

/** Every CLI the harness knows. The only file outside a driver folder that names one. */
export const KNOWN_CLIS: readonly KnownCli[] = CLIS.map(({ id, label }) => ({
  label,
  driver: DRIVERS[id](),
}));
