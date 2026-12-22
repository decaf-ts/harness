import { Command } from "commander";
import {
  HEADLESS_PROFILE,
  executeHeadless,
  type HeadlessRunOptions,
  type HeadlessRunOutcome,
} from "../headless";
import {
  parseAdapterOption,
  parseIntOption,
  resolvePrompt,
} from "../runtime";

export type RunOptions = HeadlessRunOptions;
export type RunOutcome = HeadlessRunOutcome;

interface RunCommandOptions {
  session?: string;
  title?: string;
  provider?: string;
  model?: string;
  maxSteps?: string;
  persistence?: string;
  dataDir?: string;
  alias?: string;
  profile?: string;
  json?: boolean;
  stream?: boolean;
}

export async function executeRun(options: RunOptions): Promise<RunOutcome> {
  return executeHeadless(options);
}

function toRunOptions(
  promptParts: string[],
  options: RunCommandOptions
): Promise<RunOptions> {
  return resolvePrompt(promptParts).then((prompt) => ({
    prompt,
    sessionId: options.session,
    title: options.title,
    provider: options.provider,
    model: options.model,
    maxSteps: parseIntOption(options.maxSteps, "--max-steps"),
    persistence: parseAdapterOption(options.persistence),
    persistenceRoot: options.dataDir,
    alias: options.alias,
    profile: options.profile,
    json: options.json,
    stream: options.stream,
  }));
}

export function runCommand(): Command {
  return new Command()
    .name("run")
    .description(
      "run one headless agent turn and exit (one-shot; no server or port)"
    )
    .argument("[prompt...]", "prompt text; reads stdin when omitted")
    .option("-s, --session <id>", "resume or open a session with this id")
    .option("-t, --title <title>", "session title for a new session")
    .option("-p, --provider <provider>", "LLM provider id: a registered one, or mock")
    .option("-m, --model <model>", "model id override")
    .option("--max-steps <count>", "maximum agent steps for the turn")
    .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
    .option("--data-dir <path>", "persistence root for the fs adapter")
    .option("--alias <alias>", "persistence adapter alias")
    .option("--profile <name>", "built-in profile to mount", HEADLESS_PROFILE)
    .option("--json", "print a machine-readable outcome object")
    .option("--no-stream", "buffer assistant text instead of streaming deltas")
    .action(async (promptParts: string[], options: RunCommandOptions) => {
      const runOptions = await toRunOptions(promptParts, options);
      await executeRun(runOptions);
    });
}
