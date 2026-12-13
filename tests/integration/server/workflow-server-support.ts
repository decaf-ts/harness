import { realpathSync } from "node:fs";
import "reflect-metadata";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";

export { bootHarnessFromLib, libService, type LibToolRegistry };

export const WORKFLOW_PLUGIN = "@decaf-ts/harness-workflow";

export function workflowPluginDirectory(): string {
  return realpathSync(join(process.cwd(), "node_modules", "@decaf-ts", "harness-workflow"));
}

export function workflowSkillsRoot(...segments: string[]): string {
  return join(process.cwd(), "plugins", "workflow", "skills", ...segments);
}

export interface LibSessionsService {
  createSession(input?: Record<string, any>): Promise<Record<string, any>>;
  getSession(sessionId: string): Promise<Record<string, any>>;
  history(sessionId: string): Promise<Array<Record<string, any>>>;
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

export async function libSessions(): Promise<LibSessionsService> {
  return libService<LibSessionsService>("harness-sessions");
}

export async function libMockLlm(): Promise<LibMockLlmService> {
  const selector = await libService<LibLlmSelector>("harness-llm");
  return selector.providerService;
}

export async function libCore(): Promise<Record<string, any>> {
  return import(
    join(
      process.cwd(),
      "node_modules",
      "@decaf-ts",
      "core",
      "lib",
      "esm",
      "index.js"
    )
  );
}

export async function libWorkflow(): Promise<Record<string, any>> {
  return import(join(process.cwd(), "plugins", "workflow", "lib", "esm", "index.js"));
}
