/**
 * @module harness-creator
 * @description Creator-mode plugin for the decaf harness.
 * @summary Ships the five first-party creator skills, the creator theme, and an
 * optional gated decaf-ts subset. `@decaf-ts/with-ai` is a build-time
 * devDependency only; runtime decryption uses `@decaf-ts/crypto`. The package
 * entry exports the backend bundle surface and re-exports {@link creatorBundle}
 * as the default export the harness plugin loader registers.
 * @category Plugins
 */
export * from "./backend/index.js";
export { creatorBundle as default } from "./backend/index.js";
