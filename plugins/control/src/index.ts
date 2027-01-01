/**
 * @module harness-control
 * @description Package entrypoint for the control plugin, re-exporting its shared contracts and backend bundle.
 */
export * from "./shared/index.js";
export * from "./backend/index.js";
export { controlBundle as default } from "./backend/index.js";
