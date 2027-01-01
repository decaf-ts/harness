import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { PROMPT_STUDIO_UPDATES } from "../../shared/constants.js";
import type { PromptStudioService } from "../services/PromptStudioService.js";

/** Event-bus channel dispatched on every completion state change. */
export const PROMPT_STUDIO_CHANGED_EVENT = "prompt-studio/completion-changed";

/**
 * @description Tell every open page that the completions of one prompt changed
 * @summary Dispatches {@link PROMPT_STUDIO_CHANGED_EVENT} with the prompt id; the `PromptStudio`
 * update source sends `changed()` with no piece to whoever follows that prompt.
 * @param {string} promptId - the prompt whose completions changed.
 * @return {void}
 * @function emitPromptStudioChanged
 */
export function emitPromptStudioChanged(promptId: string): void {
  let bus: any;
  try {
    bus = Service.get<any>("harness-event-bus");
  } catch {
    return;
  }
  void Promise.resolve(
    bus.dispatch(PROMPT_STUDIO_CHANGED_EVENT, { promptId })
  ).catch(() => undefined);
}

/**
 * @description Prompt Studio as a source of updates
 * @summary An item is a stored prompt id: `check` refuses an unknown id, and
 * `open` follows the completion changes of that prompt, sending `changed()`
 * with no piece.
 * @class PromptStudioSource
 * @category Plugins
 */
export class PromptStudioSource {
  readonly name = PROMPT_STUDIO_UPDATES;

  constructor(
    private readonly prompts: Pick<PromptStudioService, "requirePromptRow">
  ) {}

  async check(id: string): Promise<void> {
    await this.prompts.requirePromptRow(id);
  }

  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    const bus = Service.get<any>("harness-event-bus");
    return bus.register(
      PROMPT_STUDIO_CHANGED_EVENT,
      "emit",
      (payload: { promptId?: string } | undefined) => {
        if (payload?.promptId === id) void changed();
      }
    );
  }
}
