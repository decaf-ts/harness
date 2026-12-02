/**
 * @module app/plugins/slot-vocabulary
 * @description Frozen v1 slot vocabulary for the harness client contribution plane.
 * @summary Hosts may only mount contributions into the five v1 slot keys. A
 * contribution slot may extend a v1 key with dotted sub-segments (for example
 * `sidebar.right.pane.tab`), but a new root slot requires a minor plugin
 * `apiVersion` bump rather than an implicit host change.
 */

/**
 * @description The frozen v1 slot vocabulary.
 * @summary `sidebar`, `dock`, `chat-region`, `pages`, and `desktop.overlay` are
 * the only root slots the v1 client plane understands. Extending this list is a
 * minor `apiVersion` change.
 * @type {readonly string[]}
 * @const PLUGIN_V1_SLOTS
 * @category Client
 */
export const PLUGIN_V1_SLOTS = [
  "sidebar",
  "dock",
  "chat-region",
  "pages",
  "desktop.overlay",
] as const;

/**
 * @description A root slot name from the frozen v1 vocabulary.
 * @typedef {("sidebar"|"dock"|"chat-region"|"pages"|"desktop.overlay")} PluginV1Slot
 * @category Client
 */
export type PluginV1Slot = (typeof PLUGIN_V1_SLOTS)[number];

/**
 * @description Version of the frozen slot vocabulary.
 * @summary Contributions that need a new root slot must declare a manifest
 * `apiVersion` whose minor version supersedes this value.
 * @type {number}
 * @const PLUGIN_SLOT_VOCABULARY_VERSION
 * @category Client
 */
export const PLUGIN_SLOT_VOCABULARY_VERSION = 1;

const V1_SLOT_SET = new Set<string>(PLUGIN_V1_SLOTS);

/**
 * @description Tests whether a slot is an exact v1 root slot.
 * @param {string} slot - the contribution slot to test.
 * @return {boolean} `true` when `slot` is one of {@link PLUGIN_V1_SLOTS}.
 * @function isPluginV1Slot
 * @category Client
 */
export function isPluginV1Slot(slot: string): slot is PluginV1Slot {
  return V1_SLOT_SET.has(slot);
}

/**
 * @description Resolves the v1 root that owns a slot.
 * @summary Matches exact v1 keys and their dotted descendants. A contribution
 * with an unknown root slot returns `undefined` and is not mounted by any v1
 * outlet.
 * @param {string} slot - the contribution slot to resolve.
 * @return {PluginV1Slot | undefined} the owning v1 root, when known.
 * @function pluginSlotRoot
 * @category Client
 */
export function pluginSlotRoot(slot: string): PluginV1Slot | undefined {
  if (isPluginV1Slot(slot)) return slot;
  for (const root of PLUGIN_V1_SLOTS) {
    if (slot.startsWith(`${root}.`)) return root;
  }
  return undefined;
}

/**
 * @description Tests whether a contribution slot belongs to an outlet slot.
 * @summary An outlet for `sidebar` mounts `sidebar` and every dotted descendant
 * such as `sidebar.right.pane.tab`; an outlet for `desktop.overlay` mounts
 * `desktop.overlay` and its descendants.
 * @param {string} candidate - the contribution slot.
 * @param {string} outlet - the outlet's slot key.
 * @return {boolean} `true` when the contribution belongs in the outlet.
 * @function pluginSlotMatches
 * @category Client
 */
export function pluginSlotMatches(candidate: string, outlet: string): boolean {
  return candidate === outlet || candidate.startsWith(`${outlet}.`);
}
