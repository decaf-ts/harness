import type { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type { EventBus, NextHandler } from "../events/EventBus";
import {
  renderPrompt,
  type PromptAssembly,
  type SystemPromptService,
} from "../prompt/SystemPromptService";
import type { SessionLogService } from "../session/SessionLogService";
import type { LlmRequest } from "../llm/LlmService";
import {
  FileReferenceLoader,
} from "./file-references";
import {
  conversationInstructionLoader,
  loadConversationInstructions,
  resolveConversationFolder,
  type ConversationInstructionLoader,
  type ConversationInstructionOptions,
} from "./instructions";
import {
  LatestReminderService,
  LATEST_REMINDER_REQUEST_CHANNEL,
  registerLatestReminderEventType,
} from "./latest-reminder";
import { INSTRUCTION_SECTION_ORDER_BASE } from "./precedence";
import { TimeContextService } from "./time-context";
import type {
  FileReferenceLoadOptions,
  InstructionLoadOptions,
} from "./types";
import type { Session } from "../../../shared/session/models";
import { SessionNotFoundError } from "../../../shared/errors";
import { resolveWorkFolder, workFolderPromptLine } from "../workspace/workFolder";

const log = Logging.for("HarnessContextWiring");

export const TIME_CONTEXT_SECTION = "harness:context:time";
export const INSTRUCTION_CONTEXT_SECTION = "harness:context:instructions";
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

/**
 * @description Options for {@link registerContextLoaders}
 * @summary Selects which context loaders are wired and supplies their
 * configuration. Every `enable*` flag defaults to `true`; pass `false` to skip
 * that loader. `workspaceRoot` is required and scopes instruction discovery and
 * file-reference resolution.
 * @interface ContextLoaderWiringOptions
 * @category Context
 */
export interface ContextLoaderWiringOptions {
  /** Workspace root scoping instruction and file-reference discovery. */
  workspaceRoot: string;
  /** Working directory used for instruction precedence; defaults to the root. */
  cwd?: string;
  /**
   * Resolves the workspace folder of a conversation for instruction loading and
   * the `harness:workspace` prompt section; return `undefined` when the
   * conversation has no workspace and the server folder applies. Absent keeps
   * the server folder for every conversation.
   */
  folderOf?: (session: Session) => Promise<string | undefined>;
  /** Extra instruction loading options (workspace/cwd are supplied here). */
  instruction?: Omit<InstructionLoadOptions, "workspaceRoot" | "cwd">;
  /** Extra file-reference loading options (workspaceRoot is supplied here). */
  fileReferences?: Omit<FileReferenceLoadOptions, "workspaceRoot">;
  /** IANA time zone used by the time and latest-reminder contexts. */
  timeZone?: string;
  /** Default locale/language for the latest-reminder line. */
  language?: string;
  /** Whether to load and register instruction sections. */
  enableInstructions?: boolean;
  /** Whether to register the `agent/pre-step` time-context section. */
  enableTimeContext?: boolean;
  /** Whether to register the file-reference guidance context. */
  enableFileReferenceContext?: boolean;
  /** Whether to register the `agent/request` latest-reminder handler. */
  enableLatestReminder?: boolean;
  /**
   * Latest-reminder overrides. Fields here win over the shared `language` /
   * `timeZone`; `enabled: false` disables reminder recording, while
   * {@link enableLatestReminder} controls whether the handler is registered at
   * all.
   */
  latestReminder?: {
    /** Locale/language for the reminder line. */
    language?: string;
    /** IANA time zone for the reminder date/weekday. */
    timeZone?: string;
    /** Platform label to record; defaults to `process.platform`. */
    platform?: string;
    /** Whether reminder recording is enabled. */
    enabled?: boolean;
  };
}

/**
 * @description Context loaders registered by {@link registerContextLoaders}
 * @summary Returns the live loader instances so callers can inspect resolved
 * configuration or prime caches; each loader is also wired through the target
 * effect/registrations.
 * @interface RegisteredContextLoaders
 * @category Context
 */
export interface RegisteredContextLoaders {
  /** Loads the instruction files of one conversation's folder, in prompt order. */
  instructions: ConversationInstructionLoader;
  /** File-reference resolver. */
  fileReferences: FileReferenceLoader;
  /** Time-context service backing the `agent/pre-step` section. */
  time: TimeContextService;
  /** Latest-reminder service backing the `agent/request` handler. */
  latestReminder: LatestReminderService;
}

interface StepPrePayload {
  sessionId?: string;
  assembly?: PromptAssembly;
  [key: string]: any;
}

/**
 * @description Wire the instruction, file-reference, time, and latest-reminder
 * context loaders into a bundle target
 * @summary Registers the `harness:workspace` root section (the workspace root
 * and its work folder line, resolved through {@link resolveWorkFolder}) and one instruction
 * section that load the conversation's folder on each assembly, registers
 * file-reference guidance, then registers the time-context `agent/pre-step`
 * section and the latest-reminder `agent/request` handler as reversible
 * effects. A missing conversation uses the server folder; another session read
 * failure, folder resolution failure or folder read failure logs one warning and
 * returns no instructions for that section, and a file that cannot be read is
 * skipped alone. Neither text is a template: braces in a folder name stay as
 * they are. When the assembly context carries
 * `projectInstructions: false`, the instruction section returns no text at all,
 * leaving every instruction file (the user's included) out of the prompt.
 * `enableInstructions` and
 * `enableFileReferenceContext` can switch off the prompt-context effects.
 * @param {ContextWiringTarget} target - the prompts/context/effect surface to wire.
 * @param {ContextLoaderWiringOptions} options - workspace, cwd, and per-loader overrides.
 * @return {Promise<RegisteredContextLoaders>} the constructed loaders, including the conversation instruction loader.
 * @function registerContextLoaders
 * @category Context
 */
export async function registerContextLoaders(
  target: ContextWiringTarget,
  options: ContextLoaderWiringOptions
): Promise<RegisteredContextLoaders> {
  const instructionOptions: ConversationInstructionOptions = {
    workspaceRoot: options.workspaceRoot,
    cwd: options.cwd,
    folderOf: options.folderOf,
    instruction: options.instruction,
  };
  const instructions = conversationInstructionLoader(instructionOptions);
  const folderByAssembly = new WeakMap<
    object,
    { sessionId?: string; value: Promise<{ folder?: string; failed: boolean }> }
  >();
  const conversationFolder = (
    context?: { sessionId?: string }
  ): Promise<{ folder?: string; failed: boolean }> => {
    const sessionId = context?.sessionId;
    const key =
      context && typeof context === "object" ? (context as object) : undefined;
    if (key) {
      const known = folderByAssembly.get(key);
      if (known && known.sessionId === sessionId) return known.value;
    }
    const value: Promise<{ folder?: string; failed: boolean }> = (async () => {
      if (!sessionId) return { failed: false };
      let session: Session | undefined;
      try {
        session = await target.sessions.getSession(sessionId);
      } catch (error: unknown) {
        if (error instanceof SessionNotFoundError) return { failed: false };
        log.warn(
          `Could not read conversation "${sessionId}" for its instructions and workspace folder: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return { failed: true };
      }
      if (!session) return { failed: false };
      return resolveConversationFolder(session, options.folderOf);
    })();
    if (key) folderByAssembly.set(key, { sessionId, value });
    return value;
  };
  target.effect(
    target.prompts.section(
      {
        name: "harness:workspace",
        order: -950,
        interpolate: false,
        text: async (context) => {
          const resolved = await conversationFolder(context);
          if (resolved.failed) return "";
          const root = resolved.folder ?? options.workspaceRoot;
          const workFolder = await resolveWorkFolder(root);
          return `Workspace root: ${root}\n${workFolderPromptLine(workFolder)}`;
        },
      },
      target.context
    )
  );
  if (options.enableInstructions !== false) {
    target.effect(
      target.prompts.section(
        {
          name: INSTRUCTION_CONTEXT_SECTION,
          order: INSTRUCTION_SECTION_ORDER_BASE,
          interpolate: false,
          text: async (context) => {
            if (context?.projectInstructions === false) return "";
            const resolved = await conversationFolder(context);
            if (resolved.failed) return "";
            const loaded = await loadConversationInstructions(
              instructionOptions,
              resolved.folder
            );
            return loaded.sections
              .map((section) => section.text)
              .join("\n\n");
          },
        },
        target.context
      )
    );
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

  const latestReminder = new LatestReminderService({
    sessions: target.sessions,
    language: options.latestReminder?.language ?? options.language,
    timeZone: options.latestReminder?.timeZone ?? options.timeZone,
    platform: options.latestReminder?.platform,
    enabled: options.latestReminder?.enabled,
  });
  if (
    options.enableLatestReminder !== false &&
    options.latestReminder?.enabled !== false
  ) {
    target.effect(registerLatestReminderEventType());
    const handler = async (request: LlmRequest): Promise<LlmRequest> => {
      const sessionId = request?.sessionId;
      if (!sessionId) return request;
      try {
        const message = await latestReminder.prepare(sessionId, request);
        if (!message) return request;
        return {
          ...request,
          messages: [...(request.messages ?? []), message],
        };
      } catch {
        return request;
      }
    };
    target.effect(
      target.bus.register(
        LATEST_REMINDER_REQUEST_CHANNEL,
        "serial",
        handler,
        target.context
      )
    );
  }

  return { instructions, fileReferences, time, latestReminder };
}
