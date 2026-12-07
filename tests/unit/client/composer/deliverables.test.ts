/**
 * Verification tests for SAA-2761 — SAA-2692 Phase 6.7 (UI-07), deliverable UI.
 *
 * Scope (SAA-2761 exit assertion 2): the pure deliverable projection in
 * `deliverables.ts` and the framework-free `DeliverablesController` driven
 * through its `DeliverableHistorySource` / `DeliverableContentSource` seams.
 * No Angular, no DOM, no real timers — fake history and content sources plus
 * deferred promises exercise the projection, preview read, and stale-generation
 * behaviour deterministically.
 */
import {
  deliverableExtension,
  deliverableFileName,
  deliverableFromEvent,
  deliverableStatusLabel,
  formatDeliverableBytes,
  isDeliverableView,
  isTextDeliverable,
  projectDeliverables,
  type DeliverableEventLike,
  type DeliverableViewLike,
} from "../../../../src/client/app/pages/chat/composer/deliverables";
import {
  DeliverablesController,
  emptyDeliverablesState,
  type DeliverableContentSource,
  type DeliverableHistorySource,
} from "../../../../src/client/app/pages/chat/composer/deliverables.controller";

class Deferred<T> {
  readonly promise: Promise<T>;
  resolve!: (value: T) => void;
  reject!: (reason?: unknown) => void;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }
}

class FakeHistory implements DeliverableHistorySource {
  readonly calls: string[] = [];

  constructor(private readonly impl: (sessionId: string) => Promise<DeliverableEventLike[]>) {}

  history(sessionId: string): Promise<DeliverableEventLike[]> {
    this.calls.push(sessionId);
    return this.impl(sessionId);
  }
}

class FakeContent implements DeliverableContentSource {
  readonly reads: Array<{ workspaceId: string; path: string }> = [];

  constructor(private readonly impl: (workspaceId: string, path: string) => Promise<string | null>) {}

  read(workspaceId: string, path: string): Promise<string | null> {
    this.reads.push({ workspaceId, path });
    return this.impl(workspaceId, path);
  }
}

function deliverable(overrides: Partial<DeliverableViewLike> = {}): DeliverableViewLike {
  return {
    id: "d1",
    reference: "ref-1",
    kind: "file",
    title: "Report",
    path: "reports/report.md",
    status: "present",
    sessionId: "s1",
    createdAt: 1_000,
    updatedAt: 1_000,
    mimeType: "text/markdown",
    size: 2_048,
    ...overrides,
  };
}

function toolResult(seq: number, value: DeliverableViewLike): DeliverableEventLike {
  return {
    seq,
    type: "tool/result",
    payload: { result: { meta: { deliverable: value } } },
    ts: 1_000 + seq,
  };
}

describe("deliverable projection helpers", () => {
  it("extracts payload.result.meta.deliverable from a tool/result event", () => {
    const value = deliverable();
    const event = toolResult(7, value);
    expect(deliverableFromEvent(event)).toEqual(value);
  });

  it("ignores non-tool/result events and events without a deliverable", () => {
    expect(
      deliverableFromEvent({ seq: 1, type: "tool/call", payload: { result: { meta: {} } } }),
    ).toBeNull();
    expect(deliverableFromEvent({ seq: 1, type: "tool/result", payload: {} })).toBeNull();
    expect(deliverableFromEvent({ seq: 1, type: "tool/result", payload: { result: {} } })).toBeNull();
  });

  it("rejects malformed deliverable shapes", () => {
    expect(isDeliverableView(null)).toBe(false);
    expect(isDeliverableView({ id: "", path: "x", title: "x", status: "present", sessionId: "s" })).toBe(false);
    expect(
      isDeliverableView({ id: "d", path: "x", title: "x", status: "weird", sessionId: "s" }),
    ).toBe(false);
    expect(isDeliverableView(deliverable())).toBe(true);
    const event = {
      seq: 1,
      type: "tool/result",
      payload: { result: { meta: { deliverable: { id: "d" } } } },
    };
    expect(deliverableFromEvent(event)).toBeNull();
  });

  it("dedupes by id, keeps the latest status, and preserves first-seen order", () => {
    const events: DeliverableEventLike[] = [
      toolResult(3, deliverable({ id: "a", status: "changed" })),
      toolResult(1, deliverable({ id: "a", status: "present" })),
      toolResult(2, deliverable({ id: "b", status: "present" })),
      toolResult(4, deliverable({ id: "b", status: "missing" })),
      toolResult(5, deliverable({ id: "c", status: "present" })),
    ];

    const projected = projectDeliverables(events);
    expect(projected.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(projected.find((item) => item.id === "a")?.status).toBe("changed");
    expect(projected.find((item) => item.id === "b")?.status).toBe("missing");
  });

  it("derives file name and extension from the path", () => {
    expect(deliverableFileName(deliverable({ path: "work/reports/out.md" }))).toBe("out.md");
    expect(deliverableFileName(deliverable({ path: "C:\\tmp\\out.txt" }))).toBe("out.txt");
    expect(deliverableFileName(deliverable({ path: "", title: "Only Title" }))).toBe("Only Title");
    expect(deliverableFileName(deliverable({ path: "", title: "", id: "fallback-id" }))).toBe(
      "fallback-id",
    );

    expect(deliverableExtension(deliverable({ path: "out.md" }))).toBe("MD");
    expect(deliverableExtension(deliverable({ path: "archive.tar.gz" }))).toBe("GZ");
    expect(deliverableExtension(deliverable({ path: "README" }))).toBe("");
    expect(deliverableExtension(deliverable({ path: ".hidden" }))).toBe("");
  });

  it("decides text deliverables from MIME first, then extension", () => {
    expect(isTextDeliverable(deliverable({ mimeType: "text/plain" }))).toBe(true);
    expect(isTextDeliverable(deliverable({ mimeType: "application/json" }))).toBe(true);
    expect(isTextDeliverable(deliverable({ mimeType: "image/png", path: "a.txt" }))).toBe(false);
    expect(isTextDeliverable(deliverable({ mimeType: undefined, path: "notes.md" }))).toBe(true);
    expect(isTextDeliverable(deliverable({ mimeType: undefined, path: "photo.png" }))).toBe(false);
  });

  it("labels statuses and formats byte sizes", () => {
    expect(deliverableStatusLabel(deliverable({ status: "present" }))).toBe("Present");
    expect(deliverableStatusLabel(deliverable({ status: "changed" }))).toBe("Changed");
    expect(deliverableStatusLabel(deliverable({ status: "missing" }))).toBe("Missing");

    expect(formatDeliverableBytes(undefined)).toBe("");
    expect(formatDeliverableBytes(0)).toBe("");
    expect(formatDeliverableBytes(512)).toBe("512 B");
    expect(formatDeliverableBytes(1_536)).toBe("1.5 KB");
    expect(formatDeliverableBytes(2 * 1024 * 1024)).toBe("2.0 MB");
  });
});

describe("DeliverablesController", () => {
  it("loads and projects deliverables from the history source", async () => {
    const history = new FakeHistory(async () => [
      toolResult(1, deliverable({ id: "a", status: "present" })),
      toolResult(2, deliverable({ id: "b", status: "changed" })),
    ]);
    const controller = new DeliverablesController({ history });

    await controller.load("s1");

    const state = controller.getState();
    expect(history.calls).toEqual(["s1"]);
    expect(state.sessionId).toBe("s1");
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
    expect(state.items.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("resets to an empty state when loaded with no session", async () => {
    const history = new FakeHistory(async () => [toolResult(1, deliverable())]);
    const controller = new DeliverablesController({ history });

    await controller.load("s1");
    await controller.load(null);

    expect(controller.getState()).toEqual(emptyDeliverablesState(null));
    expect(history.calls).toEqual(["s1"]);
  });

  it("surfaces a history failure as state.error", async () => {
    const history = new FakeHistory(async () => {
      throw new Error("history down");
    });
    const controller = new DeliverablesController({ history });

    await controller.load("s1");

    const state = controller.getState();
    expect(state.loading).toBe(false);
    expect(state.error).toBe("history down");
    expect(state.items).toEqual([]);
  });

  it("opens a deliverable and reads its text through the content seam", async () => {
    const content = new FakeContent(async () => "file contents");
    const controller = new DeliverablesController({
      history: new FakeHistory(async () => []),
      content,
    });
    const item = deliverable();

    await controller.open(item, "workspace-1");

    const open = controller.getState().open;
    expect(content.reads).toEqual([{ workspaceId: "workspace-1", path: item.path }]);
    expect(open).toMatchObject({ id: item.id, loading: false, text: "file contents", error: null });
  });

  it("surfaces a content read failure on open.error", async () => {
    const content = new FakeContent(async () => {
      throw new Error("cannot read");
    });
    const controller = new DeliverablesController({
      history: new FakeHistory(async () => []),
      content,
    });

    await controller.open(deliverable(), "workspace-1");

    const open = controller.getState().open;
    expect(open?.loading).toBe(false);
    expect(open?.text).toBeNull();
    expect(open?.error).toBe("cannot read");
  });

  it("opens without reading when no workspace is provided", async () => {
    const content = new FakeContent(async () => "unused");
    const controller = new DeliverablesController({
      history: new FakeHistory(async () => []),
      content,
    });

    await controller.open(deliverable(), null);

    const open = controller.getState().open;
    expect(open?.loading).toBe(false);
    expect(open?.text).toBeNull();
    expect(content.reads).toEqual([]);
  });

  it("closes the preview and clears the open state", async () => {
    const controller = new DeliverablesController({
      history: new FakeHistory(async () => []),
      content: new FakeContent(async () => "text"),
    });
    await controller.open(deliverable(), "workspace-1");
    expect(controller.getState().open).not.toBeNull();

    controller.close();
    expect(controller.getState().open).toBeNull();
  });

  it("ignores a stale load result when a newer load supersedes it", async () => {
    const stale = new Deferred<DeliverableEventLike[]>();
    const history = new FakeHistory((sessionId) => {
      if (sessionId === "s1") return stale.promise;
      return Promise.resolve([toolResult(1, deliverable({ id: "fresh", sessionId: "s2" }))]);
    });
    const controller = new DeliverablesController({ history });

    const first = controller.load("s1");
    const second = controller.load("s2");
    await second;

    expect(controller.getState().sessionId).toBe("s2");
    expect(controller.getState().items.map((item) => item.id)).toEqual(["fresh"]);

    stale.resolve([toolResult(1, deliverable({ id: "stale", sessionId: "s1" }))]);
    await first;

    const state = controller.getState();
    expect(state.sessionId).toBe("s2");
    expect(state.items.map((item) => item.id)).toEqual(["fresh"]);
  });

  it("ignores a stale open result after the preview is closed", async () => {
    const deferred = new Deferred<string | null>();
    const content = new FakeContent(() => deferred.promise);
    const controller = new DeliverablesController({
      history: new FakeHistory(async () => []),
      content,
    });

    const opening = controller.open(deliverable(), "workspace-1");
    controller.close();
    deferred.resolve("late text");
    await opening;

    expect(controller.getState().open).toBeNull();
  });

  it("refresh reloads the current session", async () => {
    const history = new FakeHistory(async () => [toolResult(1, deliverable())]);
    const controller = new DeliverablesController({ history });

    await controller.load("s1");
    await controller.refresh();

    expect(history.calls).toEqual(["s1", "s1"]);
  });

  it("retries a failed preview through the content seam", async () => {
    let fail = true;
    const content = new FakeContent(async () => {
      if (fail) throw new Error("temporary");
      return "recovered text";
    });
    const controller = new DeliverablesController({
      history: new FakeHistory(async () => []),
      content,
    });

    await controller.open(deliverable(), "workspace-1");
    expect(controller.getState().open?.error).toBe("temporary");

    fail = false;
    await controller.retryOpen("workspace-1");

    expect(controller.getState().open?.text).toBe("recovered text");
    expect(controller.getState().open?.error).toBeNull();
  });

  it("notifies subscribers and detaches on unsubscribe", async () => {
    const history = new FakeHistory(async () => []);
    const controller = new DeliverablesController({ history });
    const snapshots: Array<string | null> = [];
    const unsubscribe = controller.subscribe((state) => snapshots.push(state.sessionId));

    await controller.load("s1");
    expect(snapshots).toContain("s1");

    unsubscribe();
    const before = snapshots.length;
    await controller.load("s2");
    expect(snapshots.length).toBe(before);
  });
});
