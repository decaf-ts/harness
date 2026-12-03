/**
 * @module harness-modlens
 * @description Vision bridge for the decaf harness
 * @summary Ports the audit-required capability surface of upstream
 * `@liustack/modlens` 3.27.6 (SAA-2057 verdict: CLEAN). The package turns a
 * local image or an SSRF-guarded remote URL into typed vision evidence through
 * {@link ModlensVisionService}, which fails over across inline API providers
 * (Gemini, Anthropic, OpenAI-compatible) and agent CLIs (Antigravity, Claude
 * Code). It also supplies the `modlens_read_image` tool
 * ({@link ReadImageTool}), the bundled skill provider
 * ({@link ModlensSkillProvider}), the vision schema and normalizer
 * ({@link VISION_RESULT_SCHEMA}, {@link assertVisionResult}), the image input
 * gates ({@link loadImage}), the network guard
 * ({@link assertSafeRemoteTarget}), secret redaction
 * ({@link redactSecrets}), the {@link ModlensEnvironment} configuration group,
 * the `@panel`-decorated {@link ModlensSettings} client contribution, and the
 * {@link modlensBundle} that wires every imperative part into a harness
 * `BundleContext`. Extracted image text is only ever surfaced as labeled
 * quoted data, and every provider failure is redacted before it reaches a
 * caller, log or model context.
 * @category Plugins
 */
export * from "./shared/index.js";
export * from "./backend/index.js";
