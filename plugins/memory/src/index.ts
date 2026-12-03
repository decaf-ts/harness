/**
 * @module harness-memory
 * @description Composable, layered memory for the decaf harness
 * @summary Ports the audit-required capability surface of upstream `dsh-mnemon`
 * 0.5.48 (SAA-2049 verdict: CLEAN). The package supplies three memory layers
 * (working, project and cross-session) through {@link LayeredMemoryService}, a
 * reversible provider registry ({@link MemoryProviderRegistryService}), the
 * exact-id View/Route/Action protocol with committed receipts
 * ({@link MemoryViewService}), bounded prompt rendering
 * ({@link MemorySnapshotService}), the default three-tier composition strategy
 * ({@link DEFAULT_THREE_TIER_STRATEGY}), the `mnemon_view_route` and
 * `mnemon_view_action` tools, a memory-backed skill provider
 * ({@link MemorySkillProvider}), the {@link MemoryEnvironment} configuration
 * group, and the {@link memoryBundle} that wires every part into a harness
 * `BundleContext`. Memory text is only ever surfaced inside labeled quoted
 * envelopes, writes are approval-gated, and an action is reported committed
 * only when its receipt proves it.
 * @category Plugins
 */
export * from "./shared/index.js";
export * from "./backend/index.js";
