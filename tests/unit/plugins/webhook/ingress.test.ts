import { isWebhookIngressRequest } from "../../../../src/backend/plugins/PluginHttpRegistry";
import {
  DEFAULT_WEBHOOK_SETTINGS,
  validateWebhookSettings,
} from "../../../../plugins/webhook/src/shared/settings";
import { describe, it, expect } from "vitest";

describe("webhook ingress path rule", () => {
  it("accepts exactly the segments the webhook settings accept", () => {
    for (const segment of [
      "primary",
      "MyHook",
      "my-hook_1.0",
      "UPPER",
      "a.b_c-D9",
    ]) {
      const path = `/webhooks/github/${segment}`;
      expect(
        validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, path }).valid
      ).toBe(true);
      expect(isWebhookIngressRequest("POST", path)).toBe(true);
    }
    for (const segment of ["", ".", "..", "has space", "a/b", "a?b", "a%20b"]) {
      const path = `/webhooks/github/${segment}`;
      expect(
        validateWebhookSettings({ ...DEFAULT_WEBHOOK_SETTINGS, path }).valid
      ).toBe(false);
      expect(isWebhookIngressRequest("POST", path)).toBe(false);
    }
  });

  it("refuses non-exact public ingress paths", () => {
    for (const rawUrl of [
      "/WEBHOOKS/github/primary",
      "/webhooks/GITHUB/primary",
      "/webhooks/github/primary/",
      "/webhooks/github/primary?x=1",
      "/webhooks/github/primary#fragment",
      "/webhooks/github/%70rimary",
      "/webhooks/github/.",
      "/webhooks/github/..",
      "/webhooks/github/a/b",
      "/webhooks/github/",
      "webhooks/github/primary",
    ]) {
      expect(isWebhookIngressRequest("POST", rawUrl)).toBe(false);
    }
    expect(isWebhookIngressRequest("GET", "/webhooks/github/primary")).toBe(false);
    expect(isWebhookIngressRequest("POST", undefined)).toBe(false);
  });
});
