import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessToolsEnvironment, type ToolRegistry } from "../ToolRegistry.js";
import { FsReadTool, FsWriteTool } from "./fs.tool.js";
import { ShellTool } from "./shell.tool.js";
import { TodoReadTool, TodoStore, TodoWriteTool } from "./todo.tool.js";
import { WebFetchTool } from "./web-fetch.tool.js";
import { normalizeStringArray } from "../string-array.js";

export * from "./fs.tool.js";
export * from "./shell.tool.js";
export * from "./todo.tool.js";
export * from "./skill.tool.js";
export * from "./web-fetch.tool.js";

/**
 * @description Overrides for {@link registerBuiltinTools}
 * @summary Every field is optional; omitted values fall back to
 * `HarnessToolsEnvironment.harness.tools` and, for the workspace root, to the
 * registry's configured root. Timeouts are milliseconds and byte limits are
 * bytes.
 * @interface BuiltinToolsConfig
 * @category Tools
 */
export interface BuiltinToolsConfig {
  workspaceRoot?: string;
  allowedCommands?: string[];
  shellTimeoutMs?: number;
  shellMaxOutputBytes?: number;
  fsMaxReadBytes?: number;
  fsMaxWriteBytes?: number;
  webFetchAllowlist?: string[];
  webFetchTimeoutMs?: number;
  webFetchMaxBytes?: number;
}

/**
 * @description Register the non-skill built-in tools on a registry
 * @summary Installs `fs_read`, `fs_write`, `shell`, `todo_write`, `todo_read`,
 * and `web_fetch`, sharing one in-memory {@link TodoStore} between the todo
 * tools. The `skill` tool is registered separately through
 * {@link registerSkillTool} because it needs a skill registry. Defaults come
 * from the environment; the workspace root defaults to the registry setting.
 * @param {ToolRegistry} registry - the target registry.
 * @param {BuiltinToolsConfig} [config] - optional per-tool overrides.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @returns {function(): void} an idempotent disposer that unwinds every
 * registration in reverse order.
 * @throws {HarnessError} when a built-in name is already registered (propagated
 * from {@link ToolRegistry.register}).
 * @function registerBuiltinTools
 * @category Tools
 */
export function registerBuiltinTools(
  registry: ToolRegistry,
  config: BuiltinToolsConfig = {},
  ...args: MaybeContextualArg<any>
): () => void {
  const env = HarnessToolsEnvironment.harness.tools;
  const workspaceRoot =
    config.workspaceRoot ?? registry.settings().workspaceRoot;
  const todoStore = new TodoStore();
  const tools = [
    new FsReadTool({
      workspaceRoot,
      maxReadBytes: config.fsMaxReadBytes ?? env.fs.maxReadBytes,
      maxWriteBytes: config.fsMaxWriteBytes ?? env.fs.maxWriteBytes,
    }),
    new FsWriteTool({
      workspaceRoot,
      maxReadBytes: config.fsMaxReadBytes ?? env.fs.maxReadBytes,
      maxWriteBytes: config.fsMaxWriteBytes ?? env.fs.maxWriteBytes,
    }),
    new ShellTool({
      workspaceRoot,
      allowedCommands: normalizeStringArray(
        config.allowedCommands ?? env.shell.allowedCommands
      ),
      timeoutMs: config.shellTimeoutMs ?? env.shell.timeoutMs,
      maxOutputBytes:
        config.shellMaxOutputBytes ?? env.shell.maxOutputBytes,
    }),
    new TodoWriteTool(todoStore),
    new TodoReadTool(todoStore),
    new WebFetchTool({
      allowlist: normalizeStringArray(
        config.webFetchAllowlist ?? env.webFetch.allowlist
      ),
      timeoutMs: config.webFetchTimeoutMs ?? env.webFetch.timeoutMs,
      maxBytes: config.webFetchMaxBytes ?? env.webFetch.maxBytes,
    }),
  ];

  const disposers = tools.map((tool) => registry.register(tool, ...args));
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
