/**
 * @module harness-office
 * @description Sandboxed Office document tools for the decaf harness.
 * @summary v2 layout: `shared/` holds the pure contracts, formats, defaults,
 * configuration and error hierarchy; `backend/` holds the sandbox runner, the
 * admission-controlled kit service, the output store, the workspace reader, the
 * three model-facing tools and the `officeBundle` registration. The loader v2
 * scans this entry for the exported `{ name, register }` bundle.
 */
export * from "./shared/index";
export * from "./backend/index";
