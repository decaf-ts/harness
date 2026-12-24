import "reflect-metadata";
import {
  CORE_PRESETS,
  MINIMAL_PRESET_ID,
  PresetConflictError,
  PresetNoDefaultError,
  PresetNotFoundError,
  PresetRegistry,
  PresetValidationError,
  STANDARD_PRESET_ID,
  cloneComposition,
  entryListProblem,
  normalizePersona,
  normalizePresetId,
  renderPersona,
  validatePresetDefinition,
  type PresetDefinition,
} from "../../../../src/backend/core/preset";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function preset(
  id: string,
  overrides: Partial<PresetDefinition> = {}
): PresetDefinition {
  return { id, ...overrides };
}

describe("core preset registry", () => {
  let registry: PresetRegistry;

  const reset = (): void => {
    registry.dispose();
    for (const id of registry.ids()) registry.unregister(id);
    registry.setDefault(undefined);
    registry.setSelectedDefault(undefined);
  };

  beforeEach(() => {
    registry = new PresetRegistry();
    reset();
  });

  afterEach(() => {
    reset();
  });

  it("resolves the configured default when no id is requested", () => {
    registry.initialize({
      presets: [...CORE_PRESETS],
      default: STANDARD_PRESET_ID,
    });

    const resolved = registry.resolve();
    expect(resolved.id).toBe(STANDARD_PRESET_ID);
    expect(resolved.isDefault).toBe(true);
    expect(registry.defaultId).toBe(STANDARD_PRESET_ID);
    const roster = registry.roster();
    expect(roster.default).toBe(STANDARD_PRESET_ID);
    expect(roster.presets.map((row) => row.id)).toEqual([
      STANDARD_PRESET_ID,
      MINIMAL_PRESET_ID,
    ]);
  });

  it("resolves an explicit id and returns a detached composition copy", () => {
    registry.initialize({
      presets: [
        preset("custom", {
          plugins: [
            { name: "alpha" },
            { name: "group", group: true, config: [{ name: "nested" }] },
          ],
        }),
      ],
      default: "custom",
    });

    const first = registry.resolve("custom");
    expect(first.plugins.map((row) => row.name)).toEqual(["alpha", "group"]);
    (first.plugins[0] as { name: string }).name = "mutated";
    (
      (first.plugins[1] as { config: Array<{ name: string }> }).config[0] as {
        name: string;
      }
    ).name = "mutated";

    const second = registry.resolve("custom");
    expect(second.plugins[0].name).toBe("alpha");
    expect(
      (second.plugins[1].config as Array<{ name: string }>)[0].name
    ).toBe("nested");
  });

  it("throws PresetNotFoundError for an unknown id", () => {
    registry.initialize({
      presets: [...CORE_PRESETS],
      default: STANDARD_PRESET_ID,
    });

    expect(() => registry.resolve("missing")).toThrow(PresetNotFoundError);
    expect(() => registry.resolve("missing")).toThrow(/Unknown preset "missing"/);
  });

  it("throws PresetNoDefaultError when no id is requested and no default exists", () => {
    registry.initialize({ presets: [preset("plain")] });

    expect(() => registry.resolve()).toThrow(PresetNoDefaultError);
    expect(registry.defaultId).toBeUndefined();
  });

  it("rejects a duplicate preset id with PresetConflictError", () => {
    registry.register(preset("dup"));

    expect(() => registry.register(preset("dup"))).toThrow(PresetConflictError);
    expect(() => registry.register(preset("dup"))).toThrow(/Duplicate preset id/);
  });

  it("rejects a second default registration with PresetConflictError", () => {
    registry.initialize({
      presets: [preset("first", { default: true }), preset("second")],
    });

    expect(() => registry.register(preset("second-default", { default: true }))).toThrow(
      PresetConflictError
    );
  });

  it("validates malformed definitions before registering them", () => {
    const cases: Array<[string, PresetDefinition, RegExp]> = [
      ["empty id", preset("   "), /preset id must be a non-empty string/i],
      [
        "non-finite order",
        preset("order", { order: Number.POSITIVE_INFINITY }),
        /preset order must be a finite number/i,
      ],
      [
        "missing row name",
        preset("no-name", { plugins: [{ config: [] }] }),
        /names no plugin/i,
      ],
      [
        "group config is not a list",
        preset("bad-group", {
          plugins: [{ name: "group", group: true, config: { name: "x" } }],
        }),
        /row 1 must hold a list of plugin rows/i,
      ],
      [
        "bad persona",
        preset("bad-persona", {
          persona: { prefix: 5 } as unknown as PresetDefinition["persona"],
        }),
        /persona prefix must be a string/i,
      ],
    ];

    for (const [label, definition, pattern] of cases) {
      const problems = validatePresetDefinition(definition);
      expect({ label, problems: problems.length > 0 }).toEqual({
        label,
        problems: true,
      });
      expect(problems.join("; ")).toMatch(pattern);
      expect(() => registry.register(definition)).toThrow(PresetValidationError);
    }

    expect(registry.ids()).toEqual([]);
  });

  it("reports composition problems without registering a broken preset", () => {
    expect(entryListProblem({})).toBe(
      "the composition must be a top-level list of plugin rows"
    );
    expect(
      entryListProblem([{ name: "group", group: true, config: "no" }])
    ).toBe("group row 1 must hold a list of plugin rows");
    expect(entryListProblem([{ name: "ok" }])).toBeUndefined();
    expect(cloneComposition(undefined)).toEqual([]);
  });

  it("orders the roster by order then id and flags the default", () => {
    registry.initialize({
      presets: [
        preset("zeta", { order: 20 }),
        preset("omega"),
        preset("alpha", { order: 10, default: true }),
      ],
    });

    const rows = registry.list();
    expect(rows.map((row) => row.id)).toEqual(["alpha", "zeta", "omega"]);
    expect(rows.find((row) => row.id === "alpha")?.isDefault).toBe(true);
    expect(rows.find((row) => row.id === "zeta")?.isDefault).toBe(false);
  });

  it("lets a selected default override the configured default", () => {
    registry.initialize({
      presets: [...CORE_PRESETS],
      default: STANDARD_PRESET_ID,
      selectedDefault: MINIMAL_PRESET_ID,
    });

    expect(registry.defaultId).toBe(MINIMAL_PRESET_ID);
    expect(registry.resolve().id).toBe(MINIMAL_PRESET_ID);
    expect(
      registry.roster().presets.find((row) => row.id === MINIMAL_PRESET_ID)
        ?.isDefault
    ).toBe(true);

    registry.setSelectedDefault(undefined);
    expect(registry.defaultId).toBe(STANDARD_PRESET_ID);
    expect(registry.resolve().id).toBe(STANDARD_PRESET_ID);
  });

  it("rejects defaults that point at unknown presets", () => {
    registry.initialize({ presets: [...CORE_PRESETS] });

    expect(() => registry.setDefault("missing")).toThrow(PresetNotFoundError);
    expect(() => registry.setSelectedDefault("missing")).toThrow(
      PresetNotFoundError
    );
  });

  it("unregister removes the preset and clears a default bound to it", () => {
    registry.initialize({
      presets: [...CORE_PRESETS],
      default: STANDARD_PRESET_ID,
      selectedDefault: STANDARD_PRESET_ID,
    });

    expect(registry.unregister(STANDARD_PRESET_ID)).toBe(true);
    expect(registry.has(STANDARD_PRESET_ID)).toBe(false);
    expect(registry.unregister(STANDARD_PRESET_ID)).toBe(false);
    expect(registry.defaultId).toBeUndefined();
    expect(() => registry.resolve(STANDARD_PRESET_ID)).toThrow(
      PresetNotFoundError
    );
  });

  it("validates a registered preset and exposes a detached definition", () => {
    const dispose = registry.register(
      preset("valid", { plugins: [{ name: "alpha" }] })
    );
    expect(registry.validate("valid")).toBeUndefined();
    const definition = registry.definitionOf("valid");
    expect(definition?.plugins?.[0].name).toBe("alpha");
    (definition as PresetDefinition).plugins![0].name = "mutated";
    expect(registry.definitionOf("valid")?.plugins?.[0].name).toBe("alpha");
    dispose();
    expect(registry.definitionOf("valid")).toBeUndefined();
  });

  it("normalizes ids and personas", () => {
    expect(normalizePresetId("  standard  ")).toBe("standard");
    expect(() => normalizePresetId("")).toThrow(PresetValidationError);
    expect(() => normalizePresetId(42)).toThrow(PresetValidationError);

    expect(normalizePersona({ prefix: " before " })).toEqual({
      prefix: " before ",
    });
    expect(
      normalizePersona({ prefix: "before", suffix: "after", complete: true })
    ).toEqual({ prefix: "before", suffix: "after", complete: true });
    expect(renderPersona({ prefix: " before ", suffix: " after " })).toBe(
      "before\n\nafter"
    );
    expect(renderPersona({ prefix: "only" })).toBe("only");
  });

  it("ships the standard and minimal core presets", () => {
    expect(CORE_PRESETS.map((entry) => entry.id)).toEqual([
      STANDARD_PRESET_ID,
      MINIMAL_PRESET_ID,
    ]);
    expect(CORE_PRESETS[0].default).toBe(true);
    expect(validatePresetDefinition(CORE_PRESETS[0])).toEqual([]);
    expect(validatePresetDefinition(CORE_PRESETS[1])).toEqual([]);
  });
});
