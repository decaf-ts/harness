import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libMockLlm,
  libService,
  WORKFLOW_PLUGIN,
  type LibToolRegistry,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-lineage-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-lineage-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__SANDBOX__MODE;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: every child session takes its parent's approval mode", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";
  let registry: LibToolRegistry;
  let sessions: any;
  let calls = 0;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "permission-lineage-http" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    base = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    sessions = await libService<any>("harness-sessions");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  const newSession = async (): Promise<string> =>
    String(
      (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId
    );
  const mode = async (id: string): Promise<string> =>
    (await request<Record<string, any>>(`${base}/sessions/${id}/permission`)).body
      .mode;
  /** Narrowing needs no token; the lineage is read on every call. */
  const narrow = async (id: string): Promise<void> => {
    await postJson(`${base}/sessions/${id}/permission`, { mode: "agent" });
  };
  const run = async (id: string, name: string, args: Record<string, unknown>) =>
    (await registry.execute(id, [{ id: `call-${++calls}`, name, args }]))[0];
  const childrenOf = async (parent: string): Promise<any[]> =>
    (await sessions.listSessions()).filter(
      (s: any) => s.parentSessionId === parent
    );

  it("of a workflow delegation", async () => {
    const parent = await newSession();
    (await libMockLlm()).enqueue({ text: "done", finishReason: "stop" });
    const workflow = await libService<any>("harness-workflow-subagents");
    await workflow.delegate(parent, { description: "child", prompt: "hi" });
    await narrow(parent);
    const [child] = await childrenOf(parent);
    expect(await mode(child.sessionId)).toBe("agent");
  });

  it("of a team run", async () => {
    const parent = await newSession();
    // Task ids are stored by the team service and have to be new in every run.
    const node = (name: string) => {
      const id = `${name}-${parent}`;
      return { id, subject: id, description: id };
    };
    const result = await run(parent, "team_run", {
      nodes: [node("one"), node("two")],
    });
    expect(result.error).toBeUndefined();
    await narrow(parent);
    const children = await childrenOf(parent);
    expect(children.length).toBeGreaterThan(0);
    for (const child of children) {
      expect(await mode(child.sessionId)).toBe("agent");
    }
  });

  it("of an agentic run", async () => {
    const profile = async (name: string, settings: Record<string, any> = {}) =>
      (
        await postJson<Record<string, any>>(`${base}/agents`, {
          name,
          persona: name,
          provider: "mock",
          model: "mock-model",
          tools: [],
          settings,
        })
      ).body;
    const worker = await profile("lineage worker");
    const root = await profile("lineage root", { delegates: [worker.id] });
    const llm = await libMockLlm();
    const bus = await libService<any>("harness-event-bus");
    let scripted = false;
    const dispose = bus.register("agent/request", "waterfall", (req: any) => {
      const tool = (req?.tools ?? []).find((t: any) =>
        String(t?.name).startsWith("agent_delegate_")
      );
      if (scripted || !tool) return undefined;
      scripted = true;
      llm.enqueue({
        toolCalls: [
          {
            id: "delegate",
            name: tool.name,
            arguments: JSON.stringify({ agent: worker.id, prompt: "work" }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({ text: "child", finishReason: "stop" });
      llm.enqueue({ text: "root", finishReason: "stop" });
      return undefined;
    });
    const view = (
      await postJson<Record<string, any>>(`${base}/agents/runs`, {
        rootAgentId: root.id,
        prompt: "delegate",
        wait: true,
      })
    ).body;
    dispose();
    await narrow(view.rootSessionId);
    const [child] = await childrenOf(view.rootSessionId);
    expect(await mode(child.sessionId)).toBe("agent");
  });

  it("of a schedule that opens a new conversation", async () => {
    const parent = await newSession();
    await narrow(parent);
    const created = await run(parent, "schedule_create", {
      title: "lineage schedule",
      prompt: "hi",
      timing: { kind: "at", at: Date.now() + 500 },
      target: { kind: "new" },
    });
    expect(created.isError).toBe(false);
    let child: any;
    for (let attempt = 0; attempt < 200 && !child; attempt += 1) {
      [child] = await childrenOf(parent);
      if (!child) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(await mode(child.sessionId)).toBe("agent");
  });

  it("never lets a schedule write into a wider conversation", async () => {
    const schedule = (from: string, to: string, at: number) =>
      run(from, "schedule_create", {
        title: "into another",
        prompt: "hi",
        timing: { kind: "at", at },
        target: { kind: "session", sessionId: to },
      });
    const delivered = async (id: string) =>
      (await sessions.history(id).catch(() => [])).some(
        (e: any) => e.type === "user/message"
      );
    const narrowed = await newSession();
    await narrow(narrowed);
    const wide = await newSession();
    expect((await schedule(narrowed, wide, Date.now() + 500)).isError).toBe(true);

    // Allowed at creation, refused at delivery: the creator narrowed meanwhile.
    const later = await newSession();
    const other = await newSession();
    const equal = await newSession();
    expect((await schedule(later, other, Date.now() + 700)).isError).toBe(false);
    expect((await schedule(equal, equal, Date.now() + 700)).isError).toBe(false);
    await narrow(later);
    for (let attempt = 0; attempt < 100 && !(await delivered(equal)); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await delivered(equal)).toBe(true);
    expect(await delivered(other)).toBe(false);
  });
});
