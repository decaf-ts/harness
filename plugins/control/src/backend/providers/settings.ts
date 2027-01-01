/**
 * @description Registers the `settings` control surface for listing and changing control-writable host settings.
 */
import {
  controlError,
  createHandle,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import { guardedHandler, objectSchema } from "./helpers.js";

const DESCRIBE_ARGS: ControlJsonSchema = objectSchema({
  prefix: { type: "string" },
});

const SET_ARGS: ControlJsonSchema = objectSchema(
  {
    key: { type: "string" },
    value: {},
  },
  ["key", "value"]
);

/**
 * @description Registers the settings control surface
 * @summary Exposes `settings.describe` (catalog listing filtered by optional
 * key prefix) and `settings.set` (resolve, validate, optimistic-revision check,
 * write and publish `settings.changed`), plus the matching query and event.
 * `settings.set` is exposed as the curated `/setting <key> <value>` command and
 * voice phrases `change setting ...` / `set ... to ...`. Protected or
 * non-writable keys are refused by the settings catalog.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the settings surface.
 * @function registerSettingsProvider
 * @category Control
 */
export function registerSettingsProvider(control: ControlService): () => void {
  const describeHandler = guardedHandler(async (args: Record<string, any>) => {
    const prefix =
      typeof args.prefix === "string" && args.prefix.trim()
        ? args.prefix.trim()
        : undefined;
    const descriptors = await control.settings.list(prefix);
    return {
      items: descriptors,
      count: descriptors.length,
      policyRev: control.policyRev,
    };
  });
  const setHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const key = typeof args.key === "string" ? args.key.trim() : "";
    if (!key) {
      throw controlError("VALIDATION", "settings.set requires a key");
    }
    const resolved = await control.settings.resolve(key);
    const value = control.settings.validate(resolved.descriptor, args.value);
    const before = await control.resolveRevisionInfo(
      "settings",
      "settings.set",
      "op",
      undefined,
      { key: resolved.key },
      { session: typeof context.session === "string" ? context.session : undefined }
    );
    const expectedRev =
      typeof context.expectedRev === "number" ? context.expectedRev : undefined;
    if (expectedRev !== undefined && expectedRev !== before.rev) {
      let current: unknown;
      try {
        current = await control.settings.currentValue(resolved);
      } catch {
        current = undefined;
      }
      throw controlError("STALE_REVISION", "setting revision is stale", {
        rev: before.rev,
        current: {
          key: resolved.key,
          rev: before.rev,
          ...(current !== undefined ? { value: current } : {}),
        },
      });
    }
    const saved = await control.settings.write(resolved, value);
    const rev = before.rev + 1;
    control.recordSettingRevision(resolved.key, rev, saved);
    control.publishEvent(
      "settings",
      "settings.changed",
      {
        key: resolved.key,
        value: saved,
        rev,
      },
      resolved.key
    );
    return {
      ref: createHandle("setting", resolved.key),
      key: resolved.key,
      value: saved,
      rev,
    };
  });
  const descriptor = {
    id: "settings",
    title: "Settings",
    version: 1,
    tags: ["control"],
    ops: {
      "settings.describe": {
        kind: "query",
        risk: "read",
        tier: "read",
        version: 1,
        summary: "List registered setting descriptors and allowed values",
        args: DESCRIBE_ARGS,
        command: false,
        backing: { type: "provider", provider: "harness-settings" },
      },
      "settings.set": {
        kind: "execute",
        risk: "write",
        tier: "app",
        version: 1,
        summary: "Change a registered, control-writable setting",
        args: SET_ARGS,
        command: { name: "setting", title: "Setting", hint: "<key> <value>" },
        phrases: [
          "change setting {key} to {value}",
          "set {key} to {value}",
        ],
        backing: { type: "provider", provider: "harness-settings" },
      },
    },
    queries: {
      "settings.describe": {
        version: 1,
        summary: "List registered setting descriptors and allowed values",
        risk: "read",
        tier: "read",
        args: DESCRIBE_ARGS,
        backing: { type: "provider", provider: "harness-settings" },
      },
    },
    events: {
      "settings.changed": {
        version: 1,
        summary: "A control-writable setting changed",
        payload: "SettingsDelta",
        risk: "read",
        tier: "read",
      },
    },
  };
  return control.registerSurface(descriptor as any, {
    ops: {
      "settings.describe": describeHandler,
      "settings.set": setHandler,
    },
    queries: { "settings.describe": describeHandler },
    events: { "settings.changed": () => undefined },
  });
}
