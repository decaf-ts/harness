import { describe, expect, it } from "vitest";
import { usageAddress } from "./address";

describe("usageAddress", () => {
  it("reads the view and the project", () => {
    expect(usageAddress("/usage?view=budgets&project=p%201")).toEqual({ view: "budgets", project: "p 1" });
    expect(usageAddress("http://h/usage?view=sessions")).toEqual({ view: "sessions", project: null });
  });

  it("turns an unknown view into overview and keeps no empty project", () => {
    expect(usageAddress("/usage?view=unknown&project=")).toEqual({ view: "overview", project: null });
    expect(usageAddress("/usage")).toEqual({ view: "overview", project: null });
    expect(usageAddress("")).toEqual({ view: "overview", project: null });
  });
});
