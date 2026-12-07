/**
 * The eight named UI parity surfaces (Phase 6.11 / UI-11) plus the shared
 * captures carried over from the phase-8 plugin gate. Kept in one module so the
 * capture spec, the validator and the repeat-run proof cannot drift.
 */
export const SURFACE_IDS = [
  "chat",
  "trajectory",
  "workspace",
  "terminal-tabs",
  "attachments",
  "workflow",
  "settings",
  "composer",
];

export const LEGACY_IDS = ["plugin-demo", "terminal", "chat-shared"];

export function pluginCaptureIds(plugins) {
  return plugins.map((plugin) => `plugins-${plugin.id}`);
}

export function expectedCaptureIds(plugins) {
  return [
    ...pluginCaptureIds(plugins),
    ...LEGACY_IDS,
    ...SURFACE_IDS,
  ].sort();
}
