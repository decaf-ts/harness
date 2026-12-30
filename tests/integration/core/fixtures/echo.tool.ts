import {
  Tool,
  type JsonSchema,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";

export class EchoTool extends Tool {
  readonly name = "echo";
  readonly description = "Echoes the supplied text back to the caller.";
  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["text"],
    properties: {
      text: { type: "string", description: "Text to echo" },
    },
  };

  readonly calls: Array<Record<string, any>> = [];

  async execute(args: Record<string, any>): Promise<ToolOutput> {
    this.calls.push({ ...args });
    return { content: `Echo(${String(args.text ?? "")})` };
  }
}
