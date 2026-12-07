import type { PresetPersona } from "./types";

/**
 * @description Prompt section name carrying a preset persona prefix
 */
export const PERSONA_PREFIX_SECTION = "harness:persona-prefix";

/**
 * @description Prompt section name carrying a preset persona suffix
 */
export const PERSONA_SUFFIX_SECTION = "harness:persona-suffix";

/**
 * @description Render a persona prefix and suffix into one block
 * @summary Empty parts are dropped and the remaining parts are joined with a
 * blank line. `complete` is a policy flag consumed by the caller and does not
 * change the rendered text.
 */
export function renderPersona(persona: PresetPersona): string {
  return [persona.prefix, persona.suffix ?? ""]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join("\n\n");
}
