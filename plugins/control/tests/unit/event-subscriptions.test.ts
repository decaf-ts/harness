import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { DCP_VERSION } from "@decaf-ts/integrations/control";
import {
  captureRejection,
  createControl,
  denyPolicy,
  type ControlHarness,
} from "./support.js";

const PREFIXED_EVENTS: Array<[string, string]> = [
  ["settings", "settings.changed"],
  ["usage", "usage.changed"],
  ["inbox", "inbox.changed"],
  ["session", "session.changed"],
  ["workspace", "workspace.changed"],
];

async function subscribe(
  harness: ControlHarness,
  envelope: Record<string, unknown>,
  channel: "tool" | "command" | "voice" = "tool"
): Promise<Record<string, any>> {
  const response = await harness.control.subscribe(
    { v: DCP_VERSION, kind: "subscribe", ...envelope },
    { principal: "tester", channel }
  );
  return response.result as Record<string, any>;
}

async function wait(
  harness: ControlHarness,
  envelope: Record<string, unknown>,
  channel: "tool" | "command" | "voice" = "tool"
): Promise<Record<string, any>> {
  const response = await harness.control.wait(
    { v: DCP_VERSION, kind: "wait", ...envelope },
    { principal: "tester", channel }
  );
  return response.result as Record<string, any>;
}

describe("control prefixed event subscriptions", () => {
  it("subscribes to prefixed provider events and receives published events after the cursor", async () => {
    const harness = createControl();
    try {
      for (const [surface, eventName] of PREFIXED_EVENTS) {
        const created = await subscribe(harness, {
          surface,
          event: eventName,
        });
        expect(created.events).toEqual([]);
        expect(typeof created.subscription).toBe("string");
        expect(typeof created.cursor).toBe("string");

        const payload = { surface, marker: `${surface}-1` };
        harness.control.publishEvent(surface, eventName, payload);

        const read = harness.control.subscriptionEvents(
          created.subscription,
          { after: created.cursor, channel: "tool" }
        );
        expect(read.events).toHaveLength(1);
        expect(read.events[0]).toMatchObject({
          name: eventName,
          surface,
          payload,
        });

        const direct = await subscribe(harness, {
          surface,
          event: eventName,
          after: created.cursor,
        });
        expect(direct.events).toHaveLength(1);
        expect(direct.events[0]).toMatchObject({
          name: eventName,
          surface,
          payload,
        });
      }
    } finally {
      harness.dispose();
    }
  });

  it("resolves the short event alias for a prefixed provider event", async () => {
    const harness = createControl();
    try {
      const created = await subscribe(harness, {
        surface: "settings",
        event: "changed",
      });
      expect(typeof created.subscription).toBe("string");

      const payload = { key: "language", value: "en" };
      harness.control.publishEvent("settings", "settings.changed", payload);

      const read = harness.control.subscriptionEvents(created.subscription, {
        after: created.cursor,
        channel: "tool",
      });
      expect(read.events).toHaveLength(1);
      expect(read.events[0]).toMatchObject({
        name: "settings.changed",
        surface: "settings",
        payload,
      });

      const aliased = await subscribe(harness, {
        surface: "usage",
        event: "changed",
      });
      harness.control.publishEvent("usage", "usage.changed", { total: 3 });
      const aliasedRead = harness.control.subscriptionEvents(
        aliased.subscription,
        { after: aliased.cursor, channel: "tool" }
      );
      expect(aliasedRead.events).toHaveLength(1);
      expect(aliasedRead.events[0]).toMatchObject({
        name: "usage.changed",
        surface: "usage",
        payload: { total: 3 },
      });
    } finally {
      harness.dispose();
    }
  });

  it("wait resolves prefixed and aliased event selectors and returns published events", async () => {
    const harness = createControl();
    try {
      const created = await subscribe(harness, {
        surface: "settings",
        event: "settings.changed",
      });
      const settingsPayload = { key: "language", value: "pt" };
      harness.control.publishEvent(
        "settings",
        "settings.changed",
        settingsPayload
      );

      const waited = await wait(harness, {
        surface: "settings",
        event: "settings.changed",
        after: created.cursor,
        timeoutMs: 100,
      });
      expect(waited.timedOut).toBe(false);
      expect(waited.events).toHaveLength(1);
      expect(waited.events[0]).toMatchObject({
        name: "settings.changed",
        surface: "settings",
        payload: settingsPayload,
      });

      const aliased = await subscribe(harness, {
        surface: "settings",
        event: "settings.changed",
      });
      const aliasPayload = { key: "language", value: "fr" };
      harness.control.publishEvent("settings", "settings.changed", aliasPayload);
      const aliasWaited = await wait(harness, {
        surface: "settings",
        event: "changed",
        after: aliased.cursor,
        timeoutMs: 100,
      });
      expect(aliasWaited.timedOut).toBe(false);
      expect(aliasWaited.events).toHaveLength(1);
      expect(aliasWaited.events[0]).toMatchObject({
        name: "settings.changed",
        surface: "settings",
        payload: aliasPayload,
      });
    } finally {
      harness.dispose();
    }
  });

  it("keeps storyboard short event selectors working for subscribe and wait", async () => {
    const harness = createControl();
    try {
      const created = await subscribe(harness, {
        surface: "storyboard",
        event: "step.shown",
      });
      const payload = { run: "run-1", step: "step-1", rev: 2 };
      harness.control.publishEvent(
        "storyboard",
        "step.shown",
        payload,
        "run-1"
      );

      const read = harness.control.subscriptionEvents(created.subscription, {
        after: created.cursor,
        channel: "tool",
      });
      expect(read.events).toHaveLength(1);
      expect(read.events[0]).toMatchObject({
        name: "step.shown",
        surface: "storyboard",
        target: "run-1",
        payload,
      });

      const waited = await wait(harness, {
        surface: "storyboard",
        event: "step.shown",
        after: created.cursor,
        timeoutMs: 100,
      });
      expect(waited.timedOut).toBe(false);
      expect(waited.events).toHaveLength(1);
      expect(waited.events[0]).toMatchObject({
        name: "step.shown",
        surface: "storyboard",
        target: "run-1",
        payload,
      });
    } finally {
      harness.dispose();
    }
  });

  it("denies excluded event selectors across tool, command and voice channels", async () => {
    const harness = createControl();
    try {
      harness.control.replacePolicy(denyPolicy("settings.changed"));
      for (const channel of ["tool", "command", "voice"] as const) {
        for (const event of ["settings.changed", "changed"]) {
          const subscribeError = await captureRejection(() =>
            subscribe(harness, { surface: "settings", event }, channel)
          );
          expect(subscribeError.controlCode).toBe("POLICY_DENIED");
          expect(subscribeError.details?.reasonCode).toBe("EXPLICIT_DENY");

          const waitError = await captureRejection(() =>
            wait(
              harness,
              {
                surface: "settings",
                event,
                after: "e_0",
                timeoutMs: 100,
              },
              channel
            )
          );
          expect(waitError.controlCode).toBe("POLICY_DENIED");
          expect(waitError.details?.reasonCode).toBe("EXPLICIT_DENY");
        }
      }
    } finally {
      harness.dispose();
    }
  });
});
