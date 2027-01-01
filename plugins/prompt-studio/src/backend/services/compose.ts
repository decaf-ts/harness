import { createHash } from "node:crypto";
import type {
  PromptStudioFragment,
  PromptStudioParams,
  PromptStudioPromptView,
  PromptStudioSentMessage,
  PromptStudioVariableValue,
  PromptStudioVariables,
} from "../../shared/contracts.js";
import type { PromptStudioVersion } from "../../shared/models/PromptStudioVersion.js";

const VARIABLE_TOKEN = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

export interface ComposedPrompt {
  sent: PromptStudioSentMessage[];
  hash: string;
  fragments: PromptStudioFragment[];
  variables: PromptStudioVariableValue[];
  refs: string;
  hasContent: boolean;
  usedVersionIds: string[];
}

function substitute(
  text: string,
  values: Record<string, string>
): string {
  return text.replace(VARIABLE_TOKEN, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? values[name] : whole
  );
}

function resolvedVariables(
  projectVariables: PromptStudioVariables,
  promptVariables: PromptStudioVariables
): { values: Record<string, string>; list: PromptStudioVariableValue[] } {
  const values: Record<string, string> = {};
  const list: PromptStudioVariableValue[] = [];
  const names = new Set([
    ...Object.keys(projectVariables ?? {}),
    ...Object.keys(promptVariables ?? {}),
  ]);
  for (const name of [...names].sort()) {
    const inPrompt = Object.prototype.hasOwnProperty.call(
      promptVariables ?? {},
      name
    );
    const raw = inPrompt ? promptVariables[name] : projectVariables[name];
    const value = raw === undefined || raw === null ? "" : String(raw);
    values[name] = value;
    list.push({ name, scope: inPrompt ? "prompt" : "project", value });
  }
  return { values, list };
}

/**
 * @description Compose the frozen sent text, fragments, variables and hash of a prompt
 * @summary Only active, non-muted blocks enter the sent request. A block with no
 * version yet contributes nothing. Variables are substituted into fragment text,
 * a prompt value winning over a project value of the same name.
 * @param {PromptStudioPromptView} prompt - the prompt with its messages and variables.
 * @param {Map<string, PromptStudioVersion>} versions - latest version by owner id.
 * @param {PromptStudioVariables} projectVariables - variables of the project.
 * @param {Map<string, string>} itemNames - item name by item id, for data blocks.
 * @return {ComposedPrompt} the frozen fields.
 */
export function composePrompt(
  prompt: Pick<PromptStudioPromptView, "messages" | "variables">,
  versions: Map<string, PromptStudioVersion>,
  projectVariables: PromptStudioVariables,
  itemNames: Map<string, string> = new Map()
): ComposedPrompt {
  const { values, list: variables } = resolvedVariables(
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
      const refName =
        block.kind === "data"
          ? itemNames.get(block.activeId)
          : block.variants?.find((variant) => variant.id === block.activeId)?.name;
      const fragment: PromptStudioFragment = {
        role: message.role,
        blockId: block.id,
        ...(block.name !== undefined ? { blockName: block.name } : {}),
        refId: block.activeId,
        ...(refName !== undefined ? { refName } : {}),
        versionId: version.id,
        versionNumber: version.number,
        text: substitute(version.body ?? "", values),
      };
      fragments.push(fragment);
      usedVersionIds.push(version.id);
      byRole[message.role].push(fragment.text);
    }
  }
  const sent: PromptStudioSentMessage[] = [
    { role: "system", text: byRole.system.join("\n\n") },
    { role: "user", text: byRole.user.join("\n\n") },
  ];
  const ids = new Set<string>();
  for (const fragment of fragments) {
    ids.add(fragment.versionId);
    ids.add(fragment.refId);
  }
  return {
    sent,
    hash: createHash("sha256").update(JSON.stringify(sent)).digest("hex"),
    fragments,
    variables,
    refs: [...ids].join("|"),
    hasContent: fragments.some((fragment) => fragment.text.trim().length > 0),
    usedVersionIds,
  };
}

/**
 * @description Request parameters the chosen model takes, as a frozen parameter object
 * @param {PromptStudioParams} params - the frozen prompt parameters.
 * @param {readonly string[] | undefined} supported - adapter parameters, or undefined when unknown.
 * @param {readonly string[]} [efforts] - reasoning levels the model offers; when given, a stored
 * effort outside it is not sent; undefined keeps the stored effort.
 * @param {number} [maxTemperature=2] - highest temperature the protocol sends unchanged; a stored
 * value above it is left out (the adapter would clamp it) instead of being sent as another value.
 * @return {PromptStudioParams} the parameters that may be sent.
 */
export function sendableParams(
  params: PromptStudioParams,
  supported: readonly string[] | undefined,
  efforts?: readonly string[],
  maxTemperature = 2
): PromptStudioParams {
  const takes = (name: string): boolean =>
    supported === undefined || supported.includes(name);
  const out: PromptStudioParams = {};
  if (params.maxTokens !== undefined) out.maxTokens = params.maxTokens;
  if (params.temperature !== undefined && params.temperature <= maxTemperature) {
    out.temperature = params.temperature;
  }
  if (params.topP !== undefined) out.topP = params.topP;
  if (
    params.reasoningEffort !== undefined &&
    (efforts === undefined || efforts.includes(params.reasoningEffort))
  ) {
    out.reasoningEffort = params.reasoningEffort;
  }
  if (params.stop !== undefined) out.stop = [...params.stop];
  if (params.seed !== undefined && takes("seed")) out.seed = params.seed;
  if (params.frequencyPenalty !== undefined && takes("frequencyPenalty")) {
    out.frequencyPenalty = params.frequencyPenalty;
  }
  if (params.presencePenalty !== undefined && takes("presencePenalty")) {
    out.presencePenalty = params.presencePenalty;
  }
  if (params.webSearch !== undefined && takes("webSearch")) {
    out.webSearch = { ...params.webSearch };
  }
  if (params.jsonMode !== undefined && takes("responseFormat")) {
    out.jsonMode = params.jsonMode;
  }
  return out;
}

/**
 * @description Compose the provider request of a frozen completion
 * @param {string} model - the chosen model.
 * @param {PromptStudioSentMessage[]} sent - the frozen system and user messages.
 * @param {PromptStudioParams} params - the frozen parameters.
 * @param {readonly string[] | undefined} supported - adapter parameters, or undefined when unknown.
 * @param {AbortSignal} signal - abort signal of the call.
 * @param {number} [maxTemperature=2] - highest temperature the protocol sends unchanged.
 * @return {Record<string, unknown>} the request handed to the chosen provider client.
 */
export function buildRunRequest(
  model: string,
  sent: PromptStudioSentMessage[],
  params: PromptStudioParams,
  supported: readonly string[] | undefined,
  signal: AbortSignal,
  maxTemperature = 2
): Record<string, unknown> {
  const param = sendableParams(params, supported, undefined, maxTemperature);
  const system = sent.find((entry) => entry.role === "system")?.text ?? "";
  const user = sent.find((entry) => entry.role === "user")?.text ?? "";
  return {
    model,
    ...(system.length > 0 ? { system } : {}),
    messages: [{ role: "user", content: user }],
    ...(param.maxTokens !== undefined ? { maxTokens: param.maxTokens } : {}),
    ...(param.temperature !== undefined ? { temperature: param.temperature } : {}),
    ...(param.topP !== undefined ? { topP: param.topP } : {}),
    ...(param.stop !== undefined ? { stop: param.stop } : {}),
    ...(param.reasoningEffort !== undefined
      ? { reasoning: { effort: param.reasoningEffort } }
      : {}),
    ...(param.seed !== undefined ? { seed: param.seed } : {}),
    ...(param.frequencyPenalty !== undefined
      ? { frequencyPenalty: param.frequencyPenalty }
      : {}),
    ...(param.presencePenalty !== undefined
      ? { presencePenalty: param.presencePenalty }
      : {}),
    ...(param.webSearch !== undefined ? { webSearch: param.webSearch } : {}),
    ...(param.jsonMode === true ? { responseFormat: "json" } : {}),
    signal,
  };
}

