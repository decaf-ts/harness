/**
 * @module harness-prompt-studio/ui/components/workspace/dataset-drafts/spec
 * @summary Unit cases of the single dataset draft and save owner: backups store only dirty
 * entities (within the localStorage quota for large datasets), a stale item save keeps both
 * texts as versions with a notice, a stale affix save keeps the newer stored value, replay never
 * replaces newer server text, and keepalive skips bodies over the 64 KiB limit.
 */
import type { TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  promptStudioDatasetView,
  promptStudioItem,
  fakePromptStudioTransport,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
import type { PromptStudioTransport } from "../../transport/client";
import { readDatasetBackups } from "./backup";
import { PromptStudioDatasetDrafts } from "./dataset-drafts";

const NOW = 1_700_000_000_000;

function view(items = [
  promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "first", version: 1, updatedAt: NOW }),
  promptStudioItem({ id: "i2", datasetId: "d1", order: 1, text: "second", version: 1, updatedAt: NOW }),
]) {
  return promptStudioDatasetView({
    id: "d1",
    name: "Tickets",
    prefix: "[",
    suffix: "]",
    items,
    updatedAt: NOW,
  });
}

let transport: FakePromptStudioTransport;
let store: PromptStudioDatasetDrafts;

const api = (): PromptStudioTransport => transport as unknown as PromptStudioTransport;

function host(writerId = "w1") {
  return {
    transport: api(),
    translate: { instant: (key: string) => key } as unknown as TranslateService,
    writerId: () => writerId,
  };
}

function createStore(writerId = "w1"): PromptStudioDatasetDrafts {
  return new PromptStudioDatasetDrafts(host(writerId));
}

beforeEach(() => {
  localStorage.clear();
  transport = fakePromptStudioTransport({ datasetViews: { d1: view() } });
  store = createStore();
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("PromptStudioDatasetDrafts", () => {
  it("[F6] backs up only the dirty item of a large dataset, within the storage quota", () => {
    const big = "x".repeat(199_000);
    const items = Array.from({ length: 15 }, (_, index) =>
      promptStudioItem({
        id: `i${index + 1}`,
        datasetId: "d1",
        order: index,
        text: big,
        version: 1,
        updatedAt: NOW,
      })
    );
    transport = fakePromptStudioTransport({
      datasetViews: { d1: view(items) },
    });
    store = createStore();
    store.attach(view(items));
    store.changeItem("i1", `${big}!`);
    expect(store.backup(["d1"])).toBe(true);
    const entries = readDatasetBackups(localStorage, "d1");
    expect(entries).toHaveLength(1);
    expect(Object.keys(entries[0].base.items)).toEqual(["i1"]);
    expect(Object.keys(entries[0].local.items)).toEqual(["i1"]);
    const raw = localStorage.getItem(
      `dcf-harness.prompt-studio.dataset-backup.d1.w1`
    )!;
    // Only the dirty item twice (base and local), not the whole 15-item dataset twice.
    expect(raw.length).toBeLessThan(big.length * 2 + 1000);
  });

  it("[F3] a stale item save keeps both texts as versions and reports a notice", async () => {
    store.attach(view());
    await api().patchItem("i1", {
      text: "FROM TAB B",
      baseVersion: 1,
      baseUpdatedAt: NOW,
    });
    store.changeItem("i1", "FROM TAB A");
    expect(await store.flush(["d1"])).toBe(true);
    expect(store.notices().map((row) => row.notice.kind)).toContain("item-conflict");
    expect(store.item("i1")).toMatchObject({ text: "FROM TAB A", version: 2 });
    expect(transport["patchItem"]).toHaveBeenLastCalledWith("i1", {
      text: "FROM TAB A",
      baseVersion: 1,
      baseUpdatedAt: NOW,
    });
  });

  it("[F3-affix] a stale prefix save keeps the newer stored value and reports a notice", async () => {
    store.attach(view());
    await api().patchDataset("d1", { prefix: "OTHER", baseUpdatedAt: NOW });
    store.changeAffix("d1", "prefix", "MINE");
    expect(await store.flush(["d1"])).toBe(true);
    expect(store.notices().map((row) => row.notice.kind)).toContain("affix-conflict");
    expect(store.view("d1")?.prefix).toBe("OTHER");
    expect(store.affixValue("d1", "prefix", store.view("d1")?.prefix ?? "")).toBe("OTHER");
    expect(store.hasDirty()).toBe(false);
  });

  it("[fix4] replay over an item the server moved past keeps the server text and shows the old draft", async () => {
    const first = createStore("w-old");
    first.attach(view());
    first.changeItem("i1", "LOCAL DRAFT");
    first.backup(["d1"]);
    // Another tab saved a newer text while the page was gone.
    await api().patchItem("i1", {
      text: "NEWER SERVER",
      baseVersion: 1,
      baseUpdatedAt: NOW,
    });
    const fresh = await api().getDataset("d1");
    const next = createStore("w-new");
    next.attach(fresh);
    expect(await next.flush(["d1"])).toBe(true);
    expect(next.item("i1")?.text).toBe("NEWER SERVER");
    expect(next.itemDraft("i1")).toBeUndefined();
    const notice = next.notices().find((row) => row.notice.kind === "item-backup-kept")?.notice;
    expect(notice).toMatchObject({ datasetId: "d1", itemId: "i1", text: "LOCAL DRAFT" });
    // The newer server text was not overwritten and the unused backup entry stays.
    expect(transport["patchItem"]).toHaveBeenCalledTimes(1);
    expect(readDatasetBackups(localStorage, "d1").map((entry) => entry.writerId)).toEqual(["w-old"]);
  });

  it("[fix4-affix] replay over an affix the server moved past keeps the server value and shows the old one", async () => {
    const first = createStore("w-old");
    first.attach(view());
    first.changeAffix("d1", "prefix", "OLD-EDIT");
    first.backup(["d1"]);
    await api().patchDataset("d1", { prefix: "NEWER SERVER", baseUpdatedAt: NOW });
    const fresh = await api().getDataset("d1");
    const next = createStore("w-new");
    next.attach(fresh);
    expect(await next.flush(["d1"])).toBe(true);
    expect(next.view("d1")?.prefix).toBe("NEWER SERVER");
    expect(next.affixValue("d1", "prefix", next.view("d1")?.prefix ?? "")).toBe("NEWER SERVER");
    const notice = next.notices().find((row) => row.notice.kind === "affix-conflict")?.notice;
    expect(notice).toMatchObject({ datasetId: "d1", text: "OLD-EDIT" });
    expect(readDatasetBackups(localStorage, "d1").map((entry) => entry.writerId)).toEqual(["w-old"]);
  });

  it("[fix2] keeps a reverted item text while its save is in flight and stores the final text", async () => {
    store.attach(view());
    const original = transport["patchItem"].getMockImplementation()! as unknown as (
      id: string,
      body: never
    ) => Promise<ReturnType<typeof promptStudioItem>>;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    transport["patchItem"].mockImplementationOnce(async (id: string, body: never) => {
      await gate;
      return original(id, body);
    });
    store.changeItem("i1", "mistake");
    const saving = store.saveItem("i1");
    await vi.waitFor(() => expect(transport["patchItem"]).toHaveBeenCalledTimes(1));
    expect(store.itemDraft("i1")).toBe("mistake");
    // Typed back to the last confirmed text while "mistake" is still being sent: it stays dirty.
    store.changeItem("i1", "first");
    expect(store.itemDraft("i1")).toBe("first");
    release();
    expect(await saving).toBe(true);
    expect(store.item("i1")?.text).toBe("first");
    expect(store.itemDraft("i1")).toBeUndefined();
  });

  it("[fix2-affix] keeps a cleared prefix while its save is in flight and stores the final value", async () => {
    store.attach(view());
    const original = transport["patchDataset"].getMockImplementation()! as unknown as (
      id: string,
      body: never
    ) => Promise<ReturnType<typeof promptStudioDatasetView>>;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    transport["patchDataset"].mockImplementationOnce(async (id: string, body: never) => {
      await gate;
      return original(id, body);
    });
    store.changeAffix("d1", "prefix", "oops");
    const saving = store.saveAffix("d1", "prefix");
    await vi.waitFor(() => expect(transport["patchDataset"]).toHaveBeenCalledTimes(1));
    store.changeAffix("d1", "prefix", "");
    expect(store.affixValue("d1", "prefix", store.view("d1")?.prefix ?? "")).toBe("");
    release();
    expect(await saving).toBe(true);
    expect(store.view("d1")?.prefix).toBe("");
    expect(store.affixValue("d1", "prefix", store.view("d1")?.prefix ?? "")).toBe("");
  });

  it("[fix5] two tabs with an unsaved prefix keep both backups and name the discarded value", async () => {
    const first = createStore("w-a");
    first.attach(view());
    const second = createStore("w-b");
    second.attach(view());
    first.changeAffix("d1", "prefix", "AAA");
    first.backup(["d1"]);
    second.changeAffix("d1", "prefix", "BBB");
    second.backup(["d1"]);
    const next = createStore("w-new");
    next.attach(view());
    expect(await next.flush(["d1"])).toBe(true);
    await vi.waitFor(() =>
      expect(readDatasetBackups(localStorage, "d1").map((entry) => entry.writerId)).toEqual(["w-b"])
    );
    expect(next.view("d1")?.prefix).toBe("AAA");
    expect(next.affixValue("d1", "prefix", next.view("d1")?.prefix ?? "")).toBe("AAA");
    expect(transport["patchDataset"]).toHaveBeenCalledWith("d1", {
      prefix: "AAA",
      baseUpdatedAt: NOW,
    });
    const notice = next.notices().find((row) => row.notice.kind === "affix-conflict")?.notice;
    expect(notice).toMatchObject({ datasetId: "d1", text: "BBB" });
  });

  it("[fix5-fail] a failed replay save keeps every writer's backup", async () => {
    const first = createStore("w-a");
    first.attach(view());
    const second = createStore("w-b");
    second.attach(view());
    first.changeAffix("d1", "prefix", "AAA");
    first.backup(["d1"]);
    second.changeAffix("d1", "prefix", "BBB");
    second.backup(["d1"]);
    const patch = transport["patchDataset"].getMockImplementation()!;
    transport["patchDataset"].mockRejectedValue(new Error("Failed to fetch"));
    const next = createStore("w-new");
    next.attach(view());
    expect(await next.flush(["d1"])).toBe(false);
    expect(next.affixValue("d1", "prefix", next.view("d1")?.prefix ?? "")).toBe("AAA");
    const notice = next.notices().find((row) => row.notice.kind === "affix-conflict")?.notice;
    expect(notice).toMatchObject({ datasetId: "d1", text: "BBB" });
    expect(
      readDatasetBackups(localStorage, "d1")
        .map((entry) => entry.writerId)
        .sort()
    ).toEqual(["w-a", "w-b", "w-new"]);
    transport["patchDataset"].mockImplementation(patch as never);
  });

  it("[fix3] drops the draft of an item deleted elsewhere with a notice and does not block", async () => {
    store.attach(view());
    await api().deleteItem("i1");
    store.changeItem("i1", "typed before delete");
    expect(await store.flush(["d1"])).toBe(true);
    expect(store.itemDraft("i1")).toBeUndefined();
    expect(store.item("i1")).toBeUndefined();
    expect(store.hasDirty()).toBe(false);
    const notice = store.notices().find((row) => row.notice.kind === "item-deleted")?.notice;
    expect(notice).toMatchObject({ datasetId: "d1", itemId: "i1", text: "typed before delete" });
    expect(readDatasetBackups(localStorage, "d1")).toHaveLength(0);
  });

  it("[F6-keepalive] skips keepalive bodies over 64 KiB and sends small drafts", () => {
    const huge = "y".repeat(70_000);
    store.attach(
      view([
        promptStudioItem({ id: "i1", datasetId: "d1", order: 0, text: "small", version: 1, updatedAt: NOW }),
        promptStudioItem({ id: "i2", datasetId: "d1", order: 1, text: huge, version: 1, updatedAt: NOW }),
      ])
    );
    store.changeItem("i1", "edited small");
    store.changeItem("i2", `${huge}!`);
    store.sendKeepalive(["d1"]);
    expect(transport["patchItem"]).toHaveBeenCalledTimes(1);
    expect(transport["patchItem"]).toHaveBeenCalledWith(
      "i1",
      { text: "edited small", baseVersion: 1, baseUpdatedAt: NOW },
      { keepalive: true }
    );
  });
});
