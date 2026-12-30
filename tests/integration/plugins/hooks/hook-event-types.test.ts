/**
 * @module harness/tests/integration/plugins/hooks/hook-event-types.test
 * @summary The built hooks plugin registers `hook/invoked` and `hook/result`
 * in the host's session event type registry under the `events` capability.
 * Boots from the built `lib/esm` tree and plugin `dist`.
 */
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bootHooksServer } from "./hooks-support";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const ROOT = resolve(__dirname, "../../../..");

describe("hooks plugin session event types (built plugin)", () => {
  it("registers hook/invoked and hook/result in the host registry", async () => {
    const harness = await bootHooksServer();
    try {
      const models = await import(
        pathToFileURL(join(ROOT, "lib/esm/shared/session/models.js")).href
      );
      expect(models.sessionEventTypes.get("hook/invoked")).toBeDefined();
      expect(models.sessionEventTypes.get("hook/result")).toBeDefined();
    } finally {
      await harness.close();
    }
  });
});
