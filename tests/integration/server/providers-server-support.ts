import "reflect-metadata";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libService,
} from "./terminal-server-support";

export { bootHarnessFromLib, libService };

/** The allowlisted package name the provider plugin registers under. */
export const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";

/** Resolves the workspace symlink for the providers plugin. */
export function providersPluginDirectory(): string {
  return realpathSync(
    join(process.cwd(), "node_modules", "@decaf-ts", "harness-providers")
  );
}

/** Structural view of the live LLM selector the server booted. */
export interface LibLlm {
  provider: string;
  modelName: string;
  ready: boolean;
  hasProvider(providerId: string): boolean;
  providers(): Array<{ id: string; models: string[] }>;
  defaultSelectionSnapshot?: { provider: string; model: string };
  selectProvider(
    providerId: string,
    options?: Record<string, any>
  ): Promise<{ id: string; models: string[] }>;
  setDefaultSelection(selection?: {
    provider?: string;
    model?: string;
  }): void;
}

/** Resolves the live `harness-llm` selector from the booted lib tree. */
export function libLlm(): Promise<LibLlm> {
  return libService<LibLlm>("harness-llm");
}
