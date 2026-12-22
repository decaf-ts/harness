import "reflect-metadata";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/server/bootstrap";
import {
  bootHarness,
  postJson,
  putJson,
  request,
  serverUrl,
  sessionsApi,
  type SessionsApiLike,
} from "./server-support";
import { sleep, waitFor } from "../../unit/core/tools/support";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-skills-parity-home-"));
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-skills-parity-ws-")
);
const dataRoot = mkdtempSync(join(tmpdir(), "harness-skills-parity-data-"));

process.env.HOME = homeRoot;
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__CORS__ORIGINS;

jest.setTimeout(90000);

function writeSkill(
  root: string,
  name: string,
  frontmatter: string,
  body: string
): void {
  const directory = join(root, name);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "SKILL.md"),
    `---\nname: ${name}\n${frontmatter}---\n\n${body}\n`,
    "utf8"
  );
}




interface PublisherLike {
  digestFor(sessionId: string): string | undefined;
}

async function service<T>(key: string): Promise<T> {
  const { Service } = await import("@decaf-ts/core");
  return Service.get<T>(key);
}

describe("harness server integration: skills parity", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let api: SessionsApiLike;

  async function bootServer(): Promise<void> {
    server = await bootHarness({
      persistence: { adapter: "fs", root: dataRoot, alias: "skills-parity" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
      disabledPlugins: ["@decaf-ts/harness-genui"],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
  }

  async function restartServer(): Promise<void> {
    await server.close();
    await bootServer();
  }

  async function createSession(title: string): Promise<string> {
    const created = await postJson<Record<string, any>>(
      `${baseUrl}/sessions`,
      { title }
    );
    expect(created.status).toBe(201);
    return String(created.body.sessionId);
  }

  async function sendAndWait(sessionId: string, content: string): Promise<void> {
    const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
      content,
    });
    expect(sent.status).toBe(201);
    await api.whenIdle(sessionId);
    expect(api.failureOf(sessionId)).toBeUndefined();
  }

  async function eventsOf(sessionId: string): Promise<any[]> {
    const response = await request<any[]>(
      `${baseUrl}/sessions/${sessionId}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function catalogEvents(sessionId: string): Promise<any[]> {
    return (await eventsOf(sessionId)).filter(
      (event) => event.type === "skills/catalog-update"
    );
  }

  async function saveSkills(
    skills: Record<string, any>
  ): Promise<Record<string, any>> {
    const response = await putJson<Record<string, any>>(
      `${baseUrl}/settings`,
      { values: { skills } }
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function resetSkills(): Promise<void> {
    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: [],
      customRoots: [],
      watch: true,
    });
    await sleep(120);
  }

  beforeAll(async () => {
    writeSkill(
      join(workspaceRoot, ".harness", "skills"),
      "review",
      "description: Review staged changes carefully and report defects.\n",
      "REVIEW BODY"
    );
    writeSkill(
      join(workspaceRoot, ".harness", "skills"),
      "review-pr",
      "description: Review the pull request against every repository rule.\n",
      "Follow the PR review checklist."
    );
    writeSkill(
      join(workspaceRoot, ".agents", "skills"),
      "only-user",
      "description: Only the user may invoke this skill.\ndisable-model-invocation: true\n",
      "ONLY USER BODY"
    );
    writeSkill(
      join(workspaceRoot, ".harness", "skills"),
      "only-model",
      "description: Only the model may invoke this skill.\nuser-invocable: false\n",
      "ONLY MODEL BODY"
    );

    await bootServer();
  });

  afterAll(async () => {
    await server?.close();
  });

  it("[C21] invalid skills settings give 400 ValidationError and leave the stored document unchanged", async () => {
    await resetSkills();
    await saveSkills({
      catalogDescriptionMaxLength: 12,
      excludedSkills: ["review"],
      customRoots: ["/opt/skills"],
      watch: true,
    });
    const before = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(before.status).toBe(200);
    const storedBefore = before.body.values.skills;

    const invalidCases: Array<Record<string, any>> = [
      { catalogDescriptionMaxLength: 2 },
      { catalogDescriptionMaxLength: 2001 },
      { excludedSkills: ["Bad_Name"] },
      { customRoots: ["relative/dir"] },
      {
        excludedSkills: Array.from(
          { length: 201 },
          (_, index) => `skill-${index}`
        ),
      },
      {
        customRoots: Array.from(
          { length: 21 },
          (_, index) => `/tmp/skill-root-${index}`
        ),
      },
    ];
    for (const skills of invalidCases) {
      const rejected = await putJson<Record<string, any>>(
        `${baseUrl}/settings`,
        { values: { skills } }
      );
      expect(rejected.status).toBe(400);
      expect(JSON.stringify(rejected.body)).toMatch(/ValidationError|must|expected/i);
    }

    const after = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(after.body.values.skills).toEqual(storedBefore);
  });

  it("[C22] saving excludedSkills changes the next catalog without restart and survives a server restart", async () => {
    await resetSkills();
    const sessionId = await createSession("catalog settings");
    await sendAndWait(sessionId, "hello");
    const publisher = await service<PublisherLike>("harness-skill-catalog");
    await waitFor(
      () => Promise.resolve(publisher.digestFor(sessionId)),
      (digest) => typeof digest === "string" && digest.length === 64,
      8000,
      25
    );

    const saved = await saveSkills({
      catalogDescriptionMaxLength: 10,
      excludedSkills: ["review"],
      customRoots: [],
      watch: true,
    });
    expect(saved.values.skills).toEqual({
      catalogDescriptionMaxLength: 10,
      excludedSkills: ["review"],
      customRoots: [],
      watch: true,
    });

    const updated = await waitFor(
      () => catalogEvents(sessionId),
      (events) => events.length >= 1,
      8000,
      25
    );
    const latest = updated[updated.length - 1];
    expect(latest.payload.message.content).not.toContain("`review`");
    expect(latest.payload.message.content).toContain("`review-pr`");

    await restartServer();

    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.status).toBe(200);
    expect(read.body.values.skills).toEqual({
      catalogDescriptionMaxLength: 10,
      excludedSkills: ["review"],
      customRoots: [],
      watch: true,
    });
    await resetSkills();
  });

  it("[C30] saving over 256 KiB and saving to a read-only layer are rejected with 400 ValidationError and write nothing", async () => {
    await resetSkills();
    const bigContent = "a".repeat(300 * 1024);
    const tooBig = await postJson<Record<string, any>>(
      `${baseUrl}/skills/big-skill`,
      { content: bigContent, layer: "project" }
    );
    expect(tooBig.status).toBe(400);
    expect(JSON.stringify(tooBig.body)).toMatch(/exceeds|262144/i);
    expect(
      existsSync(
        join(workspaceRoot, ".harness", "skills", "big-skill", "SKILL.md")
      )
    ).toBe(false);

    const readOnly = await postJson<Record<string, any>>(
      `${baseUrl}/skills/write-target`,
      { content: "body", layer: "user-agents" }
    );
    expect(readOnly.status).toBe(400);
    expect(JSON.stringify(readOnly.body)).toMatch(/layer|user-agents|project/i);
    expect(
      existsSync(join(homeRoot, ".agents", "skills", "write-target", "SKILL.md"))
    ).toBe(false);
    expect(
      existsSync(
        join(homeRoot, ".decaf-harness", "skills", "write-target", "SKILL.md")
      )
    ).toBe(false);

    const catalog = await request<Array<Record<string, any>>>(
      `${baseUrl}/skills`
    );
    expect(catalog.status).toBe(200);
    expect(catalog.body.some((entry) => entry.name === "big-skill")).toBe(false);
    expect(catalog.body.some((entry) => entry.name === "write-target")).toBe(
      false
    );
  });

  it("[C32] customRoots lists and drops roots live and watch false stops change events", async () => {
    await resetSkills();
    const customA = join(workspaceRoot, "custom-a");
    const customB = join(workspaceRoot, "custom-b");
    writeSkill(customA, "custom-alpha", "description: Alpha custom skill.\n", "A");
    writeSkill(customB, "custom-beta", "description: Beta custom skill.\n", "B");

    const sessionId = await createSession("custom roots");
    await sendAndWait(sessionId, "hello");

    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: [],
      customRoots: [customA],
      watch: true,
    });
    const withA = await waitFor(
      () => request<Array<Record<string, any>>>(`${baseUrl}/skills`),
      (response) =>
        response.status === 200 &&
        response.body.some((entry) => entry.name === "custom-alpha"),
      8000,
      25
    );
    expect(withA.body.some((entry) => entry.name === "custom-alpha")).toBe(true);

    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: [],
      customRoots: [customB],
      watch: true,
    });
    const withB = await waitFor(
      () => request<Array<Record<string, any>>>(`${baseUrl}/skills`),
      (response) =>
        response.status === 200 &&
        response.body.some((entry) => entry.name === "custom-beta"),
      8000,
      25
    );
    expect(withB.body.some((entry) => entry.name === "custom-beta")).toBe(true);
    expect(withB.body.some((entry) => entry.name === "custom-alpha")).toBe(
      false
    );

    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: [],
      customRoots: [customA],
      watch: false,
    });
    let stableCount = -1;
    let stableSince = Date.now();
    const stableDeadline = Date.now() + 8000;
    for (;;) {
      const count = (await catalogEvents(sessionId)).length;
      if (count !== stableCount) {
        stableCount = count;
        stableSince = Date.now();
      } else if (Date.now() - stableSince >= 250) {
        break;
      }
      if (Date.now() > stableDeadline) {
        throw new Error("catalog events did not settle after saving settings");
      }
      await sleep(25);
    }
    const beforeCount = stableCount;
    const beforeEvents = await catalogEvents(sessionId);
    const beforeLast = beforeEvents[beforeEvents.length - 1];
    expect(beforeLast?.payload.message.content).toContain("custom-alpha");
    expect(beforeLast?.payload.message.content).not.toContain("custom-beta");
    writeSkill(
      join(workspaceRoot, ".harness", "skills"),
      "no-watch-skill",
      "description: Added while watching is off.\n",
      "NO WATCH"
    );
    await sleep(400);
    const afterCount = (await catalogEvents(sessionId)).length;
    expect(afterCount).toBe(beforeCount);
    const catalog = await request<Array<Record<string, any>>>(
      `${baseUrl}/skills`
    );
    expect(catalog.body.some((entry) => entry.name === "no-watch-skill")).toBe(
      false
    );

    rmSync(join(workspaceRoot, ".harness", "skills", "no-watch-skill"), {
      recursive: true,
      force: true,
    });
    rmSync(customA, { recursive: true, force: true });
    rmSync(customB, { recursive: true, force: true });
    await resetSkills();
  });

});
