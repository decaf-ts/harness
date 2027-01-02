/**
 * @module harness-prompt-studio/backend/services/promptGuards
 * @description Guards and naming helpers of Prompt Studio prompts: data-block ownership on
 * `PATCH` and the unique name of a duplicated prompt.
 * @summary A data block must name a dataset of the prompt's project and, when its active item
 * exists, an item of that dataset; a dataset or item of another project is refused with `400`.
 * A duplicate prompt is named `<base> copy`, `<base> copy 2`... with the base cut so the whole
 * name stays within the prompt name limit.
 */
import { PROMPT_STUDIO_LIMITS } from "../../shared/constants.js";
import type { PromptStudioMessage } from "../../shared/contracts.js";
import { PromptStudioValidationError } from "../../shared/errors.js";
import { PromptStudioDataset } from "../../shared/models/PromptStudioDataset.js";
import { PromptStudioItem } from "../../shared/models/PromptStudioItem.js";
import { PromptStudioPrompt } from "../../shared/models/PromptStudioPrompt.js";

/** Minimal service surface the helpers need: a typed select of one model. */
interface PromptSelector {
  select<T>(model: any, ...args: any[]): Promise<T[]>;
}

/**
 * @description Check that every data block of a prompt belongs to the prompt's project
 * @summary Refuses with `400` a data block whose dataset is not a dataset of the project, and
 * a data block whose active item exists but belongs to another dataset.
 * @param {PromptSelector} studio - the Prompt Studio service.
 * @param {string} projectId - the project of the prompt.
 * @param {PromptStudioMessage[]} messages - the messages being saved.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<void>} resolves when every data block is owned by the project.
 * @throws {PromptStudioValidationError} for a dataset or item of another project or dataset.
 * @function assertPromptDataBlockOwners
 */
export async function assertPromptDataBlockOwners(
  studio: PromptSelector,
  projectId: string,
  messages: PromptStudioMessage[],
  ...args: any[]
): Promise<void> {
  const blocks = messages.flatMap((message) => message.blocks ?? []).filter(
    (block) => block.kind === "data"
  );
  if (!blocks.length) return;
  const allowed = new Set(
    (await studio.select<PromptStudioDataset>(PromptStudioDataset, ...args))
      .filter((dataset) => dataset.projectId === projectId)
      .map((dataset) => dataset.id)
  );
  const itemById = new Map(
    (await studio.select<PromptStudioItem>(PromptStudioItem, ...args)).map((item) => [item.id, item])
  );
  for (const block of blocks) {
    if (!block.datasetId || !allowed.has(block.datasetId)) {
      throw new PromptStudioValidationError(
        `Data block "${block.id}" names a dataset that is not in this project`
      );
    }
    const item = itemById.get(block.activeId);
    if (item && item.datasetId !== block.datasetId) {
      throw new PromptStudioValidationError(
        `Data block "${block.id}" names an item of another dataset`
      );
    }
  }
}

/**
 * @description Unique name of a duplicated prompt, cut to the prompt name limit
 * @summary Produces `<base> copy`, `<base> copy 2`... cutting the base so the whole name stays
 * within `PROMPT_STUDIO_LIMITS.nameMax` characters.
 * @param {PromptSelector} studio - the Prompt Studio service.
 * @param {string} projectId - the project of the prompt.
 * @param {string} base - the name of the original prompt.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<string>} a name not yet used in the project.
 * @function promptCopyName
 */
export async function promptCopyName(
  studio: PromptSelector,
  projectId: string,
  base: string,
  ...args: any[]
): Promise<string> {
  const rows = (await studio.select<PromptStudioPrompt>(PromptStudioPrompt, ...args)).filter(
    (row) => row.projectId === projectId
  );
  const taken = new Set(rows.map((row) => row.name.trim().toLowerCase()));
  const max = PROMPT_STUDIO_LIMITS.nameMax;
  const trimmed = base.trim();
  for (let n = 1; ; n += 1) {
    const suffix = ` copy${n === 1 ? "" : ` ${n}`}`;
    const head = trimmed.slice(0, Math.max(1, max - suffix.length)).trimEnd();
    const candidate = `${head}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
