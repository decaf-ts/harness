import { Command } from "commander";
import { formatTable, printJson, writeOut } from "../output";
import {
  cliServices,
  parseAdapterOption,
  withCliRuntime,
  type CliRuntimeOptions,
} from "../runtime";

interface SkillsRuntimeOptions {
  persistence?: string;
  dataDir?: string;
  alias?: string;
  profile?: string;
  json?: boolean;
}

function toRuntime(options: SkillsRuntimeOptions): CliRuntimeOptions {
  return {
    profile: options.profile ?? "base",
    persistence: parseAdapterOption(options.persistence),
    persistenceRoot: options.dataDir,
    alias: options.alias,
  };
}

export function skillsCommand(): Command {
  const command = new Command()
    .name("skills")
    .description("inspect the merged skill catalog");

  command.addCommand(
    new Command()
      .name("list")
      .description("list every skill the active providers resolve")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
      .option("--json", "print the catalog as JSON")
      .action(async (options: SkillsRuntimeOptions) => {
        await withCliRuntime(toRuntime(options), async () => {
          const { skills } = cliServices();
          const catalog = await skills.catalog();
          if (options.json) {
            printJson(catalog);
            return;
          }
          writeOut(
            formatTable(catalog, [
              { header: "SKILL", value: (entry) => entry.name },
              { header: "SOURCE", value: (entry) => entry.source },
              {
                header: "DESCRIPTION",
                value: (entry) => entry.description ?? "",
              },
            ])
          );
        });
      })
  );

  command.action(() => {
    command.help();
  });

  return command;
}
