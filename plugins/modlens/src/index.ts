/**
 * @module harness-modlens
 * @description Vision bridge for the decaf harness
 * @summary Ports the audit-required capability surface of upstream
 * `@liustack/modlens` 3.27.5 (SAA-2057 verdict: CLEAN). The package turns a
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
 * and the {@link modlensBundle} that wires every part into a harness
 * `BundleContext`. Extracted image text is only ever surfaced as labeled
 * quoted data, and every provider failure is redacted before it reaches a
 * caller, log or model context.
 * @category Plugins
 */
export * from "./bundle.js";
export * from "./config.js";
export * from "./contracts.js";
export * from "./defaults.js";
export * from "./errors.js";
export * from "./image-input.js";
export * from "./net/network.js";
export * from "./prompt.js";
export * from "./providers/index.js";
export * from "./providers/agent-isolation.js";
export * from "./providers/api-keys.js";
export * from "./redact.js";
export * from "./schema.js";
export * from "./services/ModlensVisionService.js";
export * from "./skill/ModlensSkillProvider.js";
export * from "./tools/read-image.tool.js";
export * from "./util/json.js";
export * from "./util/spawn.js";
