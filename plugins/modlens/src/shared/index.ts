/**
 * @module harness-modlens/shared
 * @description Shared surface for the modlens plugin.
 * @summary Exports the pure contracts, defaults, errors, environment config,
 * prompt text, schema, redaction and JSON helpers plus the decorated
 * `ModlensSettings` model. Imported by both the backend registrations and the
 * client contribution plane.
 */
export * from "./config.js";
export * from "./contracts.js";
export * from "./defaults.js";
export * from "./errors.js";
export * from "./models/modlens-settings.model.js";
export * from "./prompt.js";
export * from "./redact.js";
export * from "./schema.js";
export * from "./util/json.js";
