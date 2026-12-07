import type { Context } from "@decaf-ts/core";
import type { EventBus, NextHandler } from "../events/EventBus";
import {
  renderPrompt,
  type PromptAssembly,
  type SystemPromptService,
} from "../prompt/SystemPromptService";
import type { SessionLogService } from "../session/SessionLogService";
import {
  FileReferenceLoader,
} from "./file-references";
import {
  InstructionContextLoader,
} from "./instructions";
import { TimeContextService } from "./time-context";
import type {
  FileReferenceLoadOptions,
  InstructionLoadOptions,
} from "./types";

export const TIME_CONTEXT_SECTION = "harness:context:time";
export const FILE_REFERENCE_CONTEXT = "harness:context:file-references";
export const FILE_REFERENCE_CONTEXT_ORDER = 80;

export const FILE_REFERENCE_GUIDANCE =
  "The harness resolves workspace file references written as @path. References are confined to the workspace root, deduplicated by resolved path and trimmed content, and bounded by a per-file and total byte budget; traversal, absolute or out-of-workspace paths, and oversized files are rejected.";

export interface ContextWiringTarget {
  readonly context: Context<any>;
  readonly bus: EventBus;
  readonly sessions: SessionLogService;
  readonly prompts: SystemPromptService;
  effect(disposer: () => void): void;
}

export interface ContextLoaderWiringOptions {
  workspaceRoot: string;
  cwd?: string;
  instruction?: Omit<InstructionLoadOptions, "workspaceRoot" | "cwd">;
  fileReferences?: Omit<FileReferenceLoadOptions, "workspaceRoot">;
  timeZone?: string;
  enableInstructions?: boolean;
  enableTimeContext?: boolean;
  enableFileReferenceContext?: boolean;
}

export interface RegisteredContextLoaders {
  instructions: InstructionContextLoader;
  fileReferences: FileReferenceLoader;
  time: TimeContextService;
}

interface StepPrePayload {
  sessionId?: string;
  assembly?: PromptAssembly;
  [key: string]: any;
}

export async function registerContextLoaders(
  target: ContextWiringTarget,
  options: ContextLoaderWiringOptions
): Promise<RegisteredContextLoaders> {
  const instructions = new InstructionContextLoader({
    workspaceRoot: options.workspaceRoot,
    cwd: options.cwd,
    ...options.instruction,
  });
  if (options.enableInstructions !== false) {
    const result = await instructions.load();
    for (const section of result.sections) {
      target.effect(target.prompts.section(section, target.context));
    }
  }

  const fileReferences = new FileReferenceLoader({
    workspaceRoot: options.workspaceRoot,
    ...options.fileReferences,
  });
  if (options.enableFileReferenceContext !== false) {
    target.effect(
      target.prompts.addContext(
        {
          name: FILE_REFERENCE_CONTEXT,
          order: FILE_REFERENCE_CONTEXT_ORDER,
          text: FILE_REFERENCE_GUIDANCE,
          interpolate: false,
        },
        target.context
      )
    );
  }

  const time = new TimeContextService({
    sessions: target.sessions,
    timeZone: options.timeZone,
  });
  if (options.enableTimeContext !== false) {
    const handler = async (
      payload: StepPrePayload,
      next: NextHandler<StepPrePayload>
    ): Promise<StepPrePayload> => {
      if (!payload || !payload.assembly || !payload.sessionId) return next();
      try {
        const context = await time.resolve(payload.sessionId);
        const text = time.render(context);
        const sections = payload.assembly.sections.filter(
          (section) => section.name !== TIME_CONTEXT_SECTION
        );
        sections.push({
          name: TIME_CONTEXT_SECTION,
          text,
          interpolate: false,
        });
        return next({
          ...payload,
          assembly: {
            ...payload.assembly,
            sections,
            system: renderPrompt({
              sections,
              contexts: payload.assembly.contexts,
              variables: payload.assembly.variables,
              tools: payload.assembly.tools,
            }),
          },
        });
      } catch {
        return next();
      }
    };
    target.effect(
      target.bus.register("agent/pre-step", "waterfall", handler, target.context)
    );
  }

  return { instructions, fileReferences, time };
}
