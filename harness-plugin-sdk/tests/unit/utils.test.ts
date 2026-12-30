import { describe, expect } from "vitest";
import {
  failureReason,
  isPlainObject,
  oneOf,
  parseSelectOptions,
  providerModelOptions,
  valueOrDefault,
} from "../../src/shared/utils";

describe("parseSelectOptions", () => {
  it("labels plain values with a function, a key prefix or the value itself", () => {
    expect(parseSelectOptions(["a", 2])).toEqual([{ value: "a", text: "a" }, { value: 2, text: "2" }]);
    expect(parseSelectOptions(["a"], { label: "modes" })).toEqual([{ value: "a", text: "modes.a" }]);
    expect(parseSelectOptions(["a"], { label: (value) => `Mode ${value}` })).toEqual([{ value: "a", text: "Mode a" }]);
    expect(parseSelectOptions(["a"], { label: () => " " })).toEqual([{ value: "a", text: "a" }]);
  });

  it("gives the value as text to an option without one and keeps its other fields", () => {
    expect(parseSelectOptions([{ value: "a" }, { value: "b", text: " " }, { value: "c", text: "C" }])).toEqual([
      { value: "a", text: "a" },
      { value: "b", text: "b" },
      { value: "c", text: "C" },
    ]);
    const option = { value: "a", text: "A", disabled: true, icon: "x" };
    expect(parseSelectOptions([option])).toEqual([option]);
  });

  it("keeps the first of two equal values", () => {
    expect(parseSelectOptions([{ value: "a", text: "First" }, "a", { value: "a", text: "Last" }])).toEqual([
      { value: "a", text: "First" },
    ]);
  });

  it("turns a blank value into default only when it has a label", () => {
    expect(parseSelectOptions(["", "  ", null, undefined, { value: "" }, "a"])).toEqual([{ value: "a", text: "a" }]);
    expect(parseSelectOptions([{ value: "", text: "None" }])).toEqual([{ value: "default", text: "None" }]);
    expect(parseSelectOptions([""], { label: "modes" })).toEqual([{ value: "default", text: "modes.default" }]);
  });

  it("puts the default entry first, once", () => {
    expect(parseSelectOptions(["a", { value: "", text: "None" }], { defaultText: "Default" })).toEqual([
      { value: "default", text: "Default" },
      { value: "a", text: "a" },
    ]);
  });

  it("keeps a stored value that left the list, and adds none when it is listed or blank", () => {
    const texts = (stored: string) => parseSelectOptions(["a"], { label: "modes", stored }).map(({ text }) => text);
    expect(texts("gone")).toEqual(["modes.a", "gone"]);
    expect(texts("a")).toEqual(["modes.a"]);
    expect(texts("")).toEqual(["modes.a"]);
    expect(parseSelectOptions([], { stored: { value: "x", text: "X" } })).toEqual([{ value: "x", text: "X" }]);
    expect(parseSelectOptions([], { label: (value) => `Mode ${value}`, stored: "x" })).toEqual([
      { value: "x", text: "Mode x" },
    ]);
  });
});

describe("settings helpers", () => {
  it("isPlainObject takes only an object with fields", () => {
    expect(isPlainObject({})).toBe(true);
    for (const value of [null, undefined, [], "a", 1]) expect(isPlainObject(value)).toBe(false);
  });

  it("valueOrDefault keeps a value of the type of the default, false, zero and blank included", () => {
    expect(valueOrDefault(false, true)).toBe(false);
    expect(valueOrDefault(0, 5)).toBe(0);
    expect(valueOrDefault("", "a")).toBe("");
    expect(valueOrDefault("true", true)).toBe(true);
    expect(valueOrDefault(undefined, 5)).toBe(5);
    expect(valueOrDefault(null, "a")).toBe("a");
  });

  it("oneOf gives the value, the default for an empty one, or throws the error of the caller", () => {
    const refusal = (message: string) => new RangeError(message);
    expect(oneOf("b", ["a", "b"], "mode", "a", refusal)).toBe("b");
    for (const empty of [undefined, null, ""]) expect(oneOf(empty, ["a", "b"], "mode", "a", refusal)).toBe("a");
    for (const wrong of ["c", 1, ["a"]]) {
      expect(() => oneOf(wrong, ["", "a", "b"], "mode", "a", refusal)).toThrow(new RangeError("mode must be one of a, b"));
      expect(() => oneOf(wrong, ["a"], "mode", "a", refusal)).toThrow(RangeError);
    }
  });

  it("failureReason reads the message, then the error, and only a text", () => {
    expect(failureReason({ message: "m", error: "e" })).toBe("m");
    expect(failureReason({ error: "e" })).toBe("e");
    for (const body of [undefined, null, "text", {}, { message: "" }, { message: ["m"], error: "e" }]) {
      expect(failureReason(body)).toBeUndefined();
    }
  });

  it("providerModelOptions encodes each model and names its provider", () => {
    const providers = [{ id: "p", label: "P", models: ["m", "m"] }, { id: "q", models: ["n"] }, { id: "r" }];
    const encode = (provider: string, model: string) => `${provider}/${model}`;
    expect(providerModelOptions(providers, encode, { defaultText: "Default", stored: "gone/x" })).toEqual([
      { value: "default", text: "Default" },
      { value: "p/m", text: "P / m" },
      { value: "q/n", text: "q / n" },
      { value: "gone/x", text: "gone/x" },
    ]);
    expect(providerModelOptions({ error: "x" }, encode)).toEqual([]);
  });
});
