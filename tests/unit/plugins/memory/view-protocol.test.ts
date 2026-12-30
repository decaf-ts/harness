import "reflect-metadata";
import type { MemoryMutationReceipt } from "../../../../plugins/memory/src/contracts";
import {
  MemoryError,
  MemoryValidationError,
} from "../../../../plugins/memory/src/errors";
import { captureRejection } from "../../core/helpers";
import {
  actionOfferOf,
  bootMemoryUnit,
  createTestProvider,
  routeOf,
  type MemoryUnit,
} from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const PROJECT_SOURCE = "source:mnemon-native:project";

describe("MemoryViewService protocol", () => {
  let unit: MemoryUnit;

  beforeEach(async () => {
    unit = await bootMemoryUnit("view-protocol");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("executes only exact route and action ids offered by the current View", async () => {
    const sessionId = "exact-ids";
    const view = await unit.views.compose({ sessionId });
    const offeredRoute = routeOf(view, "search", PROJECT_SOURCE);
    expect(offeredRoute.id).toBe(`${PROJECT_SOURCE}/search`);

    for (const routeId of [
      "search",
      `${PROJECT_SOURCE}/missing`,
      "source:something-else/search",
    ]) {
      await expect(
        unit.views.executeRoute({ sessionId, routeId })
      ).rejects.toBeInstanceOf(MemoryValidationError);
    }

    for (const offerId of [
      "mutate",
      `${PROJECT_SOURCE}/missing-action`,
      "source:something-else/mutate",
    ]) {
      await expect(
        unit.views.executeAction({ sessionId, offerId })
      ).rejects.toBeInstanceOf(MemoryValidationError);
    }
  });

  it("pins read grants to the View revision so later writes are not visible without recompiling", async () => {
    const sessionId = "pinned-grant";
    await unit.memory.remember({
      action: "add",
      layer: "project",
      content: "pinned-old-entry",
    });

    const view = await unit.views.compose({ sessionId });
    const grant = view.readGrants.find(
      (entry) => entry.sourceInstanceKey === PROJECT_SOURCE
    );
    expect(grant).toBeDefined();
    expect(grant?.revision).toBe(view.consistency.sourceRevisions[PROJECT_SOURCE]);

    const route = routeOf(view, "search", PROJECT_SOURCE);
    const before = await unit.views.executeRoute({
      sessionId,
      routeId: route.id,
      input: { query: "" },
    });
    expect(before.items.length).toBeGreaterThan(0);
    for (const item of before.items) {
      expect(item.revision).toBe(grant?.revision);
    }
    expect(before.items.map((item) => item.text)).toContain("pinned-old-entry");

    await unit.memory.remember({
      action: "add",
      layer: "project",
      content: "pinned-new-entry",
    });

    const after = await unit.views.executeRoute({
      sessionId,
      routeId: route.id,
      input: { query: "" },
    });
    expect(after.items.map((item) => item.text)).not.toContain(
      "pinned-new-entry"
    );
    expect(after.items.map((item) => item.text)).toContain("pinned-old-entry");
  });

  it("enforces the source route call budget", async () => {
    const sessionId = "route-budget";
    const view = await unit.views.compose({ sessionId });
    const inspect = routeOf(view, "inspect", PROJECT_SOURCE);

    await unit.views.executeRoute({ sessionId, routeId: inspect.id });
    await unit.views.executeRoute({ sessionId, routeId: inspect.id });

    const error = await captureRejection(
      unit.views.executeRoute({ sessionId, routeId: inspect.id })
    );
    expect(error).toBeInstanceOf(MemoryError);
    expect((error as MemoryError).code).toBe(429);
    expect((error as Error).message).toContain("exceeded its 2 call budget");
  });

  it("returns a committed receipt for a valid action and enforces the action budget", async () => {
    const sessionId = "action-receipt";
    const view = await unit.views.compose({ sessionId });
    const offer = actionOfferOf(view, "mutate", PROJECT_SOURCE);

    const receipt = await unit.views.executeAction({
      sessionId,
      offerId: offer.id,
      input: { action: "add", content: "written-by-action", importance: "critical" },
    });

    expect(receipt.status).toBe("succeeded");
    expect(receipt.completion).toBe("committed");
    expect(receipt.committedAt).toBeDefined();
    expect(Number.isFinite(Date.parse(receipt.committedAt as string))).toBe(true);
    expect(receipt.revision).toMatch(/^[a-f0-9]{64}$/u);

    const records = await unit.memory.records("project");
    expect(records.map((record) => record.content)).toContain(
      "written-by-action"
    );

    const error = await captureRejection(
      unit.views.executeAction({
        sessionId,
        offerId: offer.id,
        input: { action: "add", content: "second-write" },
      })
    );
    expect(error).toBeInstanceOf(MemoryError);
    expect((error as MemoryError).code).toBe(429);
    expect((error as Error).message).toContain("exceeded its call budget");
  });

  it("rejects an action whose driver does not report a committed receipt", async () => {
    const variants: Array<Partial<MemoryMutationReceipt>> = [
      { status: "failed", completion: "committed" },
      { status: "succeeded", completion: "accepted" },
      { status: "succeeded", completion: "committed", committedAt: "not-a-date" },
      { status: "succeeded", completion: "committed", committedAt: undefined },
    ];

    for (const [index, override] of variants.entries()) {
      const receiptUnit = await bootMemoryUnit(`view-receipt-${index}`, {
        registerLocal: false,
      });
      try {
        const { definition } = createTestProvider({
          id: `receipt-provider-${index}`,
          typeId: `receipt-source-${index}`,
          mutate: async () => ({
            id: `receipt-${index}`,
            viewId: "view",
            offerId: "offer",
            sourceInstanceKey: `source:receipt-provider-${index}:receipt-source-${index}`,
            status: "succeeded",
            completion: "committed",
            committedAt: new Date().toISOString(),
            ...override,
          }),
        });
        receiptUnit.providers.registerProvider(definition);

        const sessionId = `receipt-session-${index}`;
        const view = await receiptUnit.views.compose({ sessionId });
        const offer = actionOfferOf(view);

        const error = await captureRejection(
          receiptUnit.views.executeAction({ sessionId, offerId: offer.id })
        );
        expect(error).toBeInstanceOf(MemoryError);
        expect((error as MemoryError).code).toBe(502);
        expect((error as Error).message).toContain(
          "did not report a committed receipt"
        );
      } finally {
        await receiptUnit.dispose();
      }
    }
  });

  it("bounds evidence by result count and character budget", async () => {
    unit.views.configure({ budget: { maxEvidenceResults: 1, maxEvidenceCharacters: 8 } });
    const sessionId = "evidence-caps";
    await unit.memory.remember({
      action: "add",
      layer: "project",
      content: "first-entry-is-longer-than-eight",
    });
    await unit.memory.remember({
      action: "add",
      layer: "project",
      content: "second-entry-is-also-long",
    });

    const view = await unit.views.compose({ sessionId });
    const route = routeOf(view, "search", PROJECT_SOURCE);
    const evidence = await unit.views.executeRoute({
      sessionId,
      routeId: route.id,
      input: { query: "" },
    });

    expect(evidence.items).toHaveLength(1);
    expect(evidence.items[0].text.length).toBeLessThanOrEqual(8);
    expect(evidence.truncated).toBe(true);
  });
});
