import "reflect-metadata";
import { digestJson, newMemoryId } from "../../../../plugins/memory/src/index";

const DIGEST = "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("memory identity helpers", () => {
  it("C3 keeps the digest and the ids", () => {
    expect(digestJson({ a: 1 })).toBe(DIGEST);
    expect(digestJson({ a: 1, b: undefined })).toBe(DIGEST);
    const first = newMemoryId();
    const second = newMemoryId();
    expect(first).toMatch(UUID_V4);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });
});
