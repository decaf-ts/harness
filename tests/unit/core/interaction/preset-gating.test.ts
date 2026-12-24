import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PermissionPresetError } from "../../../../src/backend/core/interaction/errors";
import {
  PermissionPresetService,
  classifyTool,
} from "../../../../src/backend/core/interaction/PermissionPresetService";
import type { PresetDecision } from "../../../../src/backend/core/interaction/types";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const PRESETS = ["read-only", "workspace-write", "danger-full-access"] as const;

function expectKind(decision: PresetDecision, kind: string, preset: string) {
  expect(decision.preset).toBe(preset);
  expect(decision.kind).toBe(kind);
}

describe("PermissionPresetService gate (preset modes)", () => {
  let presets: PermissionPresetService;

  beforeAll(async () => {
    presets = new PermissionPresetService();
    await presets.initialize({
      adapter: "ram",
      alias: `harness-preset-gate-${randomUUID()}`,
    });
  });

  afterAll(async () => {
    await presets.dispose();
  });

  it("exposes the built-in presets", () => {
    const catalog = presets.catalog();
    expect(catalog.defaultPreset).toBe("workspace-write");
    expect(catalog.options.map((option) => option.value)).toEqual([
      "read-only",
      "ask",
      "workspace-write",
      "auto",
      "danger-full-access",
    ]);
  });

  it("classifies read and write tools", () => {
    expect(classifyTool({ name: "fs_read" })).toBe("read");
    expect(classifyTool({ name: "glob" })).toBe("read");
    expect(classifyTool({ name: "grep" })).toBe("read");
    expect(classifyTool({ name: "web_fetch" })).toBe("read");
    expect(classifyTool({ name: "fs_write" })).toBe("write");
    expect(classifyTool({ name: "shell" })).toBe("write");
    expect(classifyTool({ name: "patch" })).toBe("write");
  });

  it("allows read tools under every preset", () => {
    for (const preset of PRESETS) {
      const decision = presets.gate(preset, { name: "fs_read" });
      expectKind(decision, "allow", preset);
      expect(decision.access).toBe("read");
    }
  });

  it("denies write tools under read-only with PRESET_READ_ONLY", () => {
    const decision = presets.gate("read-only", { name: "fs_write" });
    expectKind(decision, "deny", "read-only");
    expect(decision.access).toBe("write");
    expect(decision.code).toBe("PRESET_READ_ONLY");
  });

  it("asks for write tools under workspace-write", () => {
    for (const name of ["fs_write", "shell", "patch"]) {
      const decision = presets.gate("workspace-write", { name });
      expectKind(decision, "ask", "workspace-write");
      expect(decision.access).toBe("write");
      expect(decision.code).toBe("PRESET_APPROVAL_REQUIRED");
    }
  });

  it("allows write tools under danger-full-access", () => {
    const decision = presets.gate("danger-full-access", { name: "shell" });
    expectKind(decision, "allow", "danger-full-access");
    expect(decision.access).toBe("write");
  });

  it("throws PermissionPresetError for an unknown preset", () => {
    expect(() =>
      presets.gate("not-a-preset", { name: "fs_read" })
    ).toThrow(PermissionPresetError);
  });

  it("throws PermissionPresetError for an empty tool name", () => {
    expect(() =>
      presets.gate("workspace-write", { name: "" })
    ).toThrow(PermissionPresetError);
  });
});
