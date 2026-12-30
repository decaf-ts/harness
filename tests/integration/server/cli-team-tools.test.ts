import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import {
  postJson,
  putJson,
  request,
  seedWorkspaceSkill,
} from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { installFakeClaude, type FakeClaude } from "./fixtures/fake-claude";
import { gitCommand } from "./git-server-support";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

describe("the tools of a team inside Claude Code, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife | undefined;
  let workspaceId: string;
  const config = process.env.CLAUDE_CONFIG_DIR;

  // The server must see no login of this computer, only the one of the fake.
  beforeAll(() => delete process.env.CLAUDE_CONFIG_DIR);
  afterAll(() => {
    if (config !== undefined) process.env.CLAUDE_CONFIG_DIR = config;
  });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-team-"));
    mkdirSync(join(root, "home"));
    mkdirSync(join(root, "project"));
    seedWorkspaceSkill(
      root,
      "team-skill",
      "# Team skill\nLoad me in the team."
    );
    fake = installFakeClaude(join(root, "bin"));
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    await removeDir(root);
  });

  const cli = (path = "") => `${server!.url}/cli/claude${path}`;
  const start = async (): Promise<void> => {
    server = await startServer(root, {
      PATH: fake.searchPath,
      HOME: join(root, "home"),
    });
    expect((await putJson(cli(), { on: true })).status).toBe(200);
    const made = await postJson<{ workspace: { workspaceId: string } }>(
      `${server.url}/workspaces`,
      {
        path: realpathSync(join(root, "project")),
      }
    );
    workspaceId = made.body.workspace.workspaceId;
  };
  const agent = async (name: string): Promise<string> => {
    const made = await postJson<{ id: string }>(`${server!.url}/agents`, {
      name,
      persona: `Works with the program as ${name}.`,
      provider: "claude-cli",
      model: "large",
    });
    expect(made.status, made.text).toBe(201);
    return made.body.id;
  };
  const team = async (
    name: string,
    rootAgentId: string,
    workerIds: string[],
    extra: Record<string, unknown> = {}
  ): Promise<string> => {
    const made = await postJson<{ id: string }>(`${server!.url}/hierarchies`, {
      name,
      rootAgentId,
      nodes: workerIds.map((agentProfileId) => ({
        agentProfileId,
        parentAgentProfileId: rootAgentId,
      })),
      ...extra,
    });
    expect(made.status, made.text).toBe(201);
    return made.body.id;
  };
  const openLead = async (
    teamId: string,
    more: Record<string, unknown> = {}
  ): Promise<string> => {
    const opened = await postJson<{ sessionId: string }>(
      `${server!.url}/orchestrations`,
      {
        workspaceId,
        teamId,
        title: "Lead chat",
        ...more,
      }
    );
    expect(opened.status, opened.text).toBe(201);
    return opened.body.sessionId;
  };
  const conversation = async (): Promise<string> => {
    const session = await postJson<{ sessionId: string }>(
      `${server!.url}/sessions`,
      { workspaceId }
    );
    expect(session.status, session.text).toBe(201);
    return session.body.sessionId;
  };
  const send = (
    sessionId: string,
    content: string,
    more: Record<string, unknown> = {}
  ) =>
    postJson(`${server!.url}/sessions/${sessionId}/messages`, {
      content,
      ...more,
    });
  const events = async (sessionId: string) =>
    (
      await request<Array<{ type: string; payload: any }>>(
        `${server!.url}/sessions/${sessionId}/events`
      )
    ).body;
  const ended = (sessionId: string, turns: number) =>
    waitFor(
      () => events(sessionId),
      (list) => list.filter(({ type }) => type === "turn/end").length === turns,
      60000
    );
  const approvals = async (sessionId: string) =>
    (await request<unknown[]>(`${server!.url}/sessions/${sessionId}/approvals`))
      .body;
  const processes = () =>
    fake
      .calls()
      .filter(({ args }) => args.includes("--include-partial-messages"));
  const tasks = async () =>
    (await request<Array<Record<string, any>>>(`${server!.url}/tasks`)).body;

  it("the program sees the task tools in both modes", async () => {
    await start();
    const lead = await agent("Lead One");
    const worker = await agent("Worker One");
    const teamId = await team("Tools Team", lead, [worker]);
    const sessionId = await openLead(teamId);
    let turns = 0;
    for (const isolated of [true, false]) {
      await putJson(cli(), { isolated });
      fake.set({
        turn: {
          session: `native-${isolated}`,
          text: "one",
          use: { name: "mcp__harness_team__task_list", input: {} },
        },
      });
      const before = fake.used().length;
      expect((await send(sessionId, "hello")).status).toBe(201);
      turns += 1;
      await ended(sessionId, turns);
      const used = fake.used()[before];
      expect(used.listed).toEqual(
        expect.arrayContaining([
          "mcp__harness_team__task_plan",
          "mcp__harness_team__task_list",
        ])
      );
      expect(used.decision).toBe("allow");
      expect(used.ran).toBe(true);
      expect(await approvals(sessionId)).toEqual([]);
    }
  });

  it("a call reaches the registry with the conversation of the task and its answer returns", async () => {
    await start();
    const lead = await agent("Lead One");
    const worker = await agent("Worker One");
    const teamId = await team("Plan Team", lead, [worker]);
    const sessionId = await openLead(teamId);
    fake.set({
      turn: {
        session: "native-plan",
        text: "Started.",
        use: {
          name: "mcp__harness_team__task_plan",
          input: {
            main: { title: "Ship it", description: "Ship the feature" },
            tasks: [
              {
                key: "a",
                title: "Task A",
                description: "Do A",
                agent: "worker-one",
              },
            ],
          },
        },
      },
    });
    expect((await send(sessionId, "Ship the feature")).status).toBe(201);
    await ended(sessionId, 1);
    const listed = await waitFor(
      () => tasks(),
      (list) => list.some((task) => task.title === "Task A"),
      30000
    );
    const main = listed.find((task) => task.title === "Ship it")!;
    const child = listed.find((task) => task.title === "Task A")!;
    expect(main.sessionId).toBe(sessionId);
    expect(child.parentId).toBe(main.id);
    expect(child.requesterSessionId).toBe(sessionId);
    const used = fake.used()[0];
    expect(used.ran).toBe(true);
    const text = String(used.result?.content?.[0]?.text ?? "");
    expect(text).toContain(main.id);
    expect(text).toContain(child.id);
  });

  it("an ordinary conversation has none", async () => {
    await start();
    const sessionId = await conversation();
    fake.set({
      turn: {
        session: "native-plain",
        text: "one",
        use: { name: "Read", input: {} },
      },
    });
    expect(
      (
        await send(sessionId, "hello", {
          provider: "claude-cli",
          model: "large",
        })
      ).status
    ).toBe(201);
    await ended(sessionId, 1);
    expect(fake.used()[0].listed).toEqual([]);
  });

  it("the tools of the present turn hold in a kept process", async () => {
    await start();
    const lead = await agent("Lead One");
    const worker = await agent("Worker One");
    const teamId = await team("Keep Team", lead, [worker]);
    const sessionId = await openLead(teamId);
    fake.set({
      turn: {
        session: "native-keep",
        text: "one",
        use: { name: "mcp__harness_team__task_list", input: {} },
      },
    });
    expect((await send(sessionId, "one")).status).toBe(201);
    await ended(sessionId, 1);
    expect((await send(sessionId, "two")).status).toBe(201);
    await ended(sessionId, 2);
    expect(processes()).toHaveLength(1);
    const second = await agent("Worker Two");
    const added = await postJson(`${server!.url}/hierarchies/${teamId}/nodes`, {
      agentProfileId: second,
      parentAgentProfileId: lead,
    });
    expect(added.status, added.text).toBe(201);
    fake.set({
      turn: {
        session: "native-keep-2",
        text: "Started.",
        use: {
          name: "mcp__harness_team__task_plan",
          input: {
            main: { title: "After add", description: "D" },
            tasks: [
              {
                key: "a",
                title: "Task B",
                description: "Do B",
                agent: "worker-two",
              },
            ],
          },
        },
      },
    });
    expect((await send(sessionId, "three")).status).toBe(201);
    await ended(sessionId, 3);
    expect(processes()).toHaveLength(2);
    const used = fake.used().at(-1)!;
    expect(used.ran).toBe(true);
    expect(used.result?.isError).not.toBe(true);
    const listed = await waitFor(
      () => tasks(),
      (list) => list.some((task) => task.title === "Task B"),
      30000
    );
    expect(
      listed.find((task) => task.title === "Task B")?.requesterSessionId
    ).toBe(sessionId);
  });

  it("the skills of a phase reach the program", async () => {
    await start();
    const lead = await agent("Skilled Lead");
    const worker = await agent("Worker One");
    const teamId = await team("Skill Team", lead, [worker], {
      phases: { plan: { skills: ["team-skill"] } },
    });
    const sessionId = await openLead(teamId);
    fake.set({
      turn: {
        session: "native-skill",
        text: "one",
        use: {
          name: "mcp__harness_team__skill",
          input: { name: "team-skill" },
        },
      },
    });
    expect((await send(sessionId, "hello")).status).toBe(201);
    await ended(sessionId, 1);
    const used = fake.used()[0];
    expect(used.listed).toContain("mcp__harness_team__skill");
    expect(used.decision).toBe("allow");
    expect(used.ran).toBe(true);
    expect(JSON.stringify(used.result)).toContain("Load me in the team.");

    // No phase names a skill: the tool is not offered.
    const plainTeam = await team("Plain Team", lead, [worker]);
    const plain = await openLead(plainTeam);
    fake.forget();
    fake.set({
      turn: {
        session: "native-no-skill",
        text: "one",
        use: { name: "mcp__harness_team__task_list", input: {} },
      },
    });
    expect((await send(plain, "hello")).status).toBe(201);
    await ended(plain, 1);
    expect(fake.used()[0].listed).not.toContain("mcp__harness_team__skill");

    // An ordinary conversation has none either.
    const ordinary = await conversation();
    fake.forget();
    fake.set({
      turn: {
        session: "native-ordinary",
        text: "one",
        use: { name: "Read", input: {} },
      },
    });
    expect(
      (
        await send(ordinary, "hello", {
          provider: "claude-cli",
          model: "large",
        })
      ).status
    ).toBe(201);
    await ended(ordinary, 1);
    expect(fake.used()[0].listed).toEqual([]);
  });

  it("the program asks another agent", async () => {
    await start();
    for (const isolated of [true, false]) {
      await putJson(cli(), { isolated });
      const suffix = String(isolated);
      const asker = await agent(`Ask Asker ${suffix}`);
      const target = await agent(`Ask Target ${suffix}`);
      const targetCall = `ask-target-${suffix}`;
      const opened = await postJson<{ sessionId: string }>(
        `${server!.url}/agent-conversations`,
        { agentId: asker, workspaceId }
      );
      expect(opened.status, opened.text).toBe(201);
      const sessionId = opened.body.sessionId;
      fake.forget();
      fake.set({
        turn: {
          session: `native-talk-${suffix}`,
          text: "Asked.",
          use: {
            name: "mcp__harness_team__task_talk",
            input: {
              agent: targetCall,
              message: "What do you know?",
            },
          },
        },
      });
      const beforeTurns = (
        await events(sessionId)
      ).filter(({ type }) => type === "turn/end").length;
      expect(
        (
          await send(sessionId, `@agent:${targetCall} please ask it`)
        ).status
      ).toBe(201);
      await waitFor(
        () => events(sessionId),
        (list) =>
          list.filter(({ type }) => type === "turn/end").length >
          beforeTurns,
        60000
      );
      const used = await waitFor(
        () => fake.used(),
        (list) => list.some((entry) => entry.name === "mcp__harness_team__task_talk"),
        60000
      );
      const asked = used.find(
        (entry) => entry.name === "mcp__harness_team__task_talk"
      )!;
      expect(asked.listed).toContain("mcp__harness_team__task_talk");
      expect(asked.decision).toBe("allow");
      expect(asked.ran).toBe(true);
      expect(asked.answer).toBeUndefined();
      expect(asked.result?.isError).not.toBe(true);
      const answer = String(asked.result?.content?.[0]?.text ?? "");
      expect(answer).toContain(targetCall);
      expect(await approvals(sessionId)).toEqual([]);
      // The next wake turn must not ask the same request again in a loop.
      const paused = await postJson(`${server!.url}/agents/${target}/pause`, {
        reason: "asked",
      });
      expect(paused.status, paused.text).toBe(201);
      let previous = -1;
      await waitFor(
        async () => {
          const count = (
            await events(sessionId)
          ).filter(({ type }) => type === "turn/end").length;
          const stable = count === previous;
          previous = count;
          return stable;
        },
        (stable) => stable,
        60000,
        400
      );
    }
  });

  it("a reviewer on this provider changes no file", async () => {
    await start();
    const repo = join(root, "repo");
    mkdirSync(repo);
    writeFileSync(join(repo, "README.md"), "hello\n", "utf8");
    gitCommand(repo, "init", "-q", "-b", "main");
    gitCommand(repo, "config", "user.name", "Test User");
    gitCommand(repo, "config", "user.email", "test@example.com");
    gitCommand(repo, "add", ".");
    gitCommand(repo, "commit", "-q", "-m", "initial");
    const made = await postJson<{ workspace: { workspaceId: string } }>(
      `${server!.url}/workspaces`,
      {
        path: realpathSync(repo),
      }
    );
    expect(made.status, made.text).toBe(201);
    const repoId = made.body.workspace.workspaceId;
    const lead = await agent("Lead One");
    const worker = await agent("Worker One");
    const reviewer = await agent("Reviewer One");
    const middle = await agent("Middle One");
    const created = await postJson<{ id: string }>(
      `${server!.url}/hierarchies`,
      {
        name: "Review Team",
        rootAgentId: lead,
        reviewerAgentId: reviewer,
        nodes: [
          { agentProfileId: worker, parentAgentProfileId: lead },
          { agentProfileId: middle, parentAgentProfileId: worker },
        ],
      }
    );
    expect(created.status, created.text).toBe(201);
    const teamId = created.body.id;
    await putJson(cli(), { way: "turn" });
    const leadSession = await openLead(teamId, {
      workspaceId: repoId,
      worktrees: false,
    });
    fake.set({
      turn: {
        session: "native-code",
        text: "Started.\nSTATUS: DONE",
        use: {
          name: "mcp__harness_team__task_plan",
          input: {
            main: { title: "Review main", description: "Do the work" },
            tasks: [
              {
                key: "a",
                title: "Code task",
                description: "Change something",
                agent: "worker-one",
                kind: "code",
              },
            ],
          },
        },
      },
    });
    expect((await send(leadSession, "Do the work")).status).toBe(201);
    const blocked = await waitFor(
      () => tasks(),
      (list) =>
        list.some(
          (task) => task.title === "Code task" && task.status === "blocked"
        ),
      90000
    );
    const task = blocked.find((entry) => entry.title === "Code task")!;
    expect(task.worktree?.baseCommit).toBeTruthy();
    for (const status of ["in_progress", "in_review"]) {
      const moved = await request(`${server!.url}/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      expect(moved.status, moved.text).toBe(200);
      if (status === "in_progress") {
        writeFileSync(join(repo, "change.txt"), "CHANGED\n", "utf8");
      }
    }
    const files = readdirSync(repo, { recursive: true })
      .map(String)
      .filter((name) => !name.split("/").includes(".git"))
      .sort();
    const content = Object.fromEntries(
      files.map((name) => [name, readFileSync(join(repo, name), "utf8")])
    );
    fake.forget();
    fake.set({
      turn: {
        session: "native-review-1",
        text: "Looks good.\nVERDICT: APPROVE",
        use: {
          name: "Write",
          input: { file_path: join(repo, "new.txt"), content: "no" },
        },
      },
    });
    const review = await postJson<Record<string, any>>(
      `${server!.url}/tasks/${task.id}/review`,
      {}
    );
    expect(review.status, review.text).toBe(201);
    const reviewId = String(review.body.holder ?? "");
    expect(reviewId).toBeTruthy();
    await waitFor(
      () => fake.used(),
      (list) => list.length >= 1,
      60000
    );
    expect(fake.used()[0]).toMatchObject({ decision: "deny", ran: false });
    await waitFor(
      async () =>
        (await events(reviewId)).filter(({ type }) => type === "turn/end")
          .length,
      (count) => count >= 1,
      60000
    );

    fake.forget();
    fake.set({
      turn: {
        session: "native-review-2",
        text: "VERDICT: APPROVE",
        use: { name: "Bash", input: { command: "touch x" } },
      },
    });
    expect((await send(reviewId, "check one")).status).toBe(201);
    await waitFor(
      () => fake.used(),
      (list) => list.length >= 1,
      60000
    );
    expect(fake.used()[0]).toMatchObject({ decision: "deny", ran: false });
    await waitFor(
      async () =>
        (await events(reviewId)).filter(({ type }) => type === "turn/end")
          .length,
      (count) => count >= 2,
      60000
    );

    fake.forget();
    fake.set({
      turn: {
        session: "native-review-3",
        text: "VERDICT: APPROVE",
        use: { name: "Bash", input: { command: "git diff HEAD" } },
      },
    });
    expect((await send(reviewId, "check two")).status).toBe(201);
    await waitFor(
      () => fake.used(),
      (list) => list.length >= 1,
      60000
    );
    expect(fake.used()[0]).toMatchObject({ ran: true });
    expect(await approvals(reviewId)).toEqual([]);
    expect(existsSync(join(repo, "x"))).toBe(false);
    const after = readdirSync(repo, { recursive: true })
      .map(String)
      .filter((name) => !name.split("/").includes(".git"))
      .sort();
    expect(after).toEqual(files);
    for (const [name, text] of Object.entries(content)) {
      expect(readFileSync(join(repo, name), "utf8")).toBe(text);
    }
  });
});
