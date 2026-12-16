/**
 * Browser-side type surface for the pre-bootstrap environment shim in
 * `src/frontend/src/index.html`.
 *
 * The harness core is environment-aware and reads `process.env` (for example
 * `LlmService` provider settings). In the browser those values come from the
 * `globalThis.process = { env: globalThis.ENV }` shim that runs before
 * bootstrap, so the client build only needs the declaration — not Node's
 * runtime types.
 */
declare const process: {
  env: Record<string, string | undefined>;
};
