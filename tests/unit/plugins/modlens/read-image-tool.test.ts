import type {
  ModlensAnalysis,
  ModlensAnalyzeRequest,
  ModlensToolExecutionContext,
} from "../../../../plugins/modlens/src/contracts";
import { ModlensProviderError } from "../../../../plugins/modlens/src/errors";
import { redactSecrets } from "../../../../plugins/modlens/src/redact";
import { ModlensVisionService } from "../../../../plugins/modlens/src/services/ModlensVisionService";
import { ReadImageTool } from "../../../../plugins/modlens/src/tools/read-image.tool";
import { describe, it, expect } from "vitest";

const context: ModlensToolExecutionContext = {
  sessionId: "session-1",
  workspaceRoot: process.cwd(),
  workingDirectory: process.cwd(),
};

function analysis(overrides: Partial<ModlensAnalysis> = {}): ModlensAnalysis {
  return {
    image: "/workspace/shot.png",
    provider: "gemini-api",
    result: {
      summary: "A dashboard with a revenue chart.",
      ocr: {
        full_text: "Revenue\nQ1 Q2",
        lines: [{ text: "Revenue", language: "en" }],
      },
      layout: {
        regions: [
          { type: "chart", reading_order: 2, text: "second-region revenue bars" },
          { type: "title", reading_order: 1, text: "first-region dashboard" },
          { type: "note", reading_order: 3, text: "   " },
        ],
      },
      semantics: {
        scene: "dashboard",
        entities: [{ name: "Revenue", type: "metric" }],
      },
      visual: { style: "flat" },
      uncertainty: ["the axis labels are blurry"],
    },
    meta: {
      generatedAt: new Date(0).toISOString(),
      model: "gemini-3.6-flash",
      conversationId: null,
      durationSeconds: 1.5,
      usage: null,
      attempts: [
        {
          provider: "gemini-api",
          ok: true,
          durationSeconds: 1.5,
        },
      ],
      warnings: ["one attempt needed a retry"],
    },
    ...overrides,
  };
}

interface FakeVision {
  calls: ModlensAnalyzeRequest[];
  analyze(
    request: ModlensAnalyzeRequest,
    ...args: any[]
  ): Promise<ModlensAnalysis>;
}

function fakeVision(
  body: (request: ModlensAnalyzeRequest) => Promise<ModlensAnalysis>
): FakeVision {
  const calls: ModlensAnalyzeRequest[] = [];
  return {
    calls,
    async analyze(request) {
      calls.push(request);
      return body(request);
    },
  };
}

function toolWith(vision: FakeVision, options?: Record<string, any>): ReadImageTool {
  return new ReadImageTool(
    vision as unknown as ModlensVisionService,
    options
  );
}

describe("modlens read-image tool", () => {
  it("exposes the named definition and approval default", () => {
    const tool = toolWith(fakeVision(async () => analysis()));

    expect(tool.name).toBe("modlens_read_image");
    expect(tool.requiresApproval).toBe(false);
    expect(tool.parameters.required).toEqual(["path"]);
    expect(tool.parameters.additionalProperties).toBe(false);
    expect(tool.parameters.properties.path.type).toBe("string");
    expect(tool.parameters.properties.prompt.type).toBe("string");
    expect(tool.definition()).toEqual({
      name: "modlens_read_image",
      description: tool.description,
      parameters: tool.parameters,
      requiresApproval: false,
    });

    const overridden = new ReadImageTool(
      fakeVision(async () => analysis()) as unknown as ModlensVisionService,
      { name: "custom_read_image", requiresApproval: true }
    );
    expect(overridden.name).toBe("custom_read_image");
    expect(overridden.requiresApproval).toBe(true);
    expect(overridden.definition().requiresApproval).toBe(true);
  });

  it("rejects a missing, blank or non-string path without calling the service", async () => {
    const vision = fakeVision(async () => analysis());
    const tool = toolWith(vision);

    for (const args of [{}, { path: "   " }, { path: 42 }, { path: null }]) {
      const result = await tool.execute(args as Record<string, any>, context);
      expect(result.isError).toBe(true);
      expect(result.error?.name).toBe("ModlensValidationError");
      expect(result.content).toContain('needs a non-empty string "path"');
    }

    expect(vision.calls).toHaveLength(0);
  });

  it("rejects sha256 attachment ids through the real service validation", async () => {
    const tool = new ReadImageTool(new ModlensVisionService());

    const result = await tool.execute({ path: "sha256:deadbeef" }, context);

    expect(result.isError).toBe(true);
    expect(result.error?.name).toBe("ModlensValidationError");
    expect(result.content).toContain("Attachment ids are not supported");
  });

  it("returns rendered evidence and the typed vision result on the happy path", async () => {
    const vision = fakeVision(async () => analysis());
    const tool = toolWith(vision);

    const result = await tool.execute(
      { path: "  /workspace/shot.png  ", prompt: " focus on the axis labels " },
      context
    );

    expect(result.isError).toBeUndefined();
    expect(result.content).toContain("MODLENS IMAGE EVIDENCE");
    expect(result.content).toContain("Provider: gemini-api");
    expect(result.content).toContain("A dashboard with a revenue chart.");
    expect(result.content).toContain("first-region dashboard");
    expect(result.content).toContain("second-region revenue bars");
    expect(result.content.indexOf("first-region dashboard")).toBeLessThan(
      result.content.indexOf("second-region revenue bars")
    );
    expect(result.content).toContain("Revenue\nQ1 Q2");
    expect(result.content).toContain("the axis labels are blurry");
    expect(result.content).toContain("one attempt needed a retry");
    expect(result.content).not.toContain("   ");

    expect(result.meta?.provider).toBe("gemini-api");
    expect(result.meta?.model).toBe("gemini-3.6-flash");
    expect(result.meta?.attempts).toHaveLength(1);
    expect(result.meta?.warnings).toEqual(["one attempt needed a retry"]);
    expect(result.meta?.vision).toEqual(analysis().result);

    expect(vision.calls).toHaveLength(1);
    expect(vision.calls[0].input).toBe("/workspace/shot.png");
    expect(vision.calls[0].prompt?.trim()).toBe("focus on the axis labels");
    expect(vision.calls[0].signal).toBeUndefined();
  });

  it("omits a blank prompt instead of forwarding whitespace", async () => {
    const vision = fakeVision(async () => analysis());
    const tool = toolWith(vision);

    await tool.execute({ path: "/workspace/shot.png", prompt: "   " }, context);

    expect(vision.calls[0].prompt).toBeUndefined();
  });

  it("turns a provider failure into an isError result with a redacted message", async () => {
    const secret = "AIzaSyabcdefghijklmnopqrstuv";
    const vision = fakeVision(async () => {
      throw new ModlensProviderError(
        redactSecrets(`Gemini API error 401 for key ${secret}`)
      );
    });
    const tool = toolWith(vision);

    const result = await tool.execute({ path: "/workspace/shot.png" }, context);

    expect(result.isError).toBe(true);
    expect(result.error?.name).toBe("ModlensProviderError");
    expect(result.content).toContain("Gemini API error 401");
    expect(result.content).toContain("[redacted]");
    expect(result.content).not.toContain(secret);
    expect(result.content).not.toContain("AIzaSy");
  });

  it("captures unexpected thrown values without escaping the tool boundary", async () => {
    const vision = fakeVision(async () => {
      throw new Error("unexpected parser crash");
    });
    const tool = toolWith(vision);

    const result = await tool.execute({ path: "/workspace/shot.png" }, context);

    expect(result.isError).toBe(true);
    expect(result.error?.name).toBe("Error");
    expect(result.content).toBe("unexpected parser crash");
  });
});
