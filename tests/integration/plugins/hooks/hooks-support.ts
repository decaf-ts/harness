import "reflect-metadata";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { postJson } from "../../server/server-support";
import {
  bootHarnessFromLib,
  libService,
} from "../../server/terminal-server-support";

export const HOOKS_PLUGIN = "@decaf-ts/harness-hooks";

export interface HookScript {
  scriptPath: string;
  logPath: string;
  command: string;
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Writes a Node hook script inside the hook directory. The body runs with
 * `payload` (parsed stdin JSON), `raw` (stdin text), `log(entry)` (appends a
 * JSON line to the script's log file), `fs`, and `process` in scope.
 */
export function writeHookScript(
  directory: string,
  name: string,
  body: string
): HookScript {
  mkdirSync(directory, { recursive: true });
  const scriptPath = join(directory, name);
  const logPath = join(directory, `${name}.log`);
  writeFileSync(
    scriptPath,
    [
      "const fs = require('fs');",
      "let raw = '';",
      "process.stdin.setEncoding('utf8');",
      "process.stdin.on('data', (c) => { raw += c; });",
      "process.stdin.on('end', () => {",
      "  let payload = {};",
      "  try { payload = JSON.parse(raw); } catch {}",
      `  const log = (entry) => fs.appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(entry) + '\\n');`,
      `  ${body}`,
      "});",
      "",
    ].join("\n"),
    "utf8"
  );
  return {
    scriptPath,
    logPath,
    command: `${shellQuote(process.execPath)} ${shellQuote(scriptPath)}`,
  };
}

export function readHookLog(logPath: string): Array<Record<string, any>> {
  if (!existsSync(logPath)) return [];
  return readFileSync(logPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, any>);
}

export function clearHookLog(logPath: string): void {
  writeFileSync(logPath, "", "utf8");
}

export function hookConfig(
  sources: Array<{
    id?: string;
    scope?: "user" | "project";
    dialect?: "claude-code" | "codex";
    path: string;
  }>,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    enabled: true,
    defaultTimeoutSec: 30,
    stderrSummaryMaxChars: 500,
    maxStopContinuations: 3,
    envPassthrough: [],
    projectDir: "",
    pluginRoot: "",
    sources: sources.map((source, index) => ({
      id: source.id ?? `test-source-${index}`,
      scope: source.scope ?? "user",
      dialect: source.dialect ?? "claude-code",
      path: source.path,
    })),
    ...overrides,
  };
}

export function writeConfigFile(
  directory: string,
  name: string,
  config: Record<string, unknown>
): string {
  mkdirSync(directory, { recursive: true });
  const file = join(directory, name);
  writeFileSync(file, JSON.stringify(config, null, 2), "utf8");
  return file;
}

export async function configureHooks(
  server: any,
  settings: Record<string, unknown>
): Promise<void> {
  await server.loader.updateConfig(HOOKS_PLUGIN, settings, { merge: false });
}

export interface TurnResult {
  sessionId: string;
  requests: Array<Record<string, any>>;
  events: Array<Record<string, any>>;
  failure?: string;
  message?: string;
}

export async function createSession(baseUrl: string): Promise<string> {
  const created = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
    title: "hooks integration",
  });
  expect(created.status).toBeLessThan(400);
  return String(created.body.sessionId);
}

export async function mockLlm(): Promise<{
  enqueue(response: Record<string, any>): void;
}> {
  const selector = await libService<any>("harness-llm");
  return selector.providerService;
}

export async function eventBus(): Promise<{
  register(
    event: string,
    mode: "emit" | "serial" | "bail" | "waterfall",
    handler: (payload: any, next: any) => any
  ): () => void;
}> {
  return libService("harness-event-bus");
}

export async function runTurn(
  baseUrl: string,
  prompt: string,
  responses: Array<Record<string, any>>,
  options: { sessionId?: string } = {}
): Promise<TurnResult> {
  const sessionId = options.sessionId ?? (await createSession(baseUrl));
  const llm = await mockLlm();
  for (const response of responses) llm.enqueue(response);
  const bus = await eventBus();
  const requests: Array<Record<string, any>> = [];
  const dispose = bus.register("agent/request", "serial", (payload: any) => {
    requests.push(JSON.parse(JSON.stringify(payload)));
    return payload;
  });
  try {
    const sent = await postJson<Record<string, any>>(
      `${baseUrl}/sessions/${sessionId}/messages`,
      { content: prompt }
    );
    expect(sent.status).toBeLessThan(400);
    const api = await libService<any>("harness-session-api");
    await api.whenIdle(sessionId);
    const failure =
      typeof api.failureOf === "function" ? api.failureOf(sessionId) : undefined;
    const sessions = await libService<any>("harness-sessions");
    const events = await sessions.history(sessionId);
    return { sessionId, requests, events, failure };
  } finally {
    dispose();
  }
}

export function messageText(message: Record<string, any> | undefined): string {
  if (!message) return "";
  const content = message.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((block) => block && (block.type === undefined || block.type === "text"))
      .map((block) => String(block.text ?? ""))
      .join("");
  }
  return "";
}

export function streamText(events: Array<Record<string, any>>): string {
  return events
    .filter((event) => event.type === "assistant/message")
    .map((event) => messageText(event.payload?.message))
    .join("\n");
}

export async function bootHooksServer(extraEnabled: string[] = []): Promise<{
  server: any;
  baseUrl: string;
  close(): Promise<void>;
}> {
  const server = await bootHarnessFromLib({
    persistence: { adapter: "ram", alias: `hooks-int-${Date.now()}` },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [],
    enabledPlugins: [HOOKS_PLUGIN, ...extraEnabled],
  });
  const address = server.app.getHttpServer().address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, baseUrl, close: () => server.close() };
}

export function toolCallTurn(
  id: string,
  name: string,
  args: Record<string, unknown>
): Record<string, any> {
  return {
    toolCalls: [
      { id, name, arguments: JSON.stringify(args) },
    ],
    finishReason: "tool-calls",
  };
}

export function stopTurn(text = "done"): Record<string, any> {
  return { text, finishReason: "stop" };
}
