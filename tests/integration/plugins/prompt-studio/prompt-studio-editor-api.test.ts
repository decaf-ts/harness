import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { ModelService } from "@decaf-ts/core";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { PromptStudioVersion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  PROVIDERS_PLUGIN,
  waitCompletion,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-editor-api-");

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

describe("Prompt Studio editor API", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSE${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function studio(): Promise<any> {
    return libService("harness-prompt-studio");
  }

  async function openLimit(): Promise<() => void> {
    const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, LIMITED);
    test.server.app.getHttpServer().prependListener("request", inject);
    return () => test.server.app.getHttpServer().removeListener("request", inject);
  }

  async function readPrompt(id: string): Promise<any> {
    const response = await api(baseUrl, "GET", `/prompt-studio/prompts/${id}`);
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function patchPrompt(id: string, body: Record<string, unknown>): Promise<any> {
    const current = await readPrompt(id);
    return api(baseUrl, "PATCH", `/prompt-studio/prompts/${id}`, {
      revision: current.revision,
      ...body,
    });
  }

  async function generateDone(promptId: string): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    return waitCompletion(baseUrl, promptId, created.body.id, ["done", "failed"], 15000);
  }

  async function versionRow(id: string): Promise<any> {
    return (await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion).read(id)) as any;
  }

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
  });

  afterAll(async () => {
    await test?.close();
    await removeDir(env.root);
  });

  it("[C11] stores the block list of both messages in order, including a block moved between messages", async () => {
    const projectId = await project("Blocks order");
    const fixture = await createPrompt(baseUrl, projectId);
    const initial = await readPrompt(fixture.id);
    const system = initial.messages.find((message: any) => message.role === "system");
    const user = initial.messages.find((message: any) => message.role === "user");
    const movedBlock = {
      id: "block-moved",
      name: "Moved",
      kind: "text",
      muted: true,
      activeId: "var-moved",
      variants: [{ id: "var-moved", name: "Main" }],
    };
    const extraBlock = {
      id: "block-extra",
      kind: "text",
      muted: false,
      activeId: "var-extra",
      variants: [{ id: "var-extra" }],
    };
    const messages = [
      { role: "system", blocks: [...system.blocks, movedBlock] },
      { role: "user", blocks: [extraBlock, ...user.blocks] },
    ];
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: initial.revision,
      messages,
      texts: { "var-moved": "moved text", "var-extra": "extra text" },
    });
    expect(patched.status, patched.text).toBe(200);
    const stored = await readPrompt(fixture.id);
    const storedSystem = stored.messages.find((message: any) => message.role === "system");
    const storedUser = stored.messages.find((message: any) => message.role === "user");
    expect(storedSystem.blocks.map((block: any) => block.id)).toEqual([
      ...system.blocks.map((block: any) => block.id),
      "block-moved",
    ]);
    expect(storedUser.blocks.map((block: any) => block.id)).toEqual([
      "block-extra",
      ...user.blocks.map((block: any) => block.id),
    ]);
    expect(storedSystem.blocks.at(-1)).toEqual({
      id: "block-moved",
      name: "Moved",
      kind: "text",
      muted: true,
      activeId: "var-moved",
      variants: [{ id: "var-moved", name: "Main" }],
    });
    expect(stored.texts["var-moved"]).toBe("moved text");
    expect(stored.texts["var-extra"]).toBe("extra text");
    expect(stored.versions["var-moved"]).toBe(1);
  });

  it("[C14] adds an empty numbered variant and makes it active", async () => {
    const projectId = await project("Add variant");
    const fixture = await createPrompt(baseUrl, projectId);
    const initial = await readPrompt(fixture.id);
    const user = initial.messages.find((message: any) => message.role === "user");
    const block = user.blocks[0];
    const added = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: initial.revision,
      messages: [
        initial.messages.find((message: any) => message.role === "system"),
        {
          role: "user",
          blocks: [
            {
              ...block,
              activeId: "var-second",
              variants: [...block.variants, { id: "var-second" }],
            },
          ],
        },
      ],
    });
    expect(added.status, added.text).toBe(200);
    const stored = await readPrompt(fixture.id);
    const storedBlock = stored.messages
      .find((message: any) => message.role === "user")
      .blocks[0];
    expect(storedBlock.variants.map((variant: any) => variant.id)).toEqual([
      fixture.variantId,
      "var-second",
    ]);
    expect(storedBlock.activeId).toBe("var-second");
    expect(stored.texts["var-second"]).toBe("");
    expect(stored.versions["var-second"]).toBe(1);
  });

  it("[C17] stores a duplicated variant with the same latest text", async () => {
    const projectId = await project("Duplicate variant");
    const fixture = await createPrompt(baseUrl, projectId);
    await patchPrompt(fixture.id, { texts: { [fixture.variantId]: "Original wording" } });
    const initial = await readPrompt(fixture.id);
    const user = initial.messages.find((message: any) => message.role === "user");
    const block = user.blocks[0];
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: initial.revision,
      messages: [
        initial.messages.find((message: any) => message.role === "system"),
        {
          role: "user",
          blocks: [
            {
              ...block,
              activeId: "var-copy",
              variants: [...block.variants, { id: "var-copy" }],
            },
          ],
        },
      ],
      texts: { "var-copy": initial.texts[fixture.variantId] },
    });
    expect(patched.status, patched.text).toBe(200);
    const stored = await readPrompt(fixture.id);
    expect(stored.texts["var-copy"]).toBe("Original wording");
    expect(stored.versions["var-copy"]).toBe(1);
    const storedBlock = stored.messages
      .find((message: any) => message.role === "user")
      .blocks[0];
    expect(storedBlock.activeId).toBe("var-copy");
  });

  it("[C18] clears a variant under the versioning rule: unused head overwritten, used head gets the next number", async () => {
    const projectId = await project("Clear variant");
    const fixture = await createPrompt(baseUrl, projectId);
    const service = await studio();
    await patchPrompt(fixture.id, { texts: { [fixture.variantId]: "draft wording" } });
    const clearedDraft = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "" },
    });
    expect(clearedDraft.status, clearedDraft.text).toBe(200);
    expect(clearedDraft.body.texts[fixture.variantId]).toBe("");
    expect(clearedDraft.body.versions[fixture.variantId]).toBe(1);
    const rowsAfterDraft = (
      await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion)
        .select()
        .execute()
    ).filter((row: any) => row.ownerId === fixture.variantId);
    expect(rowsAfterDraft).toHaveLength(1);
    expect(rowsAfterDraft[0].body).toBe("");

    await patchPrompt(fixture.id, {
      provider: "mock",
      model: "mock-model",
      texts: { [fixture.variantId]: "used wording" },
    });
    const done = await generateDone(fixture.id);
    expect(done.status).toBe("done");
    const head = await service.latestVersion(fixture.variantId);
    expect(head.number).toBe(1);
    expect(head.usedAt).toBeDefined();
    const clearedUsed = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "" },
    });
    expect(clearedUsed.status, clearedUsed.text).toBe(200);
    expect(clearedUsed.body.texts[fixture.variantId]).toBe("");
    expect(clearedUsed.body.versions[fixture.variantId]).toBe(2);
    const rowsAfterClear = (
      await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion)
        .select()
        .execute()
    ).filter((row: any) => row.ownerId === fixture.variantId);
    const usedRow = rowsAfterClear.find((row: any) => row.id === head.id);
    expect(usedRow?.body).toBe("used wording");
    const clearedRow = rowsAfterClear.find((row: any) => row.number === 2);
    expect(clearedRow?.body).toBe("");
  });

  it("[C20] saving changed text over a used head creates the next version and leaves the used body unchanged", async () => {
    const projectId = await project("Used head version");
    const fixture = await createPrompt(baseUrl, projectId);
    await patchPrompt(fixture.id, {
      provider: "mock",
      model: "mock-model",
      texts: { [fixture.variantId]: "first wording" },
    });
    const done = await generateDone(fixture.id);
    expect(done.status).toBe("done");
    const usedId = done.fragments[0].versionId;
    const usedRow = await versionRow(usedId);
    expect(usedRow.number).toBe(1);
    expect(usedRow.usedAt).toBeDefined();
    expect(usedRow.body).toBe("first wording");

    const patched = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "second wording" },
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.texts[fixture.variantId]).toBe("second wording");
    expect(patched.body.versions[fixture.variantId]).toBe(2);
    const kept = await versionRow(usedId);
    expect(kept.body).toBe("first wording");
    expect(kept.usedAt).toBeDefined();
  });

  it("[C21] saving changed text over an unused head overwrites it in place keeping the number", async () => {
    const projectId = await project("Unused head version");
    const fixture = await createPrompt(baseUrl, projectId);
    await patchPrompt(fixture.id, { texts: { [fixture.variantId]: "one" } });
    const before = await readPrompt(fixture.id);
    const patched = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "two" },
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.versions[fixture.variantId]).toBe(1);
    const service = await studio();
    const rows = (
      await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion)
        .select()
        .execute()
    ).filter((row: any) => row.ownerId === fixture.variantId);
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toBe("two");
    expect(before.versions[fixture.variantId]).toBe(1);
    expect((await service.latestVersion(fixture.variantId)).body).toBe("two");
  });

  it("[C25] stores a renamed variant and deletes a dropped variant with its versions while one remains", async () => {
    const projectId = await project("Variant rename delete");
    const fixture = await createPrompt(baseUrl, projectId);
    const initial = await readPrompt(fixture.id);
    const user = initial.messages.find((message: any) => message.role === "user");
    const block = user.blocks[0];
    const withSecond = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: initial.revision,
      messages: [
        initial.messages.find((message: any) => message.role === "system"),
        {
          role: "user",
          blocks: [
            {
              ...block,
              activeId: "var-second",
              variants: [
                { id: fixture.variantId, name: "First" },
                { id: "var-second", name: "Second" },
              ],
            },
          ],
        },
      ],
      texts: { [fixture.variantId]: "first", "var-second": "second" },
    });
    expect(withSecond.status, withSecond.text).toBe(200);
    const renamed = await readPrompt(fixture.id);
    expect(
      renamed.messages.find((message: any) => message.role === "user").blocks[0].variants
    ).toEqual([
      { id: fixture.variantId, name: "First" },
      { id: "var-second", name: "Second" },
    ]);
    const service = await studio();
    expect((await service.latestVersion("var-second"))?.body).toBe("second");

    const store = await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion);
    const dropped = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: renamed.revision,
      messages: [
        renamed.messages.find((message: any) => message.role === "system"),
        {
          role: "user",
          blocks: [
            {
              ...renamed.messages.find((message: any) => message.role === "user").blocks[0],
              activeId: fixture.variantId,
              variants: [{ id: fixture.variantId, name: "Renamed" }],
            },
          ],
        },
      ],
    });
    expect(dropped.status, dropped.text).toBe(200);
    const stored = await readPrompt(fixture.id);
    const storedBlock = stored.messages
      .find((message: any) => message.role === "user")
      .blocks[0];
    expect(storedBlock.variants).toEqual([{ id: fixture.variantId, name: "Renamed" }]);
    expect(await service.latestVersion("var-second")).toBeUndefined();
    const left = (
      await store.select().execute()
    ).filter((row: any) => row.ownerId === "var-second");
    expect(left).toHaveLength(0);
    expect(stored.texts["var-second"]).toBeUndefined();
  });

  it("[C26] stores texts under the versioning rule and refuses a text block left with zero variants", async () => {
    const projectId = await project("Texts versioning");
    const fixture = await createPrompt(baseUrl, projectId);
    const first = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "v1 body" },
    });
    expect(first.status, first.text).toBe(200);
    const second = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "overwritten body" },
    });
    expect(second.body.versions[fixture.variantId]).toBe(1);
    expect(second.body.texts[fixture.variantId]).toBe("overwritten body");
    await patchPrompt(fixture.id, { provider: "mock", model: "mock-model" });
    const done = await generateDone(fixture.id);
    expect(done.status).toBe("done");
    const third = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "next version body" },
    });
    expect(third.body.versions[fixture.variantId]).toBe(2);
    expect(third.body.texts[fixture.variantId]).toBe("next version body");

    const current = await readPrompt(fixture.id);
    const user = current.messages.find((message: any) => message.role === "user");
    const invalid = [
      {
        role: "system",
        blocks: current.messages.find((message: any) => message.role === "system").blocks,
      },
      {
        role: "user",
        blocks: [{ ...user.blocks[0], variants: [], activeId: "var-none" }],
      },
    ];
    const beforeRows = (
      await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion)
        .select()
        .execute()
    ).length;
    const refused = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.revision,
      messages: invalid,
    });
    expect(refused.status).toBe(400);
    const after = await readPrompt(fixture.id);
    expect(after.revision).toBe(current.revision);
    expect(after.messages).toEqual(current.messages);
    const afterRows = (
      await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion)
        .select()
        .execute()
    ).length;
    expect(afterRows).toBe(beforeRows);
  });

  it("[C28] lists a new {{name}} in the saved text among the prompt variables with an empty value", async () => {
    const projectId = await project("New prompt variable");
    const fixture = await createPrompt(baseUrl, projectId);
    const patched = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "Hello {{customer}} from {{company}}" },
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.variables).toEqual({ customer: "", company: "" });
    const stored = await readPrompt(fixture.id);
    expect(stored.variables).toEqual({ customer: "", company: "" });
  });

  it("[C29] drops a prompt variable no text uses any more on the next save", async () => {
    const projectId = await project("Drop prompt variable");
    const fixture = await createPrompt(baseUrl, projectId);
    const withVars = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "Hello {{keep}} and {{drop}}" },
    });
    expect(withVars.body.variables).toEqual({ keep: "", drop: "" });
    const edited = await patchPrompt(fixture.id, {
      variables: { keep: "yes", drop: "bye" },
      texts: { [fixture.variantId]: "Hello {{keep}} and {{drop}}" },
    });
    expect(edited.body.variables).toEqual({ keep: "yes", drop: "bye" });
    const dropped = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "Hello {{keep}}" },
    });
    expect(dropped.status, dropped.text).toBe(200);
    expect(dropped.body.variables).toEqual({ keep: "yes" });
    expect((await readPrompt(fixture.id)).variables).toEqual({ keep: "yes" });
  });

  it("[C40] answers the stored project variables, and an empty list when the project has none", async () => {
    const projectId = await project("Project variables empty");
    const empty = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(empty.status, empty.text).toBe(200);
    expect(empty.body).toEqual([]);
    const service = await studio();
    await service.setProjectVariables(projectId, { tone: "formal", product: "Harness" });
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([
      { name: "tone", value: "formal" },
      { name: "product", value: "Harness" },
    ]);
  });

  it("[C41] both variable routes answer 401 with no session and 403 to a limited remote device", async () => {
    const projectId = await project("Variables auth");
    for (const [method, body] of [
      ["GET", undefined],
      ["PUT", { variables: [{ name: "tone", value: "formal" }] }],
    ] as Array<[string, unknown]>) {
      const path = `/prompt-studio/projects/${projectId}/variables`;
      const anonymous = await api(baseUrl, method, path, body, { auth: false });
      expect(anonymous.status, `${method} anonymous`).toBe(401);
      const restore = await openLimit();
      try {
        const limited = await api(baseUrl, method, path, body);
        expect(limited.status, `${method} limited`).toBe(403);
      } finally {
        restore();
      }
    }
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(listed.body).toEqual([]);
  });

  it("[C42] both variable routes answer 404 for an unknown project", async () => {
    const get = await api(baseUrl, "GET", "/prompt-studio/projects/unknown-project/variables");
    expect(get.status).toBe(404);
    const put = await api(baseUrl, "PUT", "/prompt-studio/projects/unknown-project/variables", {
      variables: [],
    });
    expect(put.status).toBe(404);
  });

  it("[C43] stores the given project variables and answers them; an empty list clears them", async () => {
    const projectId = await project("Put project variables");
    const saved = await api(baseUrl, "PUT", `/prompt-studio/projects/${projectId}/variables`, {
      variables: [
        { name: "tone", value: "formal" },
        { name: "product", value: "Harness" },
      ],
    });
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body).toEqual([
      { name: "tone", value: "formal" },
      { name: "product", value: "Harness" },
    ]);
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(listed.body).toEqual(saved.body);
    const cleared = await api(baseUrl, "PUT", `/prompt-studio/projects/${projectId}/variables`, {
      variables: [],
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual([]);
    const after = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(after.body).toEqual([]);
  });

  it("[C44] refuses a malformed project variables body with 400 and stores nothing", async () => {
    const projectId = await project("Bad project variables");
    const url = `/prompt-studio/projects/${projectId}/variables`;
    const seeded = await api(baseUrl, "PUT", url, {
      variables: [{ name: "keep", value: "value" }],
    });
    expect(seeded.status).toBe(200);
    const invalid: unknown[] = [
      { variables: [{ name: "bad name", value: "x" }] },
      { variables: [{ name: "1bad", value: "x" }] },
      { variables: [{ name: "tone", value: 5 }] },
      {
        variables: [
          { name: "tone", value: "a" },
          { name: "tone", value: "b" },
        ],
      },
      { variables: [{ name: "tone" }] },
      { variables: { tone: "formal" } },
      { variables: ["tone"] },
      { tone: "formal" },
      [],
      null,
    ];
    for (const body of invalid) {
      const response = await api(baseUrl, "PUT", url, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      const listed = await api(baseUrl, "GET", url);
      expect(listed.body).toEqual([{ name: "keep", value: "value" }]);
    }
  });

  it("[C45] PATCH accepts variables beside messages and texts and refuses a malformed variables list storing nothing", async () => {
    const projectId = await project("Patch variables");
    const fixture = await createPrompt(baseUrl, projectId);
    const current = await readPrompt(fixture.id);
    const user = current.messages.find((message: any) => message.role === "user");
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.revision,
      messages: [
        current.messages.find((message: any) => message.role === "system"),
        {
          role: "user",
          blocks: [
            {
              ...user.blocks[0],
              name: "Question",
              variants: [{ id: fixture.variantId, name: "Main" }],
            },
          ],
        },
      ],
      texts: { [fixture.variantId]: "Hello {{tone}} {{name}}" },
      variables: { tone: "formal", name: "Ada" },
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.variables).toEqual({ tone: "formal", name: "Ada" });
    expect(
      patched.body.messages.find((message: any) => message.role === "user").blocks[0].name
    ).toBe("Question");
    const after = await readPrompt(fixture.id);
    expect(after.variables).toEqual({ tone: "formal", name: "Ada" });
    expect(after.texts[fixture.variantId]).toBe("Hello {{tone}} {{name}}");

    for (const variables of [
      { "bad name": "x" },
      { tone: 5 },
      ["tone"],
      "formal",
      null,
    ]) {
      const response = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
        revision: after.revision,
        variables,
        texts: { [fixture.variantId]: "Changed text {{tone}}" },
      });
      expect(response.status, JSON.stringify(variables)).toBe(400);
      const unchanged = await readPrompt(fixture.id);
      expect(unchanged.revision).toBe(after.revision);
      expect(unchanged.variables).toEqual(after.variables);
      expect(unchanged.texts[fixture.variantId]).toBe(after.texts[fixture.variantId]);
    }
  });

  it("[C55] a name the project defines does not create a prompt variable; an explicit prompt value still wins", async () => {
    const projectId = await project("Project variable shadow");
    const saved = await api(baseUrl, "PUT", `/prompt-studio/projects/${projectId}/variables`, {
      variables: [{ name: "place", value: "PROJECT-PLACE" }],
    });
    expect(saved.status, saved.text).toBe(200);
    const fixture = await createPrompt(baseUrl, projectId);
    const patched = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "at {{place}} for {{other}}" },
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.variables).toEqual({ other: "" });
    expect(Object.prototype.hasOwnProperty.call(patched.body.variables, "place")).toBe(false);
    expect((await readPrompt(fixture.id)).variables).toEqual({ other: "" });

    const explicit = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "at {{place}}" },
      variables: { place: "PROMPT-PLACE" },
    });
    expect(explicit.status, explicit.text).toBe(200);
    expect(explicit.body.variables).toEqual({ place: "PROMPT-PLACE" });

    const cleared = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "at {{place}} {{other}}" },
      variables: { place: "", other: "X" },
    });
    expect(cleared.status, cleared.text).toBe(200);
    expect(cleared.body.variables).toEqual({ other: "X" });
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(listed.body).toEqual([{ name: "place", value: "PROJECT-PLACE" }]);
  });

  it("[C56] keeps a variable named __proto__ as an own entry in the prompt and the project", async () => {
    const projectId = await project("Proto variable");
    const fixture = await createPrompt(baseUrl, projectId);
    const patched = await patchPrompt(fixture.id, {
      texts: { [fixture.variantId]: "x {{__proto__}} y" },
    });
    expect(patched.status, patched.text).toBe(200);
    expect(Object.prototype.hasOwnProperty.call(patched.body.variables, "__proto__")).toBe(true);
    expect(Object.getOwnPropertyDescriptor(patched.body.variables, "__proto__")?.value).toBe("");
    const stored = await readPrompt(fixture.id);
    expect(Object.prototype.hasOwnProperty.call(stored.variables, "__proto__")).toBe(true);

    const put = await api(baseUrl, "PUT", `/prompt-studio/projects/${projectId}/variables`, {
      variables: [{ name: "__proto__", value: "project value" }],
    });
    expect(put.status, put.text).toBe(200);
    expect(put.body).toEqual([{ name: "__proto__", value: "project value" }]);
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/variables`);
    expect(listed.body).toEqual([{ name: "__proto__", value: "project value" }]);
  });
});
