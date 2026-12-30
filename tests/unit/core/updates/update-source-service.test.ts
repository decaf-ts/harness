/**
 * @module harness/tests/unit/core/updates/update-source-service.test
 * @summary Who follows what, when a source is opened and closed, and what is published.
 */
import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UpdateSourceService } from "../../../../src/backend/core/updates/UpdateSourceService";
import { updateTopic, type UpdateSource } from "../../../../src/shared/updates";
import { waitFor } from "../tools/support";

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("update source service", () => {
  let service: UpdateSourceService;
  let told: string[];
  let observer: { refresh: (...args: unknown[]) => Promise<void> };

  beforeEach(() => {
    service = new UpdateSourceService();
    told = [];
    observer = { refresh: async (name, event, id) => void told.push(`${name}.${event}.${id}`) };
    service.adapter().observe(observer);
  });

  // The service is one for the process, as every decaf service.
  const registered: Array<() => void> = [];
  const register = (source: UpdateSource): (() => void) => {
    const takeBack = service.register(source);
    registered.push(takeBack);
    return takeBack;
  };

  afterEach(() => {
    while (registered.length) registered.pop()!();
    service.adapter().unObserve(observer);
    service.stop();
  });

  /** A source whose opening is finished by the test. */
  function slowSource() {
    const state = { opened: 0, closed: 0, running: false, change: () => undefined as void, finish: () => undefined as void };
    const source: UpdateSource = {
      name: "Thing",
      check: async () => undefined,
      open: (_id, changed) =>
        new Promise((resolve) => {
          state.opened++;
          state.finish = () => {
            state.running = true;
            state.change = changed;
            resolve(() => state.closed++);
          };
        }),
    };
    return { state, source };
  }

  it("C08 a source that fails to open is logged and the other item of the page still arrives", async () => {
    const unhandled: unknown[] = [];
    const keep = (reason: unknown) => void unhandled.push(reason);
    process.on("unhandledRejection", keep);
    register({
      name: "Broken",
      check: async () => undefined,
      open: () => Promise.reject(new Error("no watch")),
    });
    register({ name: "Fine", check: async () => undefined, open: async () => () => undefined });
    service.follow("page", [updateTopic("Broken", "a"), updateTopic("Fine", "b")]);
    await waitFor(async () => told.length, (count) => count === 1, 2_000, 5);
    await wait(20);
    process.off("unhandledRejection", keep);
    expect(told).toEqual(["Fine.update.b"]);
    expect(unhandled).toEqual([]);
  });

  it("tries an item that failed to open again when the page sends it again", async () => {
    let asked = 0;
    register({
      name: "Flaky",
      check: async () => undefined,
      open: async () => {
        if (++asked === 1) throw new Error("no watch");
        return () => undefined;
      },
    });
    const topics = [updateTopic("Flaky", "a")];
    service.follow("page", topics);
    await wait(10);
    service.follow("page", topics);
    await waitFor(async () => told.length, (count) => count === 1, 2_000, 5);
    expect(asked).toBe(2);
  });

  it("C11 the first update of an item comes after its watch runs", async () => {
    const { state, source } = slowSource();
    register(source);
    service.follow("page", [updateTopic("Thing", "a")]);
    await wait(30);
    expect(told).toEqual([]);
    state.finish();
    await waitFor(async () => told.length, (count) => count === 1, 2_000, 5);
    expect(state.running).toBe(true);
    state.change();
    await waitFor(async () => told.length, (count) => count === 2, 2_000, 5);
  });

  it("C16 a source still opening when its last page leaves is closed as soon as it opens", async () => {
    const { state, source } = slowSource();
    register(source);
    service.follow("one", [updateTopic("Thing", "a")]);
    service.follow("two", [updateTopic("Thing", "a")]);
    await wait(5);
    service.leave("one");
    service.leave("two");
    expect(state.closed).toBe(0);
    state.finish();
    await wait(10);
    expect(state).toMatchObject({ opened: 1, closed: 1 });
    expect(told).toEqual([]);
  });

  it("ends the items of a source that is taken back, and opens them again later", async () => {
    const { state, source } = slowSource();
    const takeBack = register(source);
    const topic = updateTopic("Thing", "a");
    service.follow("page", [topic]);
    await wait(5);
    state.finish();
    await wait(5);
    takeBack();
    expect(state.closed).toBe(1);
    // A known source that is off keeps the asked topic, so its items open again when it returns.
    expect(await service.accept([topic])).toEqual([topic]);
    register(source);
    service.follow("page", [topic]);
    await wait(5);
    expect(state.opened).toBe(2);
  });

  it("tells the pages of a source that leaves, and opens their items again when it comes back", async () => {
    const first = slowSource();
    const takeBack = register(first.source);
    const topic = updateTopic("Thing", "a");
    service.follow("page", [topic]);
    await wait(5);
    first.state.finish();
    await waitFor(async () => told.length, (count) => count === 1, 2_000, 5);
    told.length = 0;
    takeBack();
    await waitFor(async () => told.length, (count) => count === 1, 2_000, 5);
    expect(told).toEqual(["Thing.update.a"]);
    expect(first.state.closed).toBe(1);

    // A page that sends its list again while the source is off still asks for the item.
    expect(await service.accept([topic])).toEqual([topic]);
    service.follow("page", [topic]);
    await wait(5);

    // The source that comes back opens the item the page still asks for, without a new follow.
    const second = slowSource();
    register(second.source);
    await wait(5);
    expect(second.state.opened).toBe(1);
    second.state.finish();
    await waitFor(async () => told.length, (count) => count === 2, 2_000, 5);
    told.length = 0;
    second.state.change("after");
    await waitFor(async () => told.length, (count) => count === 1, 2_000, 5);
    expect(told).toEqual(["Thing.update.a"]);
  });

  it("accepts only what has a source that takes the item", async () => {
    register({
      name: "Thing",
      check: async (id) => {
        if (id !== "a.b") throw new Error("refused");
      },
      open: async () => () => undefined,
    });
    const good = updateTopic("Thing", "a.b");
    expect(await service.accept([updateTopic("Other", "a.b"), good, updateTopic("Thing", "c"), "Thing.*", 3])).toEqual([good]);
  });
});
