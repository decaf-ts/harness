import { readFileSync, realpathSync } from "node:fs";
import "reflect-metadata";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";

export { bootHarnessFromLib, libService, type LibToolRegistry };

export const FILES_PLUGIN = "@decaf-ts/harness-files";

export function filesPluginDirectory(): string {
  return realpathSync(join(process.cwd(), "node_modules", "@decaf-ts", "harness-files"));
}

/**
 * Reads the installed files plugin's manifest version from its `package.json`.
 *
 * The loader surfaces `package.json#version` verbatim, so deriving the expected
 * value from the same file keeps this suite green across plugin releases
 * instead of pinning a literal that must be bumped by hand.
 */
export function filesPluginVersion(): string {
  const pkg = JSON.parse(
    readFileSync(join(filesPluginDirectory(), "package.json"), "utf8")
  ) as { version?: string };
  return pkg.version ?? "0.0.0";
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
  create(input?: Record<string, any>): Promise<Record<string, any>>;
  sendMessage(sessionId: string, content: string): Promise<Record<string, any>>;
  whenIdle(sessionId: string): Promise<void>;
  failureOf(sessionId: string): string | undefined;
}

export interface LibSessionsService {
  createSession(input?: Record<string, any>): Promise<Record<string, any>>;
  getSession(sessionId: string): Promise<Record<string, any>>;
  history(sessionId: string): Promise<Array<Record<string, any>>>;
}

export interface LlmRequestMessage {
  role: string;
  content: string | Array<{ type?: string; text?: string }>;
  [key: string]: any;
}

export interface CapturedLlmRequest {
  messages?: LlmRequestMessage[];
  model?: string;
  [key: string]: any;
}

export async function libEventBus(): Promise<LibEventBus> {
  return libService<LibEventBus>("harness-event-bus");
}

export async function libSessionsApi(): Promise<LibSessionsApi> {
  return libService<LibSessionsApi>("harness-session-api");
}

export async function libSessions(): Promise<LibSessionsService> {
  return libService<LibSessionsService>("harness-sessions");
}

export function messageText(message: LlmRequestMessage | undefined): string {
  if (!message) return "";
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((block) => block && block.type === "text")
    .map((block) => String(block.text ?? ""))
    .join("\n");
}

export function countReferences(text: string): number {
  return text.match(/<workspace-reference /gu)?.length ?? 0;
}
