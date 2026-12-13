import { readFileSync, realpathSync } from "node:fs";
import "reflect-metadata";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";

export { bootHarnessFromLib, libService, type LibToolRegistry };

export const MEMORY_PLUGIN = "@decaf-ts/harness-memory";

export function memoryPluginDirectory(): string {
  return realpathSync(join(process.cwd(), "node_modules", "@decaf-ts", "harness-memory"));
}

/**
 * Reads the installed memory plugin's manifest version from its `package.json`.
 *
 * The loader surfaces `package.json#version` verbatim, so deriving the expected
 * value from the same file keeps this suite green across plugin releases
 * instead of pinning a literal that must be bumped by hand.
 */
export function memoryPluginVersion(): string {
  const pkg = JSON.parse(
    readFileSync(join(memoryPluginDirectory(), "package.json"), "utf8")
  ) as { version?: string };
  return pkg.version ?? "0.0.0";
}

export interface LibMemoryService {
  remember(input: Record<string, any>, sessionId?: string): Promise<any>;
  records(layer: string, sessionId?: string): Promise<any[]>;
  recall(input: Record<string, any>, sessionId?: string): Promise<any[]>;
  snapshot(sessionId: string): Promise<any>;
  revision(layer: string, sessionId?: string): Promise<string>;
  skillEntries(layer: string): Promise<any[]>;
  saveSkill(
    name: string,
    content: string,
    layer: string
  ): Promise<any>;
}

export interface LibMemoryViews {
  configure(configuration: Record<string, any>): void;
  compose(scope: Record<string, any>): Promise<any>;
  current(sessionId: string): any;
  render(view: any): string;
  executeRoute(request: Record<string, any>): Promise<any>;
  executeAction(request: Record<string, any>): Promise<any>;
}

export interface LibMemoryProviders {
  registerProvider(definition: any, options?: Record<string, any>): () => void;
  describe(): Array<Record<string, any>>;
  listSources(): Array<Record<string, any>>;
  getSource(key: string): any;
}

export interface LibMemorySnapshots {
  build(sessionId: string): Promise<any>;
  render(snapshot: any): string;
}

export interface LibEventBus {
  register<C>(
    event: string,
    mode: "emit" | "parallel" | "serial" | "waterfall" | "bail",
    handler: (payload: C, next: (value?: C) => C | Promise<C>) => unknown
  ): () => void;
  dispatch<C>(event: string, payload: C): Promise<C>;
}

export interface LibSessionsApi {
  whenIdle(sessionId: string): Promise<void>;
  failureOf(sessionId: string): string | undefined;
  sendMessage(sessionId: string, content: string): Promise<Record<string, any>>;
}

export interface LibPromptService {
  assemble(context?: Record<string, any>): Promise<{
    system: string;
    tools: Array<{ name: string }>;
    sections: Array<{ name: string; text: string }>;
  }>;
}

export interface LibMockLlmService {
  enqueue(response: Record<string, any>): void;
  pendingResponses: number;
}

export interface LibLlmSelector {
  provider: string;
  modelName: string;
  providerService: LibMockLlmService;
}

export interface LlmRequestMessage {
  role: string;
  content: string | Array<{ type?: string; text?: string }>;
  [key: string]: any;
}

export interface CapturedLlmRequest {
  messages?: LlmRequestMessage[];
  [key: string]: any;
}

/**
 * Pre-imports the memory package entrypoint before the server boots.
 *
 * SAA-2053 finding: `plugins/memory/src/bundle.ts` imports
 * `MemorySnapshotService` and `MemoryViewService` only in type positions, so
 * `tsc` elides those imports from `lib/esm/bundle.js` and the bundle's
 * `Service.get("harness-memory-views" | "harness-memory-snapshots")` throws
 * during activation. Importing the package entrypoint here registers the same
 * service classes, letting the behaviour suites exercise the View/Snapshot
 * surface while the bundle import defect is open. The strict
 * `memory-plugin-activation.test.ts` proves the real loader failure; remove
 * this helper call once the bundle references those services at runtime.
 */
export async function primeMemoryPackage(): Promise<void> {
  await import(
    pathToFileURL(
      join(process.cwd(), "plugins", "memory", "lib", "esm", "index.js")
    ).href
  );
}

export async function libMemory(): Promise<LibMemoryService> {
  return libService<LibMemoryService>("harness-memory");
}

export async function libMemoryViews(): Promise<LibMemoryViews> {
  return libService<LibMemoryViews>("harness-memory-views");
}

export async function libMemoryProviders(): Promise<LibMemoryProviders> {
  return libService<LibMemoryProviders>("harness-memory-providers");
}

export async function libMemorySnapshots(): Promise<LibMemorySnapshots> {
  return libService<LibMemorySnapshots>("harness-memory-snapshots");
}

export async function libEventBus(): Promise<LibEventBus> {
  return libService<LibEventBus>("harness-event-bus");
}

export async function libSessionsApi(): Promise<LibSessionsApi> {
  return libService<LibSessionsApi>("harness-session-api");
}

export async function libPrompts(): Promise<LibPromptService> {
  return libService<LibPromptService>("harness-prompts");
}

export async function libMockLlm(): Promise<LibMockLlmService> {
  const selector = await libService<LibLlmSelector>("harness-llm");
  return selector.providerService;
}

export function messageText(message: LlmRequestMessage | undefined): string {
  if (!message) return "";
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((block) => block && block.type === "text")
    .map((block) => String(block.text ?? ""))
    .join("\n");
}

export function systemText(request: CapturedLlmRequest | undefined): string {
  if (!request) return "";
  const system = [...(request.messages ?? [])]
    .reverse()
    .find((message) => message.role === "system");
  return messageText(system);
}
