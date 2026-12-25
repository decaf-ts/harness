import "reflect-metadata";
import { beforeEach, describe, expect, it } from "vitest";
import { LiveService } from "../../../src/backend/core/live/LiveService";

class Clock {
  readonly name: string = "clock";
  params = () => undefined;
  connect = () => undefined;
}
class Other extends Clock {}

describe("registry of the live streams", () => {
  let live: LiveService;
  beforeEach(() => {
    live = new LiveService();
  });

  it("offers a stream until it is removed, and tells who listens", () => {
    const gone: unknown[] = [];
    const stop = live.onRemoved((stream) => gone.push(stream));
    const clock = new Clock();
    const dispose = live.register(clock);
    expect(live.find("clock")).toBe(clock);
    dispose();
    expect(live.find("clock")).toBeUndefined();
    expect(gone).toEqual([clock]);
    stop();
    live.register(clock)();
    expect(gone).toHaveLength(1);
  });

  it("refuses a name of another class, and a stream without a name", () => {
    live.register(new Clock());
    expect(() => live.register(new Other())).toThrow(/already exists/);
    expect(() => live.register({ ...new Other(), name: "" })).toThrow(/needs a name/);
  });

  it("a second server of the process takes the name, and the end of the first does not remove it", () => {
    const first = live.register(new Clock());
    const second = new Clock();
    live.register(second);
    first();
    expect(live.find("clock")).toBe(second);
  });
});
