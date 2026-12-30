import "reflect-metadata";
import {
  GENUI_VALIDATE_TOOL_LEGACY_NAME,
  GENUI_VALIDATE_TOOL_NAME,
  RenderUiTool,
  ValidateGenuiTool,
} from "../../../../plugins/gen-ui/src/backend/tools/genui.tools";
import { describe, expect, it } from "vitest";

const VALID_SPEC = { items: [{ type: "text", content: "hello" }] };

describe("render_ui tool", () => {
  it("renders a valid spec and carries the repaired spec in presentationMeta", async () => {
    const tool = new RenderUiTool();
    const output = await tool.execute({ spec: VALID_SPEC });

    expect(output.content).toContain("[genui-render]");
    expect(output.content).toContain("status=rendered");
    expect(output.content).toContain("rendered=1");
    expect(output.content).toContain("action_feedback=[genui-action]");
    expect(output.content).not.toContain("native_fence_json");
    expect(output.isError).toBeUndefined();

    const meta = output.meta?.presentationMeta as { items: unknown[] };
    expect(meta.items).toEqual([{ type: "text", content: "hello" }]);
  });

  it("accepts a spec serialized as a JSON string", async () => {
    const tool = new RenderUiTool();
    const output = await tool.execute({ spec: JSON.stringify(VALID_SPEC) });
    expect(output.content).toContain("status=rendered");
    expect((output.meta?.presentationMeta as { items: unknown[] }).items).toHaveLength(1);
  });

  it("returns an invalid protocol rather than throwing for a missing spec", async () => {
    const tool = new RenderUiTool();
    const output = await tool.execute({ spec: {} });
    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("error=invalid_spec");
    expect(output.content).toContain("required=items");
    expect(output.content).toContain("next=fix_and_retry");
  });

  it("reports diagnostics for a spec the guard drops", async () => {
    const tool = new RenderUiTool();
    const output = await tool.execute({
      spec: { items: [{ type: "text" }, { type: "unknown-node" }] },
    });
    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("diagnostic=");
  });

  it("C18 RenderUiTool description names the decaf-ui fence", () => {
    const description = new RenderUiTool().description;
    expect(description).toContain("use a decaf-ui fence");
    expect(description).not.toContain("dsh-ui");
  });
});

describe("validate_decaf_ui tool", () => {
  it("C7 ValidateGenuiTool is named validate_decaf_ui and teaches decaf-ui", () => {
    const tool = new ValidateGenuiTool();
    expect(tool.name).toBe("validate_decaf_ui");
    expect(GENUI_VALIDATE_TOOL_NAME).toBe("validate_decaf_ui");
    expect(GENUI_VALIDATE_TOOL_LEGACY_NAME).toBe("validate_dsh_ui");
    expect(tool.description).toContain("decaf-ui");
    expect(tool.description).not.toContain("dsh-ui");
    expect(tool.description).not.toContain("validate_dsh_ui");
  });

  it("C8 the legacy validate_dsh_ui alias returns the canonical validation protocol", async () => {
    const canonical = await new ValidateGenuiTool().execute({
      spec: JSON.stringify(VALID_SPEC),
    });
    const legacy = await new ValidateGenuiTool(
      true,
      GENUI_VALIDATE_TOOL_LEGACY_NAME
    ).execute({ spec: JSON.stringify(VALID_SPEC) });

    expect(legacy.content).toContain("status=valid");
    expect(legacy.content).toContain("next=emit_fence");
    expect(legacy.content).toContain("validated_json:");
    const jsonOf = (content: string) =>
      content.slice(content.indexOf("validated_json:"));
    expect(jsonOf(legacy.content)).toBe(jsonOf(canonical.content));
  });

  it("C9 ValidateGenuiTool under both names reports unrepairable JSON with repair=failed", async () => {
    for (const name of [GENUI_VALIDATE_TOOL_NAME, GENUI_VALIDATE_TOOL_LEGACY_NAME]) {
      const output = await new ValidateGenuiTool(true, name).execute({
        spec: '{"items":[{"type":"text","content":}]}',
      });
      expect(output.content).toContain("status=invalid");
      expect(output.content).toContain("error=invalid_json");
      expect(output.content).toContain("repair=failed");
    }
  });

  it("accepts a valid fence body and echoes the validated JSON", async () => {
    const tool = new ValidateGenuiTool();
    const output = await tool.execute({ spec: JSON.stringify(VALID_SPEC) });

    expect(output.content).toContain("[genui-validation]");
    expect(output.content).toContain("status=valid");
    expect(output.content).toContain("rendered=1");
    expect(output.content).toContain("next=emit_fence");
    expect(output.content).toContain("validated_json:");
    expect(output.content).not.toContain("native_fence_json");
  });

  it("repairs invalid JSON and returns emit_repaired_fence", async () => {
    const tool = new ValidateGenuiTool();
    const output = await tool.execute({
      spec: '{"items":[{"type":"text","content":"hi"},]}',
    });

    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("error=invalid_json");
    expect(output.content).toContain("repair=applied");
    expect(output.content).toContain("next=emit_repaired_fence");
    expect(output.content).toContain("repaired_json:");
    expect(output.content).not.toContain("native_fence_json");
  });

  it("reports an unreparable JSON body without inventing a repair", async () => {
    const tool = new ValidateGenuiTool();
    const output = await tool.execute({
      spec: '{"items":[{"type":"text","content":}]}',
    });

    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("error=invalid_json");
    expect(output.content).toContain("repair=failed");
    expect(output.content).toContain("likely_causes=");
    expect(output.content).not.toContain("repaired_json:");
  });

  it("lists unescaped_backslash among the likely causes of a failed repair", async () => {
    const tool = new ValidateGenuiTool();
    const output = await tool.execute({
      spec: '{"items":[{"type":"text","content":}]}',
    });

    expect(output.content).toContain("repair=failed");
    expect(output.content).toContain("likely_causes=");
    expect(output.content).toContain("unescaped_backslash");
  });

  it("reports a missing body", async () => {
    const tool = new ValidateGenuiTool();
    const output = await tool.execute({ spec: "   " });
    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("error=missing_spec");
    expect(output.content).toContain("next=provide_spec");
  });

  it("does not echo validated_json when the fence channel is disabled", async () => {
    const tool = new ValidateGenuiTool(false);
    const output = await tool.execute({ spec: JSON.stringify(VALID_SPEC) });
    expect(output.content).toContain("status=valid");
    expect(output.content).toContain("next=emit_fence");
    expect(output.content).not.toContain("validated_json:");
  });
});
