import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_WEBHOOK_SETTINGS,
  normalizeWebhookSettings,
  validateWebhookSettings,
  WEBHOOK_PATH_PATTERN,
} from "../../../../plugins/webhook/src/shared/settings";
import { describe, it, expect } from "vitest";

describe("webhook settings validation", () => {
  it("webhook settings defaults match the manifest schema", () => {
    const manifest = JSON.parse(
      readFileSync(
        join(process.cwd(), "plugins/webhook/package.json"),
        "utf8"
      )
    );
    const plugin = manifest.decaf.plugin;
    expect(plugin.id).toBe("webhook");
    expect(plugin.localUserOnly).toBe(true);
    expect(plugin.config.redactExempt).toEqual(["secretEnv"]);
    expect(plugin.config.defaults).toEqual(DEFAULT_WEBHOOK_SETTINGS);
    expect(
      new RegExp(plugin.config.schema.properties.path.pattern).source
    ).toBe(WEBHOOK_PATH_PATTERN.source);
    expect(plugin.config.schema.properties.secretEnv.pattern).toBe(
      "^[A-Z_][A-Z0-9_]*$"
    );
    expect(plugin.config.schema.properties.maxBodyBytes.minimum).toBe(1024);
    expect(plugin.config.schema.properties.maxBodyBytes.maximum).toBe(26214400);
  });

  it("webhook settings validation table", () => {
    expect(validateWebhookSettings(DEFAULT_WEBHOOK_SETTINGS)).toEqual({
      valid: true,
      errors: {},
    });
    expect(normalizeWebhookSettings(undefined)).toEqual(DEFAULT_WEBHOOK_SETTINGS);
    expect(
      validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, enabled: "yes" })
        .errors.enabled
    ).toBe("invalid-boolean");
    expect(
      validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, source: "" })
        .errors.source
    ).toBe("invalid-source");
    for (const path of [
      "",
      "/webhooks/github/.",
      "/webhooks/github/..",
      "/webhooks/github/",
      "/webhooks/github/a/b",
      "/webhooks/gitlab/primary",
      "/WEBHOOKS/github/primary",
      "/webhooks/github/has space",
      "/webhooks/github/primary?x=1",
      "/webhooks/github/primary/",
      "webhooks/github/primary",
    ]) {
      expect(
        validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, path }).errors
          .path
      ).toBe("invalid-path");
    }
    for (const secretEnv of ["", "lower", "A-B", "1ABC", "A B"]) {
      expect(
        validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, secretEnv })
          .errors.secretEnv
      ).toBe("invalid-secret-env");
    }
    for (const maxBodyBytes of [1023, 26214401, 1000.5, "1024"]) {
      expect(
        validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, maxBodyBytes })
          .errors.maxBodyBytes
      ).toBe("invalid-max-body");
    }
    for (const path of [
      "/webhooks/github/my-hook_1.0",
      "/webhooks/github/MyHook",
    ]) {
      expect(
        validateWebhookSettings({
          ...DEFAULT_WEBHOOK_SETTINGS,
          path,
          maxBodyBytes: 1024,
        }).valid
      ).toBe(true);
    }
    const redacted = normalizeWebhookSettings({
      ...DEFAULT_WEBHOOK_SETTINGS,
      secretEnv: "***redacted***",
      source: "***redacted***",
    });
    expect(redacted.secretEnv).toBe(DEFAULT_WEBHOOK_SETTINGS.secretEnv);
    expect(redacted.source).toBe(DEFAULT_WEBHOOK_SETTINGS.source);
  });
});
