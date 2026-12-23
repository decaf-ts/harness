import type { CliDriver } from "./CliDriver";
import { ClaudeDriver } from "./claude/ClaudeDriver";

/** A CLI the harness knows, with the name shown to people. */
export interface KnownCli {
  label: string;
  driver: CliDriver;
}

/** Every CLI the harness knows. The only file outside a driver folder that names one. */
export const KNOWN_CLIS: readonly KnownCli[] = [
  { label: "Claude Code", driver: new ClaudeDriver() },
];
