import { renderPersona } from "./persona";
import type { PresetCompositionRow, ResolvedPreset } from "./types";

/**
 * @description Flattened, runtime-ready view of a resolved agent preset
 * @summary Reduces a {@link ResolvedPreset} to what an agent turn needs: the
 * rendered persona prompt, the read-only posture, whether the persona is
 * complete, and the deduplicated tool names collected from the composition
 * rows (group rows are flattened, disabled rows are not filtered here).
 * @interface AgentPresetComposition
 * @category Preset
 */
export interface AgentPresetComposition {
  /** Stable preset id. */
  id: string;
  /** Human-facing preset name, when declared. */
  name?: string;
  /** Whether the preset composes a read-only posture. */
  readOnly: boolean;
  /** Rendered persona text, present only when the persona is non-empty. */
  systemPrompt?: string;
  /** Whether the rendered persona replaces the whole system prompt. */
  completePersona: boolean;
  /** Tool names collected from the composition rows, in first-seen order. */
  toolNames: string[];
}

function collectToolNames(
  rows: readonly PresetCompositionRow[] | undefined,
  seen: Set<string> = new Set<string>()
): string[] {
  for (const row of rows ?? []) {
    if (row.group === true) {
      collectToolNames(
        Array.isArray(row.config)
          ? (row.config as PresetCompositionRow[])
          : [],
        seen
      );
      continue;
    }
    if (typeof row.name === "string" && row.name.trim().length > 0) {
      seen.add(row.name.trim());
    }
  }
  return [...seen];
}

/**
 * @description Compose a resolved preset into a runtime agent composition
 * @summary Renders the preset persona (if any), copies the read-only posture
 * and completeness flag, and recursively collects the non-group composition
 * rows into a deduplicated tool-name list.
 * @param {ResolvedPreset} preset - the resolved preset to flatten.
 * @return {AgentPresetComposition} the flattened composition used by agent turns.
 * @category Preset
 */
export function composeAgentPreset(
  preset: ResolvedPreset
): AgentPresetComposition {
  const rendered = preset.persona
    ? renderPersona(preset.persona).trim()
    : "";
  return {
    id: preset.id,
    ...(preset.name === undefined ? {} : { name: preset.name }),
    readOnly: preset.readOnly === true,
    ...(rendered.length > 0 ? { systemPrompt: rendered } : {}),
    completePersona: preset.persona?.complete === true,
    toolNames: collectToolNames(preset.plugins),
  };
}
