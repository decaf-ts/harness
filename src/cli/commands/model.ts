import { Command } from "commander";
import { formatTable, printJson, writeOut } from "../output";
import {
  cliServices,
  parseAdapterOption,
  withCliRuntime,
  type CliRuntimeOptions,
} from "../runtime";

interface ModelRuntimeOptions {
  persistence?: string;
  dataDir?: string;
  alias?: string;
  profile?: string;
  json?: boolean;
}

function toRuntime(options: ModelRuntimeOptions): CliRuntimeOptions {
  return {
    profile: options.profile ?? "base",
    persistence: parseAdapterOption(options.persistence),
    persistenceRoot: options.dataDir,
    alias: options.alias,
  };
}

export function modelCommand(): Command {
  const command = new Command()
    .name("model")
    .description("inspect the configured LLM providers and models");

  command.addCommand(
    new Command()
      .name("list")
      .description("list selectable providers and their models")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
      .option("--json", "print the providers as JSON")
      .action(async (options: ModelRuntimeOptions) => {
        await withCliRuntime(toRuntime(options), async () => {
          const { llm } = cliServices();
          const providers = llm.providers();
          if (options.json) {
            printJson(providers);
            return;
          }
          writeOut(
            formatTable(providers, [
              { header: "PROVIDER", value: (entry) => entry.id },
              { header: "LABEL", value: (entry) => entry.label ?? "" },
              {
                header: "DEFAULT",
                value: (entry) => entry.defaultModel ?? "",
              },
              {
                header: "MODELS",
                value: (entry) => (entry.models ?? []).join(", "),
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
