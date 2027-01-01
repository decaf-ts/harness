import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  DCP_VERSION,
  createDefaultPolicy,
  policyCacheKey,
} from "@decaf-ts/integrations/control";
import {
  TestAssertionError,
  allowAllPolicy,
  captureRejection,
  createControl,
  denyPolicy,
  queryControl,
} from "./support.js";

function surface(manifest: Record<string, any>, id: string): any {
  return manifest.surfaces.find((entry: any) => entry.id === id);
}

describe("control manifest describe", () => {
  it("filters the default manifest by policy and reports stable revisions", async () => {
    const harness = createControl();
    try {
      const response = await harness.control.describe(
        {},
        { principal: "tester", channel: "tool" }
      );
      expect(response.ok).toBe(true);
      expect(response.v).toBe(DCP_VERSION);
      const manifest = response.result as Record<string, any>;
      expect(manifest.v).toBe("dcp-1");
      expect(manifest.server).toEqual({
        name: "harness",
        plugin: "control",
        version: "1.0.0",
        deployment: "local",
      });
      expect(manifest.manifestRev).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(manifest.policyRev).toBe("pv_1");
      expect(
        manifest.surfaces.map((entry: any) => entry.id)
      ).toEqual([
        "inbox",
        "session",
        "settings",
        "storyboard",
        "system",
        "usage",
        "workflow",
        "workspace",
      ]);

      // Default policy filters creator-launched mutations and workflow publishing out.
      expect(surface(manifest, "creator")).toBeUndefined();
      expect(surface(manifest, "workflow").ops["workflow.publish"]).toBeUndefined();
      expect(surface(manifest, "workflow").ops["workflow.run"]).toBeDefined();
      expect(surface(manifest, "storyboard").ops["storyboard.patch"]).toBeDefined();
      expect(harness.control.getManifestRev()).toBe(manifest.manifestRev);
    } finally {
      harness.dispose();
    }
  });

  it("projects compact, schema and full detail levels and rejects unknown detail", async () => {
    const harness = createControl();
    try {
      const compact = await harness.control.describe(
        { surface: "usage", detail: "compact" },
        { principal: "tester", channel: "tool" }
      );
      const compactOp = surface(
        compact.result as Record<string, any>,
        "usage"
      ).ops["usage.cost.summary"];
      expect(Object.keys(compactOp).sort()).toEqual([
        "kind",
        "risk",
        "summary",
        "tier",
        "version",
      ]);

      const schema = await harness.control.describe(
        { surface: "usage", detail: "schema" },
        { principal: "tester", channel: "tool" }
      );
      const schemaOp = surface(
        schema.result as Record<string, any>,
        "usage"
      ).ops["usage.cost.summary"];
      expect(schemaOp.args.type).toBe("object");
      expect(schemaOp.args.properties.project.type).toBe("string");
      expect(schemaOp.command).toMatchObject({ name: "costs", title: "Costs" });
      expect(schemaOp.phrases).toContain("show me the costs for {project}");
      expect(schemaOp.backing).toEqual({
        type: "provider",
        provider: "harness-cost",
      });

      const full = await harness.control.describe(
        { surface: "settings", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      const setOp = surface(
        full.result as Record<string, any>,
        "settings"
      ).ops["settings.set"];
      expect(setOp.requiresApproval).toBeUndefined();
      expect(setOp.command).toEqual({
        name: "setting",
        title: "Setting",
        hint: "<key> <value>",
      });
      expect(setOp.phrases).toEqual([
        "change setting {key} to {value}",
        "set {key} to {value}",
      ]);
      expect(setOp.backing).toEqual({
        type: "provider",
        provider: "harness-settings",
      });

      const fullWorkflow = await harness.control.describe(
        { surface: "workflow", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      expect(
        surface(fullWorkflow.result as Record<string, any>, "workflow").ops[
          "workflow.publish"
        ]
      ).toBeUndefined();

      const error = await captureRejection(() =>
        harness.control.describe(
          { detail: "everything" },
          { principal: "tester", channel: "tool" }
        )
      );
      expect(error.controlCode).toBe("VALIDATION");
    } finally {
      harness.dispose();
    }
  });

  it("returns {unchanged:true} only when both manifestRev and policyRev match", async () => {
    const harness = createControl();
    try {
      const first = await harness.control.describe(
        {},
        { principal: "tester", channel: "tool" }
      );
      const manifest = first.result as Record<string, any>;
      const unchanged = await harness.control.describe(
        {
          manifestRev: manifest.manifestRev,
          policyRev: manifest.policyRev,
        },
        { principal: "tester", channel: "tool" }
      );
      expect(unchanged.result).toEqual({
        unchanged: true,
        manifestRev: manifest.manifestRev,
        policyRev: manifest.policyRev,
      });

      const stalePolicy = await harness.control.describe(
        {
          manifestRev: manifest.manifestRev,
          policyRev: "pv_stale",
        },
        { principal: "tester", channel: "tool" }
      );
      expect(stalePolicy.result).not.toHaveProperty("unchanged");
      expect((stalePolicy.result as Record<string, any>).surfaces).toBeDefined();

      const staleManifest = await harness.control.describe(
        {
          manifestRev: "sha256:stale",
          policyRev: manifest.policyRev,
        },
        { principal: "tester", channel: "tool" }
      );
      expect(staleManifest.result).not.toHaveProperty("unchanged");
    } finally {
      harness.dispose();
    }
  });

  it("policy replacement bumps policyRev, invalidates the cache and clears subscriptions", async () => {
    const harness = createControl();
    try {
      const before = await harness.control.describe(
        {},
        { principal: "tester", channel: "tool" }
      );
      const beforeManifest = before.result as Record<string, any>;
      expect(beforeManifest.policyRev).toBe("pv_1");

      const subscription = await harness.control.subscribe(
        {
          v: DCP_VERSION,
          kind: "subscribe",
          surface: "storyboard",
          event: "step.shown",
        },
        { principal: "tester", channel: "tool" }
      );
      const subscriptionId = (subscription.result as Record<string, any>)
        .subscription as string;
      expect(typeof subscriptionId).toBe("string");

      const change = harness.control.replacePolicy({
        ...createDefaultPolicy(),
        policyRev: "pv_1",
      });
      expect(change.previous).toBe("pv_1");
      expect(change.current).toBe("pv_2");
      expect(change.changed).toBe(true);
      expect(harness.control.policyRev).toBe("pv_2");

      const after = await harness.control.describe(
        {},
        { principal: "tester", channel: "tool" }
      );
      const afterManifest = after.result as Record<string, any>;
      expect(afterManifest.policyRev).toBe("pv_2");
      expect(afterManifest.manifestRev).toBe(beforeManifest.manifestRev);
      expect(
        policyCacheKey(afterManifest.manifestRev, afterManifest.policyRev)
      ).not.toBe(
        policyCacheKey(beforeManifest.manifestRev, beforeManifest.policyRev)
      );

      const stale = await harness.control.describe(
        {
          manifestRev: beforeManifest.manifestRev,
          policyRev: beforeManifest.policyRev,
        },
        { principal: "tester", channel: "tool" }
      );
      expect(stale.result).not.toHaveProperty("unchanged");
      expect((stale.result as Record<string, any>).policyRev).toBe("pv_2");

      const expired = captureThrowSync(() =>
        harness.control.subscriptionEvents(subscriptionId, {
          channel: "tool",
        })
      );
      expect(expired.controlCode).toBe("NOT_FOUND");

      const freshSubscription = await harness.control.subscribe(
        {
          v: DCP_VERSION,
          kind: "subscribe",
          surface: "storyboard",
          event: "step.shown",
        },
        { principal: "tester", channel: "tool" }
      );
      expect(
        (freshSubscription.result as Record<string, any>).subscription
      ).not.toBe(subscriptionId);

      const explicit = harness.control.replacePolicy({
        ...createDefaultPolicy(),
        policyRev: "pv_custom_9",
      });
      expect(explicit.current).toBe("pv_custom_9");
      expect(harness.control.policyRev).toBe("pv_custom_9");
    } finally {
      harness.dispose();
    }
  });

  it("policy filtering controls visible surfaces and capabilities in describe", async () => {
    const harness = createControl();
    try {
      harness.control.replacePolicy(allowAllPolicy());
      const all = await harness.control.describe(
        {},
        { principal: "tester", channel: "tool" }
      );
      const manifest = all.result as Record<string, any>;
      expect(surface(manifest, "creator")).toBeDefined();
      expect(
        surface(manifest, "workflow").ops["workflow.publish"].requiresApproval
      ).toBeUndefined();
      const full = await harness.control.describe(
        { surface: "creator", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      expect(
        surface(full.result as Record<string, any>, "creator").ops[
          "creator.approve"
        ].requiresApproval
      ).toBe(true);

      const filtered = await harness.control.describe(
        { prefix: "usage" },
        { principal: "tester", channel: "tool" }
      );
      expect(
        (filtered.result as Record<string, any>).surfaces.map(
          (entry: any) => entry.id
        )
      ).toEqual(["usage"]);

      const tagged = await harness.control.describe(
        { tags: ["control"] },
        { principal: "tester", channel: "tool" }
      );
      expect(
        (tagged.result as Record<string, any>).surfaces.length
      ).toBeGreaterThan(0);

      harness.control.replacePolicy(denyPolicy("usage.*"));
      const denied = await harness.control.describe(
        {},
        { principal: "tester", channel: "tool" }
      );
      expect(surface(denied.result as Record<string, any>, "usage")).toBeUndefined();

      const viaQuery = await queryControl(
        harness.control,
        { surface: "system", query: "system.describe", args: { surface: "inbox" } },
        { principal: "tester" }
      );
      expect(viaQuery.ok).toBe(true);
      expect(
        (viaQuery.result as Record<string, any>).surfaces.map(
          (entry: any) => entry.id
        )
      ).toEqual(["inbox"]);
    } finally {
      harness.dispose();
    }
  });
});

function captureThrowSync(action: () => unknown): any {
  try {
    action();
  } catch (error: unknown) {
    return error;
  }
  throw new TestAssertionError("Expected the call to throw");
}
