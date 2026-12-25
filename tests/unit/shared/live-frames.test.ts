import { describe, expect, it } from "vitest";
import { parseLiveClientFrame } from "../../../src/shared/live";

describe("frames of the page", () => {
  it("reads the four kinds and nothing else of them", () => {
    const read = (frame: unknown) => parseLiveClientFrame(JSON.stringify(frame));
    expect(read({ t: "hello", v: 1, token: "x", more: 1 })).toEqual({ t: "hello", v: 1, token: "x" });
    expect(read({ t: "hello", v: 2, token: 5 })).toEqual({ t: "hello", v: 2 });
    expect(read({ t: "open", id: 0, name: "a", params: { b: 1 }, after: 12 })).toEqual({
      t: "open",
      id: 0,
      name: "a",
      params: { b: 1 },
      after: 12,
    });
    expect(read({ t: "cancel", id: 3 })).toEqual({ t: "cancel", id: 3 });
    expect(read({ t: "probe" })).toEqual({ t: "probe" });
  });

  it.each([
    "",
    "{",
    "null",
    "[]",
    '"open"',
    "7",
    '{"t":"item","id":1}',
    '{"t":"hello"}',
    '{"t":"hello","v":"1"}',
    '{"t":"open","name":"a"}',
    '{"t":"open","id":"1","name":"a"}',
    '{"t":"open","id":-1,"name":"a"}',
    '{"t":"open","id":1.5,"name":"a"}',
    '{"t":"open","id":1,"name":""}',
    '{"t":"open","id":1,"name":"a","after":"3"}',
    '{"t":"open","id":1,"name":"a","after":null}',
    '{"t":"cancel"}',
    '{"t":"__proto__"}',
  ])("refuses %s", (text) => {
    expect(parseLiveClientFrame(text)).toBeUndefined();
  });
});
