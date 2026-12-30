/**
 * @description Declarative child row of a preset composition
 * @summary Mirrors the upstream Cordis entry row: a named plugin with optional
 * group children and config. The core preset registry validates the structure
 * without depending on a plugin loader.
 * @interface PresetCompositionRow
 * @category Preset
 */
export interface PresetCompositionRow {
  /** Plugin name. Required and non-empty. */
  name: string;
  /** Marks the row as a nested group whose `config` holds child rows. */
  group?: boolean;
  /** Whether the row starts disabled. */
  disabled?: boolean | unknown;
  /** Row config, or the nested child rows when `group` is true. */
  config?: unknown;
  /** Any additional loader field, preserved as-is. */
  [key: string]: unknown;
}

/**
 * @description Persona prefix and suffix contributed by a preset
 * @interface PresetPersona
 * @category Preset
 */
export interface PresetPersona {
  /** Persona prose placed before first-party guidance. */
  prefix: string;
  /** Persona prose placed after first-party guidance. */
  suffix?: string;
  /** Render the prefix as the complete system prompt. */
  complete?: boolean;
}

/**
 * @description Declarative preset definition submitted to the registry
 * @interface PresetDefinition
 * @category Preset
 */
export interface PresetDefinition {
  /** Stable preset id. Required, trimmed, non-empty. */
  id: string;
  /** Human-facing preset name. */
  name?: string;
  /** One sentence describing the preset. */
  description?: string;
  /** Roster ordering; lower values sort first. */
  order?: number;
  /** Marks this preset as the deployment default when none is configured. */
  default?: boolean;
  /** Whether the preset composes a read-only posture. */
  readOnly?: boolean;
  /** Optional persona prefix/suffix contributed by the preset. */
  persona?: PresetPersona;
  /** Child composition rows activated for the preset. */
  plugins?: PresetCompositionRow[];
}

/**
 * @description One preset as reported by the registry
 * @interface PresetRow
 * @category Preset
 */
export interface PresetRow {
  /** Stable preset id. */
  id: string;
  /** Whether this preset is the current default. */
  isDefault: boolean;
  /** Human-facing preset name. */
  name?: string;
  /** One sentence describing the preset. */
  description?: string;
  /** Roster ordering. */
  order?: number;
  /** Whether the preset composes a read-only posture. */
  readOnly?: boolean;
  /** Why the preset is unusable; absent when it resolves cleanly. */
  broken?: string;
}

/**
 * @description Resolved preset definition with its validation state
 * @interface ResolvedPreset
 * @category Preset
 */
export interface ResolvedPreset extends PresetRow {
  /** The normalized persona, when the preset declares one. */
  persona?: PresetPersona;
  /** A detached copy of the composition rows. */
  plugins: PresetCompositionRow[];
}

/**
 * @description Current preset roster
 * @interface PresetRoster
 * @category Preset
 */
export interface PresetRoster {
  /** Every registered preset in roster order. */
  presets: PresetRow[];
  /** The configured default preset id, when one exists. */
  default?: string;
}

/**
 * @description Configuration accepted by {@link PresetRegistry.initialize}
 * @interface PresetRegistryConfig
 * @category Preset
 */
export interface PresetRegistryConfig {
  /** Presets registered at initialization. */
  presets?: PresetDefinition[];
  /** Deployment default preset id. */
  default?: string;
  /** User-selected default preset id; overrides {@link default}. */
  selectedDefault?: string;
}
