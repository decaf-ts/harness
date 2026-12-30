import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { randomUUID } from "node:crypto";
import type { CliHostTool } from "../CliDriver";
import { claudeSdk } from "./control";

/** Name of the server of the tools of a team inside the program; the settings refuse it for a server of the person. */
export const TEAM_SERVER = "harness_team";

/**
 * @description The tool of the harness that a name of the program stands for, when this message offers it
 * @param {string} name - tool name the program asks for, as `mcp__harness_team__<tool>`.
 * @param {CliHostTool[] | undefined} tools - tools of the message being answered.
 * @return {CliHostTool | undefined} the tool, or `undefined` when the message does not offer it.
 * @function hostToolOf
 * @category Providers
 */
export function hostToolOf(
  name: string,
  tools: CliHostTool[] | undefined
): CliHostTool | undefined {
  return tools?.find((tool) => `mcp__${TEAM_SERVER}__${tool.name}` === name);
}

/**
 * @description The server that gives `tools` to the program
 * @summary Loads the Agent SDK and `zod` when it is called, so a computer without them goes on using
 * every other thing of the plugin. Each tool's handler looks up the tool in `present()`, not in
 * `tools`: a process serves many messages, and each message offers its own tools.
 * @param {CliHostTool[]} tools - the tools the server lists.
 * @param {function(): CliHostTool[] | undefined} present - answers the tools of the message being answered.
 * @param {AbortSignal} signal - aborts when the process ends.
 * @return {Promise<McpSdkServerConfigWithInstance>} the server, given to the program in the same process.
 * @function teamServer
 * @category Providers
 */
export async function teamServer(
  tools: CliHostTool[],
  present: () => CliHostTool[] | undefined,
  signal: AbortSignal
): Promise<McpSdkServerConfigWithInstance> {
  const [{ createSdkMcpServer, tool }, { fromJSONSchema }] = await Promise.all([
    claudeSdk(),
    import("zod"),
  ]);
  return createSdkMcpServer({
    name: TEAM_SERVER,
    version: "1.0.0",
    alwaysLoad: true,
    tools: tools.map((entry) => {
      const shape = (fromJSONSchema(entry.parameters) as { shape?: Record<string, unknown> })
        .shape ?? {};
      return tool(
        entry.name,
        entry.description,
        shape as Record<string, never>,
        async (args: Record<string, unknown>, extra: unknown) => {
          const offered = present()?.find((candidate) => candidate.name === entry.name);
          if (!offered) {
            return {
              content: [{ type: "text", text: "This tool is not offered now" }],
              isError: true,
            };
          }
          const callSignal = (extra as { signal?: AbortSignal } | undefined)?.signal;
          const answer = await offered.run(
            args ?? {},
            `task-tool-${randomUUID()}`,
            callSignal ? AbortSignal.any([signal, callSignal]) : signal
          );
          return {
            content: [{ type: "text", text: answer.content }],
            isError: answer.isError === true,
          };
        }
      );
    }),
  });
}
