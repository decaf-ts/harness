import { readFileSync, realpathSync } from "node:fs";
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

/**
 * Reads the installed workflow plugin's manifest version from its `package.json`.
 *
 * The loader surfaces `package.json#version` verbatim, so deriving the expected
 * value from the same file keeps this suite green across plugin releases
 * instead of pinning a literal that must be bumped by hand.
 */
export function workflowPluginVersion(): string {
  const pkg = JSON.parse(
    readFileSync(join(workflowPluginDirectory(), "package.json"), "utf8")
  ) as { version?: string };
  return pkg.version ?? "0.0.0";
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
