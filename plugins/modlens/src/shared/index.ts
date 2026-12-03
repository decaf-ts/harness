/**
 * @module harness-modlens/shared
 * @description Shared surface for the modlens plugin.
 * @summary Exports the pure contracts, defaults, errors, environment config,
 * prompt text, schema, redaction and JSON helpers plus the decorated
 * `ModlensSettings` model. Imported by both the backend registrations and the
 * client contribution plane.
 */
export * from "./config";
export * from "./contracts";
export * from "./defaults";
export * from "./errors";
export * from "./models/modlens-settings.model";
export * from "./prompt";
export * from "./redact";
export * from "./schema";
export * from "./util/json";
