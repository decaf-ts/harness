import type { PresetDefinition } from "./types";

/**
 * @description Preset id of the default harness composition
 */
export const STANDARD_PRESET_ID = "standard";

/**
 * @description Preset id of the conversational web composition
 * @summary Pairs the latest-reminder context with web access and a complete
 * assistant persona, matching the upstream chat preset.
 * @type {string}
 * @category Preset
 */
export const CHAT_PRESET_ID = "chat";

/**
 * @description Preset id of the programmatic-tool-calling composition
 * @summary Exposes the workspace, shell, skills, and subagents with a coding
 * persona, matching the upstream PTC preset.
 * @type {string}
 * @category Preset
 */
export const PTC_PRESET_ID = "ptc";

/**
 * @description Preset id of the minimal harness composition
 */
export const MINIMAL_PRESET_ID = "minimal";

/**
 * @description Preset id of the harness-customization composition
 * @summary Adds planning and workspace tools for customizing the harness
 * itself, matching the upstream Cordis preset.
 * @type {string}
 * @category Preset
 */
export const CORDIS_PRESET_ID = "cordis";

const STANDARD_PRESET: PresetDefinition = {
  id: STANDARD_PRESET_ID,
  name: "Standard",
  description:
    "The default harness composition with every configured capability enabled.",
  order: 1,
  default: true,
  plugins: [
    { name: "time-context" },
    { name: "shell" },
    { name: "fs_read" },
    { name: "fs_write" },
    { name: "skill" },
    { name: "todo_write" },
    { name: "todo_read" },
    { name: "web_fetch" },
    { name: "subagent" },
  ],
};

const CHAT_PRESET: PresetDefinition = {
  id: CHAT_PRESET_ID,
  name: "Chat",
  description:
    "A conversational composition with the latest-reminder context and web access.",
  order: 2,
  persona: {
    prefix: "You are a helpful assistant.",
    complete: true,
  },
  plugins: [{ name: "latest-reminder" }, { name: "web_fetch" }],
};

const PTC_PRESET: PresetDefinition = {
  id: PTC_PRESET_ID,
  name: "Programmatic tool calling",
  description:
    "A coding composition that exposes the workspace, shell, skills and subagents.",
  order: 3,
  persona: {
    prefix: "You are a coding agent powered by the {{model}} model.",
  },
  plugins: [
    { name: "shell" },
    { name: "fs_read" },
    { name: "fs_write" },
    { name: "skill" },
    { name: "todo_write" },
    { name: "todo_read" },
    { name: "subagent" },
  ],
};

const MINIMAL_PRESET: PresetDefinition = {
  id: MINIMAL_PRESET_ID,
  name: "Minimal",
  description:
    "A reduced harness composition for lightweight or constrained runs.",
  order: 4,
  persona: {
    prefix: "You are a helpful software engineer assistant.",
    complete: true,
  },
  plugins: [{ name: "fs_read" }],
};

const CORDIS_PRESET: PresetDefinition = {
  id: CORDIS_PRESET_ID,
  name: "Cordis",
  description:
    "A composition for customizing the harness itself, with planning and workspace tools.",
  order: 5,
  persona: {
    prefix:
      "You are a coding agent that helps the user customize the harness itself.",
  },
  plugins: [
    { name: "shell" },
    { name: "fs_read" },
    { name: "fs_write" },
    { name: "skill" },
    { name: "subagent" },
    { name: "planning", group: true, config: [] },
  ],
};

/**
 * @description Built-in core presets registered by the base bundle
 * @summary The core registry ships the default and minimal declarative presets
 * so a deployment always resolves a default without depending on a feature
 * bundle. Feature bundles and plugins register their own presets through
 * {@link PresetRegistry.register}; the workflow plugin's child presets remain
 * plugin-owned.
 */
export const CORE_PRESETS: readonly PresetDefinition[] = [
  STANDARD_PRESET,
  MINIMAL_PRESET,
];

/**
 * @description Preset roster equivalent to the upstream Web bundle
 * @summary The union of {@link CORE_PRESETS} and the chat, PTC, and Cordis
 * presets, in upstream web order. The SDK profile registers this roster so an
 * SDK host exposes the same preset ids as the web app; core-only deployments
 * keep using {@link CORE_PRESETS}.
 * @type {PresetDefinition[]}
 * @category Preset
 */
export const WEB_PRESETS: readonly PresetDefinition[] = [
  STANDARD_PRESET,
  CHAT_PRESET,
  PTC_PRESET,
  MINIMAL_PRESET,
  CORDIS_PRESET,
];

/**
 * @description Ids of the presets in {@link WEB_PRESETS}
 * @summary Stable `WEB_PRESETS` order, useful for validation and UI listings
 * without materializing the definitions.
 * @type {string[]}
 * @category Preset
 */
export const WEB_PRESET_IDS: readonly string[] = WEB_PRESETS.map(
  (preset) => preset.id
);
