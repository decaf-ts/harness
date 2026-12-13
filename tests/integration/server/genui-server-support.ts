import { readFileSync, realpathSync } from "node:fs";
import "reflect-metadata";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";

export { bootHarnessFromLib, libService, type LibToolRegistry };

export const GENUI_PLUGIN = "@decaf-ts/harness-genui";

export function genuiPluginDirectory(): string {
  return realpathSync(join(process.cwd(), "node_modules", "@decaf-ts", "harness-genui"));
}

/**
 * Reads the installed genui plugin's manifest version from its `package.json`.
 *
 * The loader surfaces `package.json#version` verbatim, so deriving the expected
 * value from the same file keeps this suite green across plugin releases
 * instead of pinning a literal that must be bumped by hand.
 */
export function genuiPluginVersion(): string {
  const pkg = JSON.parse(
    readFileSync(join(genuiPluginDirectory(), "package.json"), "utf8")
  ) as { version?: string };
  return pkg.version ?? "0.0.0";
}

export interface LibSessionsService {
  createSession(input?: Record<string, any>): Promise<Record<string, any>>;
  getSession(sessionId: string): Promise<Record<string, any>>;
  history(sessionId: string): Promise<Array<Record<string, any>>>;
}

export interface LibSessionsApi {
  whenIdle(sessionId: string): Promise<void>;
  failureOf(sessionId: string): string | undefined;
  sendMessage(sessionId: string, content: string): Promise<Record<string, any>>;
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

export interface LibPromptService {
  assemble(context?: Record<string, any>): Promise<{
    system: string;
    tools: Array<{ name: string }>;
    sections: Array<{ name: string; text: string }>;
  }>;
}

export interface LibSkillService {
  catalog(): Promise<Array<{ name: string; description: string; source: string; path?: string }>>;
  load(name: string): Promise<{ name: string; content: string } | undefined>;
}

export interface LibGenuiAssetService {
  configure(directory: string): void;
  read(file: string): Promise<{ body: Buffer; etag: string; contentType: string }>;
}

export async function libSessions(): Promise<LibSessionsService> {
  return libService<LibSessionsService>("harness-sessions");
}

export async function libSessionsApi(): Promise<LibSessionsApi> {
  return libService<LibSessionsApi>("harness-session-api");
}

export async function libMockLlm(): Promise<LibMockLlmService> {
  const selector = await libService<LibLlmSelector>("harness-llm");
  return selector.providerService;
}

export async function libPrompts(): Promise<LibPromptService> {
  return libService<LibPromptService>("harness-prompts");
}

export async function libSkills(): Promise<LibSkillService> {
  return libService<LibSkillService>("harness-skills");
}

export async function libGenuiAssets(): Promise<LibGenuiAssetService> {
  return libService<LibGenuiAssetService>("harness-genui-assets");
}
