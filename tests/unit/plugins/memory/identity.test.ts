import "reflect-metadata";
import * as backend from "../../../../plugins/memory/src/backend/index";
import * as root from "../../../../plugins/memory/src/index";
import * as shared from "../../../../plugins/memory/src/shared/index";
import { describe, it, expect } from "vitest";

const { digestJson, newMemoryId } = root;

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

  it("C4 exports both from the root and the backend, not from shared", () => {
    for (const name of ["digestJson", "newMemoryId"] as const) {
      expect(typeof root[name]).toBe("function");
      expect(backend[name]).toBe(root[name]);
      expect(Object.keys(shared)).not.toContain(name);
    }
  });
});
