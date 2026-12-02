/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, process */
"use strict";

/**
 * Decaf metadata re-registration shim for the with-ai skill installer.
 *
 * The standalone `decaf-with-ai install-skills` CLI can load two copies of
 * `@decaf-ts/core` (the top-level one and the nested copy pulled in by
 * `@decaf-ts/crypto`). Both copies call `Metadata.registerLibrary`, which
 * throws `Library already @decaf-ts/core registered with version ...` on the
 * second call. The harness vendor path resolves every `@decaf-ts/*` import
 * from `harness/node_modules`, so it does not normally hit this, but the shim
 * is preloaded anyway so a nested copy or a standalone CLI invocation stays
 * idempotent.
 *
 * It must be loaded before `@decaf-ts/core` is imported. `tools/skills/
 * install-skills.cjs` requires it first; for the standalone CLI use:
 *
 *   node --require tools/skills/registration-shim.cjs \
 *     tools/vendor/with-ai/lib/cjs/bin/cli.cjs install-skills ...
 *
 * @module harness.tools.skills.registration-shim
 */

/**
 * Resolve the decoration package that owns the shared `Metadata` registry.
 * Prefer an explicit `WITH_AI_DECORATION_ROOT` (a node_modules directory) so
 * the shim can target a standalone with-ai install; otherwise resolve the
 * harness dependency.
 * @return {object|undefined} the decoration module, when resolvable
 */
function resolveDecoration() {
  const root = process.env.WITH_AI_DECORATION_ROOT;
  if (root) {
    try {
      return require(require("node:path").join(root, "@decaf-ts", "decoration"));
    } catch {
      // fall through to normal resolution
    }
  }
  try {
    return require("@decaf-ts/decoration");
  } catch {
    return undefined;
  }
}

const decoration = resolveDecoration();
const Metadata = decoration && decoration.Metadata;

if (Metadata) {
  if (typeof Metadata.allowReregistration === "function") {
    Metadata.allowReregistration(true);
  } else {
    Metadata._allowReRegistration = true;
  }
}
