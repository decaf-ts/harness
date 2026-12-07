import type { PresetDefinition } from "./types";

/**
 * @description Preset id of the default harness composition
 */
export const STANDARD_PRESET_ID = "standard";

/**
 * @description Preset id of the minimal harness composition
 */
export const MINIMAL_PRESET_ID = "minimal";

/**
 * @description Built-in core presets registered by the base bundle
 * @summary The core registry ships two declarative presets so a deployment
 * always resolves a default. Feature bundles and plugins register their own
 * presets through {@link PresetRegistry.register}; the workflow plugin's child
 * presets remain plugin-owned.
 */
export const CORE_PRESETS: readonly PresetDefinition[] = [
  {
    id: STANDARD_PRESET_ID,
    name: "Standard",
    description:
      "The default harness composition with every configured capability enabled.",
    order: 0,
    default: true,
    plugins: [],
  },
  {
    id: MINIMAL_PRESET_ID,
    name: "Minimal",
    description:
      "A reduced harness composition for lightweight or constrained runs.",
    order: 10,
    plugins: [],
  },
];
