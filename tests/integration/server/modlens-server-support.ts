import { realpathSync } from "node:fs";
import "reflect-metadata";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";

export { bootHarnessFromLib, libService, type LibToolRegistry };

export const MODLENS_PLUGIN = "@decaf-ts/harness-modlens";
export const MODLENS_TOOL = "modlens_read_image";
export const MODLENS_SKILL = "modlens";
export const MODLENS_PROMPT_SECTION = "modlens:vision-bridge";

export function modlensPluginDirectory(): string {
  return realpathSync(join(process.cwd(), "node_modules", "@decaf-ts", "harness-modlens"));
}

export interface LibPromptService {
  assemble(context?: Record<string, any>): Promise<{
    system: string;
    tools: Array<{ name: string }>;
    sections: Array<{ name: string; text: string }>;
  }>;
}

export interface LibSkillService {
  catalog(): Promise<
    Array<{ name: string; description: string; source: string; path?: string }>
  >;
  load(name: string): Promise<{
    name: string;
    content: string;
    source: string;
    path?: string;
  }>;
}

export interface ModlensProviderDescription {
  name: string;
  enabled: boolean;
  available: boolean;
  reason: string;
}

export interface LibModlensService {
  analyze(request: Record<string, any>): Promise<Record<string, any>>;
  describe(): Promise<ModlensProviderDescription[]>;
}

export async function libPrompts(): Promise<LibPromptService> {
  return libService<LibPromptService>("harness-prompts");
}

export async function libSkills(): Promise<LibSkillService> {
  return libService<LibSkillService>("harness-skills");
}

export async function libModlens(): Promise<LibModlensService> {
  return libService<LibModlensService>("harness-modlens");
}
