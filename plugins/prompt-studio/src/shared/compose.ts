/**
 * @module harness-prompt-studio/shared/compose
 * @description Composition of a prompt into its sent messages, fragments, variables and hash.
 * @summary One pure function serves Generate (server) and Preview (screen), so both report the
 * same composed text and SHA-256 hash for the same stored prompt. Active unmuted blocks of a
 * message are joined by one blank line; `{{variables}}` are substituted in one pass by the shared
 * scanner, a non-empty prompt value winning over a project value of the same name and an empty
 * prompt value counting as unset.
 */
import type {
  PromptStudioBlock,
  PromptStudioFragment,
  PromptStudioPromptView,
  PromptStudioSentMessage,
  PromptStudioVariableValue,
  PromptStudioVariables,
} from "./contracts.js";
import { setOwnProperty } from "./own.js";
import { sha256Hex } from "./sha256.js";
import { substituteTemplate } from "./template.js";

/**
 * The part of a dataset row composition reads for a data block: its affix and the ids of its
 * items in item order. An item id absent from `itemIds` means the dataset no longer has it.
 */
export interface PromptStudioDatasetData {
  readonly prefix: string;
  readonly suffix: string;
  readonly itemIds: readonly string[];
}

/** Dataset data by dataset id, for the data blocks of a prompt. */
export type PromptStudioDatasetDataMap = ReadonlyMap<string, PromptStudioDatasetData>;

/** The part of a version row composition reads (the stored row or a draft text). */
export interface PromptStudioVersionLike {
  readonly id: string;
  readonly number: number;
  readonly body?: string | null;
}

/** How a composed prompt writes the variables inside the text: substituted (`value`) or `{{name}}` left in place (`name`). */
export type ComposedPromptVariablesMode = "value" | "name";

/** Options altering how a prompt is composed for one reader (the export). */
export interface ComposePromptOptions {
  /** `name` leaves every `{{name}}` in the text instead of inserting its value. */
  readonly variables?: ComposedPromptVariablesMode;
}

/** Result of composing one prompt. */
export interface ComposedPrompt {
  sent: PromptStudioSentMessage[];
  hash: string;
  fragments: PromptStudioFragment[];
  variables: PromptStudioVariableValue[];
  refs: string;
  hasContent: boolean;
  usedVersionIds: string[];
}

/**
 * @description Resolve the values of the project and prompt variables
 * @summary A non-empty prompt value wins over the project scope for a name in both; an empty prompt
 * value is unset, so a name the project defines takes the project value. An unset value is an empty
 * string. The list is sorted by name and names the scope each value came from.
 * @param {PromptStudioVariables} projectVariables - variables of the project.
 * @param {PromptStudioVariables} promptVariables - variables of the prompt.
 * @return {{ values: Record<string, string>, list: PromptStudioVariableValue[] }} resolved values and list.
 * @function resolveVariables
 */
export function resolveVariables(
  projectVariables: PromptStudioVariables,
  promptVariables: PromptStudioVariables
): { values: Record<string, string>; list: PromptStudioVariableValue[] } {
  const values: Record<string, string> = {};
  const list: PromptStudioVariableValue[] = [];
  const project = projectVariables ?? {};
  const prompt = promptVariables ?? {};
  const names = new Set([...Object.keys(project), ...Object.keys(prompt)]);
  for (const name of [...names].sort()) {
    const inPrompt = Object.prototype.hasOwnProperty.call(prompt, name);
    const inProject = Object.prototype.hasOwnProperty.call(project, name);
    const promptValue = inPrompt ? toStringValue(prompt[name]) : "";
    const projectValue = inProject ? toStringValue(project[name]) : "";
    // An empty prompt value is unset when the project defines the name.
    const useProject = inProject && (!inPrompt || promptValue === "");
    const value = useProject ? projectValue : promptValue;
    // Own property even for a name such as `__proto__`.
    setOwnProperty(values, name, value);
    list.push({ name, scope: useProject ? "project" : "prompt", value });
  }
  return { values, list };
}

/** Variable value as a string, an unset value being the empty string. */
function toStringValue(raw: unknown): string {
  return raw === undefined || raw === null ? "" : String(raw);
}

/**
 * @description Short id used in the default label of an unnamed block
 * @summary Skips the generated `block-` or `var-` prefix, so two blocks with generated ids still
 * show different short ids.
 * @param {string} id - the block id.
 * @return {string} the first 6 characters of the id without its generated prefix.
 * @function shortBlockId
 */
export function shortBlockId(id: string): string {
  return (id ?? "").replace(/^(block|var)-/, "").slice(0, 6);
}

/**
 * @description Default name of a block, matching the editor label
 * @param {Pick<PromptStudioBlock, "id" | "name">} block - the block.
 * @return {string} its name, or `Block#` plus its short id.
 * @function defaultBlockName
 */
export function defaultBlockName(block: Pick<PromptStudioBlock, "id" | "name">): string {
  if (block.name && block.name.length) return block.name;
  return `Block#${shortBlockId(block.id)}`;
}

/**
 * @description Default name of a variant, matching the editor label
 * @param {number} index - zero-based place of the variant in its block.
 * @return {string} `Variant N`.
 * @function defaultVariantName
 */
export function defaultVariantName(index: number): string {
  return `Variant ${index + 1}`;
}

/**
 * @description Default name of a dataset item, matching the editor item chip
 * @param {number} index - zero-based place of the item in its dataset.
 * @return {string} `Item N`.
 * @function defaultItemName
 */
export function defaultItemName(index: number): string {
  return `Item ${index + 1}`;
}

/**
 * @description Build version rows from draft texts
 * @summary Lets Preview, message copy and token counts compose from the edited text with the
 * same function Generate uses on the stored versions.
 * @param {Record<string, string>} texts - text by variant id.
 * @param {Record<string, number>} [numbers] - head version number by variant id (1 when absent).
 * @return {Map<string, PromptStudioVersionLike>} version rows by variant id.
 * @function versionsFromTexts
 */
export function versionsFromTexts(
  texts: Record<string, string>,
  numbers: Record<string, number> = {}
): Map<string, PromptStudioVersionLike> {
  const versions = new Map<string, PromptStudioVersionLike>();
  for (const [id, body] of Object.entries(texts ?? {})) {
    versions.set(id, { id, number: numbers?.[id] ?? 1, body });
  }
  return versions;
}

/**
 * @description Compose the frozen sent text, fragments, variables and hash of a prompt
 * @summary Only active, non-muted blocks enter the sent request. A text block with no version yet
 * contributes nothing; a data block contributes nothing when its dataset is unknown or its active
 * item is no longer in the dataset. Variables are substituted into text block fragment text, a
 * non-empty prompt value winning over a project value of the same name (an empty prompt value is
 * unset). A data block is inserted literally as one whole: the dataset prefix, the active item's
 * latest text and the suffix, with no variable scanning. Every fragment freezes its block, variant
 * or item name, using the same default names the editor shows for unnamed ones (`Block#` short id,
 * `Variant N`, `Item N`), and a text fragment also freezes its raw template. The hash is the
 * SHA-256 of the JSON of `sent`.
 * @param {Pick<PromptStudioPromptView, "messages" | "variables">} prompt - messages and variables.
 * @param {ReadonlyMap<string, PromptStudioVersionLike>} versions - latest version by owner id.
 * @param {PromptStudioVariables} projectVariables - variables of the project.
 * @param {Map<string, string>} [itemNames] - item name by item id, for data blocks.
 * @param {ReadonlyMap<string, PromptStudioDatasetData>} [datasets] - dataset affix and item ids by
 * dataset id, for data blocks.
 * @param {ComposePromptOptions} [options] - `variables: "name"` keeps every `{{name}}` in the
 * text instead of inserting its value (the prompt export with "Name").
 * @return {ComposedPrompt} the frozen fields.
 * @function composePrompt
 */
export function composePrompt(
  prompt: Pick<PromptStudioPromptView, "messages" | "variables">,
  versions: ReadonlyMap<string, PromptStudioVersionLike>,
  projectVariables: PromptStudioVariables,
  itemNames: Map<string, string> = new Map(),
  datasets: PromptStudioDatasetDataMap = new Map(),
  options: ComposePromptOptions = {}
): ComposedPrompt {
  const { values, list: variables } = resolveVariables(
    projectVariables,
    prompt.variables ?? {}
  );
  const fragments: PromptStudioFragment[] = [];
  const usedVersionIds: string[] = [];
  const byRole: Record<string, string[]> = { system: [], user: [] };
  for (const message of prompt.messages ?? []) {
    if (message.role !== "system" && message.role !== "user") continue;
    for (const block of message.blocks ?? []) {
      if (block.muted) continue;
      const version = versions.get(block.activeId);
      if (!version) continue;
      let text: string;
      let refName: string | undefined;
      let template: string | undefined;
      if (block.kind === "data") {
        const dataset = block.datasetId ? datasets.get(block.datasetId) : undefined;
        if (!dataset || !dataset.itemIds.includes(block.activeId)) continue;
        // Data items are inserted literally: no `{{name}}` inside them is scanned.
        const body = version.body ?? "";
        text = `${dataset.prefix ?? ""}${body}${dataset.suffix ?? ""}`;
        const itemIndex = dataset.itemIds.indexOf(block.activeId);
        refName = itemNames.get(block.activeId) ?? defaultItemName(itemIndex < 0 ? 0 : itemIndex);
      } else {
        const variants = block.variants ?? [];
        const variantIndex = variants.findIndex((variant) => variant.id === block.activeId);
        refName =
          variants[variantIndex]?.name && variants[variantIndex].name!.length
            ? variants[variantIndex].name
            : defaultVariantName(variantIndex < 0 ? 0 : variantIndex);
        template = version.body ?? "";
        text = options.variables === "name" ? template : substituteTemplate(template, values);
      }
      const fragment: PromptStudioFragment = {
        role: message.role,
        blockId: block.id,
        blockName: defaultBlockName(block),
        refId: block.activeId,
        refName,
        versionId: version.id,
        versionNumber: version.number,
        text,
        ...(template !== undefined ? { template } : {}),
      };
      fragments.push(fragment);
      usedVersionIds.push(version.id);
      byRole[message.role].push(fragment.text);
    }
  }
  const sent: PromptStudioSentMessage[] = [
    { role: "system", text: byRole["system"].join("\n\n") },
    { role: "user", text: byRole["user"].join("\n\n") },
  ];
  const ids = new Set<string>();
  for (const fragment of fragments) {
    ids.add(fragment.versionId);
    ids.add(fragment.refId);
  }
  return {
    sent,
    hash: sha256Hex(JSON.stringify(sent)),
    fragments,
    variables,
    refs: [...ids].join("|"),
    hasContent: fragments.some((fragment) => fragment.text.trim().length > 0),
    usedVersionIds,
  };
}
