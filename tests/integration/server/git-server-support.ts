import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";

export const GIT_PLUGIN = "@decaf-ts/harness-git";

export function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  return env;
}

export function gitCommand(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    env: cleanGitEnv(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export async function bootGitServer(
  alias: string,
  options: { host?: string; extraPlugins?: string[]; profile?: string } = {}
): Promise<{
  server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  baseUrl: string;
}> {
  const server = await bootHarnessFromLib({
    persistence: { adapter: "ram", alias },
    port: 0,
    host: options.host ?? "127.0.0.1",
    profile: options.profile ?? "base",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: [GIT_PLUGIN, ...(options.extraPlugins ?? [])],
  });
  return { server, baseUrl: serverUrl(server) };
}

export async function createWorkspace(
  baseUrl: string,
  path: string,
  token?: string,
  title = "Git test workspace"
): Promise<string> {
  const response = await request<Record<string, any>>(`${baseUrl}/workspaces`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ path, title }),
  });
  expect(response.status).toBe(201);
  return (
    response.body.workspace?.workspaceId ??
    response.body.workspaceId ??
    response.body.workspace?.id
  );
}

export function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}
