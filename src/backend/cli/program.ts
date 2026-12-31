import { Command } from "commander";
import { Logging, LogLevel } from "@decaf-ts/logging";
import { accountCommand } from "./commands/account";
import { configCommand } from "./commands/config";
import { modelCommand } from "./commands/model";
import { pluginCommand } from "./commands/plugin";
import { runCommand } from "./commands/run";
import { serveCommand, webCommand } from "./commands/serve";
import { sessionCommand } from "./commands/session";
import { skillsCommand } from "./commands/skills";

export const HARNESS_CLI_VERSION = "0.1.0";

export interface CreateHarnessCliOptions {
  exitOverride?: boolean;
}

export function resolveCliLogLevel(): LogLevel {
  const configured = process.env.HARNESS__LOGGING__LEVEL;
  if (configured) {
    const normalized = configured.toLowerCase();
    const levels = Object.values(LogLevel) as string[];
    if (levels.includes(normalized)) return normalized as LogLevel;
  }
  return LogLevel.warn;
}

export function configureCliLogging(): void {
  Logging.setConfig({ level: resolveCliLogLevel() });
}

export function createHarnessCli(
  options: CreateHarnessCliOptions = {}
): Command {
  configureCliLogging();
  const program = new Command();
  program
    .name("harness")
    .description(
      "decaf harness command line: serve the API, run a headless turn, inspect sessions, models, skills, plugins and configuration"
    )
    .version(HARNESS_CLI_VERSION, "-V, --version", "output the version number")
    .showHelpAfterError();

  program.addCommand(accountCommand());
  program.addCommand(serveCommand());
  program.addCommand(webCommand());
  program.addCommand(runCommand());
  program.addCommand(sessionCommand());
  program.addCommand(modelCommand());
  program.addCommand(skillsCommand());
  program.addCommand(pluginCommand());
  program.addCommand(configCommand());

  if (options.exitOverride !== false) {
    program.exitOverride();
  }

  return program;
}
