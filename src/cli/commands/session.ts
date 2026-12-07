import { Command } from "commander";
import type { SessionEvent } from "../../core/session/models";
import {
  extractMessageText,
  formatTable,
  printJson,
  writeOut,
} from "../output";
import {
  cliServices,
  parseAdapterOption,
  parseIntOption,
  resolvePrompt,
  withCliRuntime,
  type CliRuntimeOptions,
} from "../runtime";
import { executeRun, type RunOptions } from "./run";

interface SessionRuntimeOptions {
  persistence?: string;
  dataDir?: string;
  alias?: string;
  profile?: string;
}

interface ResumeOptions extends SessionRuntimeOptions {
  provider?: string;
  model?: string;
  maxSteps?: string;
  json?: boolean;
  stream?: boolean;
}

function toRuntime(options: SessionRuntimeOptions): CliRuntimeOptions {
  return {
    profile: options.profile ?? "base",
    persistence: parseAdapterOption(options.persistence),
    persistenceRoot: options.dataDir,
    alias: options.alias,
  };
}

function summarizeEvent(event: SessionEvent): string {
  const payload = event.payload as Record<string, any> | undefined;
  if (!payload) return "";
  const text =
    extractMessageText(payload.message) ||
    (typeof payload.message === "string" ? payload.message : "") ||
    (typeof payload.text === "string" ? payload.text : "");
  if (text) {
    const oneLine = text.replace(/\s+/gu, " ").trim();
    return oneLine.length > 90 ? `${oneLine.slice(0, 87)}...` : oneLine;
  }
  try {
    const json = JSON.stringify(payload);
    return json.length > 90 ? `${json.slice(0, 87)}...` : json;
  } catch {
    return "";
  }
}

export function sessionCommand(): Command {
  const command = new Command()
    .name("session")
    .description("inspect and resume durable harness sessions");

  command.addCommand(
    new Command()
      .name("list")
      .description("list persisted sessions, newest first")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
      .option("--json", "print the sessions as JSON")
      .action(async (options: SessionRuntimeOptions & { json?: boolean }) => {
        await withCliRuntime(toRuntime(options), async () => {
          const { sessions } = cliServices();
          const rows = await sessions.listSessions();
          if (options.json) {
            printJson(
              rows.map((row) => ({
                sessionId: row.sessionId,
                title: row.title,
                model: row.model,
                status: row.status,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
              }))
            );
            return;
          }
          writeOut(
            formatTable(rows, [
              { header: "SESSION", value: (row) => row.sessionId },
              { header: "TITLE", value: (row) => row.title ?? "" },
              { header: "MODEL", value: (row) => row.model ?? "" },
              { header: "STATUS", value: (row) => row.status ?? "" },
              {
                header: "CREATED",
                value: (row) =>
                  row.createdAt ? new Date(row.createdAt).toISOString() : "",
              },
            ])
          );
        });
      })
  );

  command.addCommand(
    new Command()
      .name("show")
      .description("print the durable event log for one session")
      .argument("<sessionId>", "session id to read")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
      .option("--json", "print the raw events as JSON")
      .action(
        async (
          sessionId: string,
          options: SessionRuntimeOptions & { json?: boolean }
        ) => {
          await withCliRuntime(toRuntime(options), async () => {
            const { sessions } = cliServices();
            const events = await sessions.history(sessionId);
            if (options.json) {
              printJson(events);
              return;
            }
            writeOut(
              formatTable(events, [
                { header: "SEQ", value: (event) => String(event.seq) },
                { header: "TYPE", value: (event) => event.type },
                {
                  header: "TIME",
                  value: (event) =>
                    event.ts ? new Date(event.ts).toISOString() : "",
                },
                { header: "SUMMARY", value: summarizeEvent },
              ])
            );
          });
        }
      )
  );

  command.addCommand(
    new Command()
      .name("resume")
      .description("run another turn in an existing session")
      .argument("<sessionId>", "session id to resume")
      .argument("[prompt...]", "prompt text; reads stdin when omitted")
      .option("-p, --provider <provider>", "LLM provider id")
      .option("-m, --model <model>", "model id override")
      .option("--max-steps <count>", "maximum agent steps for the turn")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
      .option("--json", "print a machine-readable outcome object")
      .option("--no-stream", "buffer assistant text instead of streaming deltas")
      .action(
        async (
          sessionId: string,
          promptParts: string[],
          options: ResumeOptions
        ) => {
          const prompt = await resolvePrompt(promptParts);
          const runOptions: RunOptions = {
            prompt,
            sessionId,
            createSession: false,
            provider: options.provider,
            model: options.model,
            maxSteps: parseIntOption(options.maxSteps, "--max-steps"),
            persistence: parseAdapterOption(options.persistence),
            persistenceRoot: options.dataDir,
            alias: options.alias,
            profile: options.profile,
            json: options.json,
            stream: options.stream,
          };
          await executeRun(runOptions);
        }
      )
  );

  command.action(() => {
    command.help();
  });

  return command;
}
