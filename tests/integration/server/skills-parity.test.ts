import "reflect-metadata";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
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
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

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

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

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





interface SkillsServiceLike {
  snapshot(...args: any[]): Promise<{
    skills: Array<{ name: string; source: string; path?: string }>;
    complete: boolean;
  }>;
  catalog(...args: any[]): Promise<
    Array<{ name: string; source: string; path?: string }>
  >;
  registerProvider(provider: any): () => void;
}

interface PublisherLike {
  digestFor(sessionId: string): string | undefined;
  refreshAll(): Promise<void>;
}

async function service<T>(key: string): Promise<T> {
  const { Service } = await import("@decaf-ts/core");
  return Service.get<T>(key);
}

interface CapturedRequest {
  messages?: Array<{ role?: string; content?: unknown }>;
}

interface EventBusLike {
  register: (
    event: string,
    mode: string,
    handler: (payload: any) => any
  ) => () => void;
}

describe("harness server integration: skills parity", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let api: SessionsApiLike;
  let captured: CapturedRequest[] = [];
  let disposeObserver: (() => void) | undefined;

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
    const bus = await service<EventBusLike>("harness-event-bus");
    disposeObserver = bus.register("agent/request", "serial", (payload) => {
      captured.push(JSON.parse(JSON.stringify(payload)));
      return payload;
    });
  });

  afterAll(async () => {
    disposeObserver?.();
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

  it("[C22] saving excludedSkills and a description cap changes the next catalog without restart and survives a server restart", async () => {
    await resetSkills();
    const sessionId = await createSession("catalog settings");
    await sendAndWait(sessionId, "hello");
    const catalogs = await catalogEvents(sessionId);
    expect(catalogs).toHaveLength(1);
    expect(catalogs[0].payload.initial).toBe(true);
    expect(catalogs[0].payload.complete).toBe(true);
    expect(catalogs[0].payload.message.content).toContain("`review`");
    expect(catalogs[0].payload.message.content).toContain("`review-pr`");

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
      (events) => events.length >= 2,
      8000,
      25
    );
    const latest = updated[updated.length - 1];
    expect(latest.payload.initial).toBe(false);
    expect(latest.payload.complete).toBe(true);
    expect(latest.payload.message.content).not.toContain("`review`");
    expect(latest.payload.message.content).toContain(
      "- `review-pr`: Review th…"
    );
    expect(
      latest.payload.catalog.find((entry: any) => entry.name === "review-pr")
        ?.description
    ).toBe("Review th…");

    await restartServer();

    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.status).toBe(200);
    expect(read.body.values.skills).toEqual({
      catalogDescriptionMaxLength: 10,
      excludedSkills: ["review"],
      customRoots: [],
      watch: true,
    });
    const freshSession = await createSession("catalog after restart");
    await sendAndWait(freshSession, "hello");
    const freshCatalogs = await catalogEvents(freshSession);
    expect(freshCatalogs).toHaveLength(1);
    expect(freshCatalogs[0].payload.initial).toBe(true);
    expect(freshCatalogs[0].payload.message.content).not.toContain("`review`");
    expect(freshCatalogs[0].payload.message.content).toContain(
      "- `review-pr`: Review th…"
    );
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


  it("[C24] GET /skills/:name/source returns raw text and cuts a provider-listed 300 KiB file to 256 KiB of valid UTF-8", async () => {
    await resetSkills();
    const source = await request<Record<string, any>>(
      `${baseUrl}/skills/review-pr/source`
    );
    expect(source.status).toBe(200);
    expect(source.body.name).toBe("review-pr");
    expect(source.body.truncated).toBe(false);
    expect(source.body.content).toContain("---");
    expect(source.body.content).toContain("name: review-pr");
    expect(source.body.content).toContain("Follow the PR review checklist.");

    const providerDir = join(dataRoot, "provider-big-skill");
    mkdirSync(providerDir, { recursive: true });
    const bigPath = join(providerDir, "SKILL.md");
    const body = "a" + "é".repeat(200 * 1024);
    writeFileSync(bigPath, body, "utf8");
    const skills = await service<SkillsServiceLike>("harness-skills");
    const dispose = skills.registerProvider({
      name: "unbounded-test-provider",
      discover: async () => ({
        skills: [
          {
            name: "provider-big",
            description: "Listed without a size limit",
            source: "custom",
            path: bigPath,
            rank: 1,
          },
        ],
        complete: true,
      }),
      load: async (name: string) =>
        name === "provider-big"
          ? {
              name,
              description: "Listed without a size limit",
              source: "custom",
              path: bigPath,
              content: body,
              invocation: { modelInvocable: true, userInvocable: true },
            }
          : undefined,
    });
    try {
      const cut = await request<Record<string, any>>(
        `${baseUrl}/skills/provider-big/source`
      );
      expect(cut.status).toBe(200);
      expect(cut.body.truncated).toBe(true);
      expect(cut.body.path).toBe(bigPath);
      expect(Buffer.byteLength(cut.body.content, "utf8")).toBeLessThanOrEqual(
        256 * 1024
      );
      expect(cut.body.content).not.toContain("\uFFFD");
      expect(cut.body.content.endsWith("é")).toBe(true);
    } finally {
      dispose();
    }
  });

  it("[C24b] serves source and saves through a symlinked custom root and still refuses an escaping entry", async () => {
    await resetSkills();
    const realCustom = join(dataRoot, "real-symlink-custom");
    const linkedCustom = join(dataRoot, "linked-custom");
    const outside = join(dataRoot, "outside-symlink");
    mkdirSync(realCustom, { recursive: true });
    mkdirSync(outside, { recursive: true });
    writeSkill(
      realCustom,
      "linked-custom",
      "description: Linked custom skill.\n",
      "LINKED BODY"
    );
    writeSkill(
      outside,
      "escape-linked",
      "description: Escape linked.\n",
      "ESCAPE BODY"
    );
    symlinkSync(join(outside, "escape-linked"), join(realCustom, "escape-linked"));
    symlinkSync(realCustom, linkedCustom, "dir");
    try {
      await saveSkills({
        catalogDescriptionMaxLength: 500,
        excludedSkills: [],
        customRoots: [linkedCustom],
        watch: true,
      });
      const catalog = await waitFor(
        () => request<Array<Record<string, any>>>(`${baseUrl}/skills`),
        (response) =>
          response.status === 200 &&
          response.body.some((entry) => entry.name === "linked-custom"),
        8000,
        25
      );
      expect(
        catalog.body.some((entry) => entry.name === "escape-linked")
      ).toBe(false);

      const source = await request<Record<string, any>>(
        `${baseUrl}/skills/linked-custom/source`
      );
      expect(source.status).toBe(200);
      expect(source.body.path).toBe(
        join(linkedCustom, "linked-custom", "SKILL.md")
      );
      expect(source.body.content).toContain("LINKED BODY");

      const saved = await postJson<Record<string, any>>(
        `${baseUrl}/skills/saved-through-link`,
        { content: "Saved through symlink.", layer: "custom" }
      );
      expect(saved.status).toBe(201);
      expect(
        existsSync(join(realCustom, "saved-through-link", "SKILL.md"))
      ).toBe(true);
      const savedSource = await request<Record<string, any>>(
        `${baseUrl}/skills/saved-through-link/source`
      );
      expect(savedSource.status).toBe(200);
      expect(savedSource.body.content).toBe("Saved through symlink.");
    } finally {
      rmSync(linkedCustom, { recursive: true, force: true });
      rmSync(realCustom, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
      await resetSkills();
    }
  });

  it("[C25] source endpoint rejects invalid names with 400 and unknown or excluded names with 404", async () => {
    await resetSkills();
    const bad = await request<Record<string, any>>(
      `${baseUrl}/skills/Bad_Name/source`
    );
    expect(bad.status).toBe(400);

    const unknown = await request<Record<string, any>>(
      `${baseUrl}/skills/unknown-skill/source`
    );
    expect(unknown.status).toBe(404);

    const traversal = await request<Record<string, any>>(
      `${baseUrl}/skills/${encodeURIComponent("../etc/passwd")}/source`
    );
    expect(traversal.status).toBe(400);
    expect(traversal.text).not.toContain("root:");

    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: ["review"],
      customRoots: [],
      watch: true,
    });
    try {
      const excluded = await request<Record<string, any>>(
        `${baseUrl}/skills/review/source`
      );
      expect(excluded.status).toBe(404);
    } finally {
      await resetSkills();
    }
  });

  it("[C26] foreign Host and Origin requests are refused and GET responses carry no CORS header", async () => {
    const { request: httpRequest } = await import("node:http");
    const { boundPort } = await import("./server-support");
    const loopbackHost = `127.0.0.1:${boundPort(server)}`;
    const raw = (
      path: string,
      options: {
        method?: string;
        headers?: Record<string, string>;
        body?: string;
      } = {}
    ): Promise<{ status: number; headers: Record<string, any>; text: string }> =>
      new Promise((resolve, reject) => {
        const outgoing = httpRequest(
          `${baseUrl}${path}`,
          { method: options.method ?? "GET", headers: options.headers },
          (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("end", () =>
              resolve({
                status: response.statusCode ?? 0,
                headers: response.headers as Record<string, any>,
                text: Buffer.concat(chunks).toString("utf8"),
              })
            );
          }
        );
        outgoing.on("error", reject);
        if (options.body) outgoing.write(options.body);
        outgoing.end();
      });

    expect(
      (
        await raw("/skills", {
          headers: { host: "evil.example:1234" },
        })
      ).status
    ).toBe(403);
    expect(
      (
        await raw("/skills/review-pr/source", {
          headers: { host: "evil.example:1234" },
        })
      ).status
    ).toBe(403);
    expect(
      (
        await raw("/settings", {
          method: "PUT",
          headers: {
            host: "evil.example:1234",
            "content-type": "application/json",
          },
          body: JSON.stringify({ values: { skills: {} } }),
        })
      ).status
    ).toBe(403);
    expect(
      (
        await raw("/settings", {
          method: "PUT",
          headers: {
            host: loopbackHost,
            origin: "https://evil.example",
            "content-type": "application/json",
          },
          body: JSON.stringify({ values: { skills: {} } }),
        })
      ).status
    ).toBe(403);

    const foreignOriginSkills = await raw("/skills", {
      headers: { host: loopbackHost, origin: "https://evil.example" },
    });
    expect(foreignOriginSkills.status).toBe(200);
    expect(
      foreignOriginSkills.headers["access-control-allow-origin"]
    ).toBeUndefined();

    const foreignOriginSource = await raw("/skills/review-pr/source", {
      headers: { host: loopbackHost, origin: "https://evil.example" },
    });
    expect(foreignOriginSource.status).toBe(200);
    expect(
      foreignOriginSource.headers["access-control-allow-origin"]
    ).toBeUndefined();
  });

  it("[C28] GET /skills carries invocation for every skill", async () => {
    await resetSkills();
    const catalog = await request<Array<Record<string, any>>>(
      `${baseUrl}/skills`
    );
    expect(catalog.status).toBe(200);
    expect(catalog.body.length).toBeGreaterThan(0);
    for (const entry of catalog.body) {
      expect(entry.invocation).toEqual({
        modelInvocable: expect.any(Boolean),
        userInvocable: expect.any(Boolean),
      });
    }
    const onlyUser = catalog.body.find((entry) => entry.name === "only-user");
    expect(onlyUser?.invocation).toEqual({
      modelInvocable: false,
      userInvocable: true,
    });
    const onlyModel = catalog.body.find((entry) => entry.name === "only-model");
    expect(onlyModel?.invocation).toEqual({
      modelInvocable: true,
      userInvocable: false,
    });
  });

  it("[C6] the first request is preceded by one initial catalog and later turns or a restart append none", async () => {
    await resetSkills();
    const sessionId = await createSession("initial catalog");
    await sendAndWait(sessionId, "hello");
    const events = await eventsOf(sessionId);
    const catalogs = events.filter(
      (event) => event.type === "skills/catalog-update"
    );
    expect(catalogs).toHaveLength(1);
    expect(catalogs[0].payload.initial).toBe(true);
    expect(catalogs[0].payload.complete).toBe(true);
    expect(
      catalogs[0].payload.catalog.map((entry: any) => entry.name)
    ).toEqual(["only-model", "review", "review-pr"]);
    const firstUserIndex = events.findIndex(
      (event) => event.type === "user/message"
    );
    const firstRequestIndex = events.findIndex(
      (event) => event.type === "request/header"
    );
    expect(catalogs[0].seq).toBeLessThan(events[firstUserIndex].seq);
    expect(catalogs[0].seq).toBeLessThan(events[firstRequestIndex].seq);

    await sendAndWait(sessionId, "second turn");
    expect(await catalogEvents(sessionId)).toHaveLength(1);

    await restartServer();
    await sendAndWait(sessionId, "after restart");
    expect(await catalogEvents(sessionId)).toHaveLength(1);
  });

  it("[C10] complete discovery with zero model-invocable skills appends no catalog, and removing every skill appends an empty catalog", async () => {
    await resetSkills();
    const sessionId = await createSession("published catalog");
    await sendAndWait(sessionId, "hello");
    expect(await catalogEvents(sessionId)).toHaveLength(1);

    const harnessSkills = join(workspaceRoot, ".harness", "skills");
    const projectAgentsSkills = join(workspaceRoot, ".agents", "skills");
    const removals = [
      join(harnessSkills, "review"),
      join(harnessSkills, "review-pr"),
      join(harnessSkills, "only-model"),
      join(projectAgentsSkills, "only-user"),
    ];
    for (const directory of removals) {
      rmSync(directory, { recursive: true, force: true });
    }
    const publisher = await service<PublisherLike>("harness-skill-catalog");
    await publisher.refreshAll();
    const afterRemoval = await waitFor(
      () => catalogEvents(sessionId),
      (events) => events.some((event) => event.payload.catalog.length === 0),
      8000,
      25
    );
    const empty = afterRemoval[afterRemoval.length - 1];
    expect(empty.payload.initial).toBe(false);
    expect(empty.payload.complete).toBe(true);
    expect(empty.payload.catalog).toEqual([]);
    expect(empty.payload.message.content).toContain(
      "Do not use names from earlier skill catalogs."
    );

    const emptySession = await createSession("complete empty");
    await sendAndWait(emptySession, "hello");
    expect(await catalogEvents(emptySession)).toHaveLength(0);

    writeSkill(
      harnessSkills,
      "review",
      "description: Review staged changes carefully and report defects.\n",
      "REVIEW BODY"
    );
    writeSkill(
      harnessSkills,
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
      harnessSkills,
      "only-model",
      "description: Only the model may invoke this skill.\nuser-invocable: false\n",
      "ONLY MODEL BODY"
    );
    await resetSkills();
  });

  it("[C12] /review-pr now sends the literal text plus one durable user-role skill_content block that stays on later turns", async () => {
    await resetSkills();
    const sessionId = await createSession("slash invocation");
    captured = [];
    await sendAndWait(sessionId, "/review-pr now");
    const history = await eventsOf(sessionId);
    const userEvents = history.filter((event) => event.type === "user/message");
    expect(userEvents).toHaveLength(1);
    const developerEvents = history.filter(
      (event) => event.type === "developer/message"
    );
    expect(developerEvents).toHaveLength(1);
    expect(developerEvents[0].payload.source).toEqual({
      kind: "skill",
      name: "review-pr",
    });
    expect(developerEvents[0].payload.message.role).toBe("user");
    expect(developerEvents[0].payload.message.content).toContain(
      '<skill_content name="review-pr">'
    );
    expect(developerEvents[0].payload.message.content).toContain(
      "Follow the PR review checklist."
    );

    const firstRequest = captured[captured.length - 1];
    const texts = (firstRequest.messages ?? []).map((message) => {
      const content = message.content;
      if (typeof content === "string") return content;
      if (Array.isArray(content)) {
        return content
          .map((block: any) =>
            typeof block === "string" ? block : String(block?.text ?? "")
          )
          .join("\n");
      }
      return "";
    });
    const userIndex = texts.findIndex(
      (text) =>
        text.includes("/review-pr now") &&
        !text.includes('<skill_content name="review-pr">')
    );
    const skillIndex = texts.findIndex((text) =>
      text.includes('<skill_content name="review-pr">')
    );
    expect(userIndex).toBeGreaterThanOrEqual(0);
    expect(skillIndex).toBeGreaterThan(userIndex);

    captured = [];
    await sendAndWait(sessionId, "later turn");
    const laterRequest = captured[captured.length - 1];
    const laterTexts = (laterRequest.messages ?? []).map((message) => {
      const content = message.content;
      if (typeof content === "string") return content;
      if (Array.isArray(content)) {
        return content
          .map((block: any) =>
            typeof block === "string" ? block : String(block?.text ?? "")
          )
          .join("\n");
      }
      return "";
    });
    expect(
      laterTexts.some((text) =>
        text.includes('<skill_content name="review-pr">')
      )
    ).toBe(true);
    expect(await catalogEvents(sessionId)).toHaveLength(1);
  });

  it("[C14] /nope, an excluded name and a user-invocable false skill each send plain text with no injection", async () => {
    await resetSkills();
    const sessionId = await createSession("no injection");
    captured = [];
    await sendAndWait(sessionId, "/nope please");
    await sendAndWait(sessionId, "/only-model please");
    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: ["review"],
      customRoots: [],
      watch: true,
    });
    try {
      await sendAndWait(sessionId, "/review please");
    } finally {
      await saveSkills({
        catalogDescriptionMaxLength: 500,
        excludedSkills: [],
        customRoots: [],
        watch: true,
      });
    }
    const history = await eventsOf(sessionId);
    expect(
      history.filter((event) => event.type === "developer/message")
    ).toHaveLength(0);
    for (const request of captured) {
      expect(JSON.stringify(request.messages ?? [])).not.toContain(
        '<skill_content name='
      );
    }
  });

  it("[C5] an excluded name is absent from the catalog and GET /skills, the skill tool returns unknown, and /name injects nothing", async () => {
    await resetSkills();
    await saveSkills({
      catalogDescriptionMaxLength: 500,
      excludedSkills: ["review-pr", "excluded-save"],
      customRoots: [],
      watch: true,
    });
    try {
      const httpCatalog = await request<Array<Record<string, any>>>(
        `${baseUrl}/skills`
      );
      expect(httpCatalog.body.some((entry) => entry.name === "review-pr")).toBe(
        false
      );
      const skills = await service<SkillsServiceLike>("harness-skills");
      const snapshot = await skills.snapshot();
      expect(
        snapshot.skills.some((entry) => entry.name === "review-pr")
      ).toBe(false);

      const sessionId = await createSession("excluded slash");
      const tools = await service<{
        execute: (
          sessionId: string,
          batch: Array<{ id: string; name: string; args: Record<string, any> }>
        ) => Promise<Array<{ isError: boolean; content: string }>>;
      }>("harness-tools");
      const results = await tools.execute(sessionId, [
        {
          id: "excluded-call",
          name: "skill",
          args: { name: "review-pr" },
        },
      ]);
      expect(results[0]?.isError).toBe(true);
      expect(results[0]?.content).toMatch(/unknown/i);

      await sendAndWait(sessionId, "/review-pr now");
      const history = await eventsOf(sessionId);
      expect(
        history.filter((event) => event.type === "developer/message")
      ).toHaveLength(0);

      const saved = await postJson<Record<string, any>>(
        `${baseUrl}/skills/excluded-save`,
        {
          content:
            "---\nname: excluded-save\ndescription: Saved while excluded\n---\n\nEXCLUDED SAVE BODY\n",
          layer: "user",
        }
      );
      expect(saved.status).toBe(201);
      expect(saved.body.content).toContain("EXCLUDED SAVE BODY");
    } finally {
      rmSync(join(homeRoot, ".decaf-harness", "skills", "excluded-save"), {
        recursive: true,
        force: true,
      });
      await resetSkills();
    }
  });
});
