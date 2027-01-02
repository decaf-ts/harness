import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { unzipSync } from "fflate";
import { PromptStudioCompletion } from "@decaf-ts/harness-prompt-studio/shared";
import { withRemoteVisitor, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetHarnessProcessState } from "../../server/server-support";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  AUTH,
  bootPromptStudio,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-export-");

/** Origin of the dev UI on another port, listed for CORS so downloads cross origins. */
const UI_ORIGIN = "http://ui.example:4210";

const LIMITED: RemoteVisitor = {
  id: "device-export-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

const NEW_ROUTES: Array<[string, string, unknown?]> = [
  ["GET", "/prompt-studio/projects/x/dashboard"],
  ["GET", "/prompt-studio/prompts/x/export?format=txt"],
  ["GET", "/prompt-studio/prompts/x/completions/export?format=csv"],
  ["GET", "/prompt-studio/projects/x/export"],
  ["POST", "/prompt-studio/projects/x/import", {}],
];

function localDay(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

interface Download {
  status: number;
  headers: Headers;
  bytes: Buffer;
  text: string;
}

interface SeedOptions {
  output?: string;
  rating?: string;
  refs?: string;
  archivedAt?: number;
  createdAt?: number;
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number;
  currency?: string;
  priceKnown?: boolean;
  params?: Record<string, unknown>;
  sent?: Array<{ role: "system" | "user"; text: string }>;
  variables?: Array<{ name: string; scope: "project" | "prompt"; value: string }>;
}

describe("Prompt Studio export", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;
  let projectId = "";
  let fixture: { id: string; variantId: string };
  const promptName = "My Prompt: v1/x";
  let completionsPrompt: { id: string; variantId: string };
  const completionsPromptName = "Grade: prompt/2";
  const rows: Record<string, string> = {};

  async function newNamedProject(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSE${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function download(path: string, options: { auth?: boolean } = {}): Promise<Download> {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: options.auth === false ? {} : { ...AUTH },
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      status: response.status,
      headers: response.headers,
      bytes,
      text: bytes.toString("utf8").replace(/^\uFEFF/, ""),
    };
  }

  async function seed(promptId: string, options: SeedOptions = {}): Promise<string> {
    const studio = await libService<any>("harness-prompt-studio");
    const id = `completion-${randomUUID()}`;
    const createdAt = options.createdAt ?? Date.now();
    const refs = options.refs ?? "var-a";
    const fragments = refs
      .split("|")
      .filter((segment) => segment.length)
      .map((refId) => ({
        role: "user" as const,
        blockId: "block-export",
        blockName: "Question",
        refId,
        refName: "Main",
        versionId: "version-export",
        versionNumber: 1,
        text: options.output ?? "answer",
      }));
    await studio.createCompletion(
      new PromptStudioCompletion({
        id,
        projectId,
        promptId,
        status: "done",
        provider: "mock",
        model: "mock-model",
        params: options.params ?? {},
        sent: options.sent ?? [],
        hash: `hash-${id}`,
        fragments,
        variables: options.variables ?? [],
        refs,
        output: options.output ?? "answer",
        usage: {
          inputTokens: options.inputTokens ?? 0,
          outputTokens: options.outputTokens ?? 0,
        },
        ...(options.durationMs !== undefined ? { durationMs: options.durationMs } : {}),
        ...(options.cost !== undefined ? { cost: options.cost } : {}),
        ...(options.currency !== undefined ? { currency: options.currency } : {}),
        priceKnown: options.priceKnown ?? options.cost !== undefined,
        ...(options.rating !== undefined ? { rating: options.rating as any } : {}),
        ...(options.archivedAt !== undefined ? { archivedAt: options.archivedAt } : {}),
        evaluations: [],
        createdAt,
        updatedAt: createdAt,
      })
    );
    return id;
  }

  async function openLimit(): Promise<() => void> {
    const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, LIMITED);
    test.server.app.getHttpServer().prependListener("request", inject);
    return () => test.server.app.getHttpServer().removeListener("request", inject);
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    process.env.HARNESS__CORS__ORIGINS = UI_ORIGIN;
    test = await bootPromptStudio();
    baseUrl = test.baseUrl;
    projectId = await newNamedProject("Export project");
    fixture = await createPrompt(baseUrl, projectId, promptName);
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      variables: { who: "World" },
      texts: { [fixture.variantId]: "Hello {{who}}!" },
    });
    expect(patched.status, patched.text).toBe(200);
    completionsPrompt = await createPrompt(baseUrl, projectId, completionsPromptName);
    const seeded = { createdAt: Date.now() };
    rows.alpha = await seed(completionsPrompt.id, {
      ...seeded,
      createdAt: seeded.createdAt - 6000,
      output: "Alpha answer",
      rating: "great",
      refs: "var-a|item-a",
      durationMs: 120,
      inputTokens: 100,
      outputTokens: 20,
      cost: 0.5,
      currency: "USD",
      params: { temperature: 0.2 },
      sent: [
        { role: "system", text: "SysA" },
        { role: "user", text: "UsrA" },
      ],
      variables: [{ name: "who", scope: "prompt", value: "World" }],
    });
    rows.beta = await seed(completionsPrompt.id, {
      ...seeded,
      createdAt: seeded.createdAt - 5000,
      output: "beta ALPHA answer",
      rating: "good",
      refs: "var-b|item-a",
      archivedAt: seeded.createdAt - 1000,
      durationMs: 240,
      inputTokens: 200,
      outputTokens: 30,
      params: { temperature: 0.4 },
      sent: [
        { role: "system", text: "SysB" },
        { role: "user", text: "UsrB" },
      ],
    });
    rows.gamma = await seed(completionsPrompt.id, {
      ...seeded,
      createdAt: seeded.createdAt - 4000,
      output: "gamma",
      rating: "bad",
      refs: "var-a|item-b",
      durationMs: 360,
      inputTokens: 300,
      outputTokens: 40,
      cost: 1.5,
      currency: "USD",
      params: { temperature: 0.6 },
      sent: [
        { role: "system", text: "SysC" },
        { role: "user", text: "UsrC" },
      ],
    });
    rows.delta = await seed(completionsPrompt.id, {
      ...seeded,
      createdAt: seeded.createdAt - 3000,
      output: "delta",
      rating: "neutral",
      refs: "var-c",
      durationMs: 480,
      inputTokens: 400,
      outputTokens: 50,
      cost: 2,
      currency: "EUR",
      params: { temperature: 0.8 },
      sent: [
        { role: "system", text: "SysD" },
        { role: "user", text: "UsrD" },
      ],
    });
  });

  afterAll(async () => {
    await test?.close();
    delete process.env.HARNESS__CORS__ORIGINS;
    await removeDir(env.root);
  });

  it("[C7] the five new routes answer 401 with no session", async () => {
    for (const [method, path, body] of NEW_ROUTES) {
      const response = await api(baseUrl, method, path, body, { auth: false });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it("[C8] the five new routes answer 403 to an admitted limited remote device", async () => {
    const restore = await openLimit();
    try {
      for (const [method, path, body] of NEW_ROUTES) {
        const response = await api(baseUrl, method, path, body);
        expect(response.status, `${method} ${path}`).toBe(403);
      }
    } finally {
      restore();
    }
  });

  it("[C16] prompt export txt inserts variable values and keeps names in name mode", async () => {
    const value = await download(
      `/prompt-studio/prompts/${fixture.id}/export?format=txt&variables=value`
    );
    expect(value.status, value.text).toBe(200);
    expect(value.text).toContain("System:\n");
    expect(value.text).toContain("\n\nUser:\n");
    expect(value.text).toContain("Hello World!");
    expect(value.text).not.toContain("{{who}}");
    const names = await download(
      `/prompt-studio/prompts/${fixture.id}/export?format=txt&variables=name`
    );
    expect(names.status, names.text).toBe(200);
    expect(names.text).toContain("Hello {{who}}!");
    expect(names.text).not.toContain("Hello World!");
  });

  it("[C17] prompt export csv holds one row per message or block", async () => {
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(current.status, current.text).toBe(200);
    const expectedRows = current.body.messages.reduce(
      (sum: number, message: any) => sum + Math.max(1, message.blocks.length),
      0
    );
    const file = await download(`/prompt-studio/prompts/${fixture.id}/export?format=csv`);
    expect(file.status, file.text).toBe(200);
    expect(file.headers.get("content-type")).toContain("text/csv");
    const lines = file.text.split("\n");
    expect(lines[0]).toBe(
      "role,messageIndex,blockId,blockName,kind,muted,dataset,variants,active,activeName,version,text"
    );
    expect(lines).toHaveLength(1 + expectedRows);
    const userLine = lines.find((line) => line.startsWith("user,"));
    expect(userLine).toBeTruthy();
    expect(userLine).toContain(fixture.variantId);
    expect(userLine).toContain("Hello {{who}}!");
    expect(userLine).toContain(",1,");
  });

  it("[C18] prompt export json holds messages, blocks, variants and latest texts", async () => {
    const file = await download(`/prompt-studio/prompts/${fixture.id}/export?format=json`);
    expect(file.status, file.text).toBe(200);
    expect(file.headers.get("content-type")).toContain("application/json");
    const body = JSON.parse(file.text);
    expect(body.format).toBe("prompt-studio-prompt");
    expect(body.name).toBe(promptName);
    expect(body.messages).toEqual(
      (await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`)).body.messages
    );
    const block = body.messages.flatMap((message: any) => message.blocks)[0];
    expect(block.variants.length).toBeGreaterThanOrEqual(1);
    expect(block.variants[0].id).toBe(fixture.variantId);
    expect(body.texts[fixture.variantId]).toBe("Hello {{who}}!");
    expect(body.versions[fixture.variantId]).toBe(1);
    expect(Array.isArray(body.variantVersions[fixture.variantId])).toBe(true);
    expect(body.variantVersions[fixture.variantId][0].body).toBe("Hello {{who}}!");
    expect(Array.isArray(body.evaluators)).toBe(true);
  });

  it("[C20] prompt export answers 400 for a bad format or variables value", async () => {
    const cases = [
      `/prompt-studio/prompts/${fixture.id}/export`,
      `/prompt-studio/prompts/${fixture.id}/export?format=pdf`,
      `/prompt-studio/prompts/${fixture.id}/export?format=txt&variables=other`,
      `/prompt-studio/prompts/${fixture.id}/export?format=csv&variables=other`,
    ];
    for (const path of cases) {
      const response = await api(baseUrl, "GET", path);
      expect(response.status, path).toBe(400);
    }
  });

  it("[C21] prompt export answers 404 for an unknown prompt id", async () => {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/unknown-${randomUUID()}/export?format=txt`
    );
    expect(response.status, response.text).toBe(404);
  });

  it("[C22] xlsx prompt export answers 501 without fflate while txt answers 200", async () => {
    const service = await libService<any>("harness-prompt-studio-export");
    const original = service.archiveWriter;
    service.archiveWriter = async () => {
      throw new Error("Cannot find package 'fflate'");
    };
    try {
      const xlsx = await download(
        `/prompt-studio/prompts/${fixture.id}/export?format=xlsx`
      );
      expect(xlsx.status, xlsx.text).toBe(501);
      const txt = await download(
        `/prompt-studio/prompts/${fixture.id}/export?format=txt&variables=value`
      );
      expect(txt.status, txt.text).toBe(200);
      expect(txt.text).toContain("Hello World!");
    } finally {
      service.archiveWriter = original;
    }
  });

  it("[fix 1] a cross-origin download exposes Content-Disposition so the UI keeps the file name", async () => {
    const response = await fetch(
      `${baseUrl}/prompt-studio/prompts/${fixture.id}/export?format=txt&variables=value`,
      { headers: { ...AUTH, origin: UI_ORIGIN } }
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(UI_ORIGIN);
    const exposed = (response.headers.get("access-control-expose-headers") ?? "")
      .split(",")
      .map((value) => value.trim().toLowerCase());
    expect(exposed).toContain("content-disposition");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="My-Prompt--v1-x-${localDay()}.txt"`
    );
    await response.arrayBuffer();
  });

  it("[C23] prompt export Content-Disposition names the file with the safe prompt name and date", async () => {
    for (const format of ["txt", "csv", "json"]) {
      const file = await download(
        `/prompt-studio/prompts/${fixture.id}/export?format=${format}&variables=value`
      );
      expect(file.status, file.text).toBe(200);
      expect(file.headers.get("content-disposition")).toBe(
        `attachment; filename="My-Prompt--v1-x-${localDay()}.${format}"`
      );
    }
    const xlsx = await download(`/prompt-studio/prompts/${fixture.id}/export?format=xlsx`);
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("content-disposition")).toBe(
      `attachment; filename="My-Prompt--v1-x-${localDay()}.xlsx"`
    );
    const entries = unzipSync(new Uint8Array(xlsx.bytes));
    expect(Object.keys(entries)).toContain("xl/worksheets/sheet1.xml");
    const sheet = Buffer.from(entries["xl/worksheets/sheet1.xml"]).toString("utf8");
    expect(sheet).toContain("Hello {{who}}!");
  });

  it("[fix 8] CSV exports start with a UTF-8 byte-order mark", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv`
    );
    expect(file.status, file.text).toBe(200);
    expect([...file.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it("[C24] completions export csv holds the selected completions", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv`
    );
    expect(file.status, file.text).toBe(200);
    expect(file.headers.get("content-type")).toContain("text/csv");
    const lines = file.text.split("\n");
    expect(lines[0]).toBe("output");
    expect(lines.slice(1).map((line) => line.replace(/^'/, "")).sort()).toEqual(
      ["Alpha answer", "beta ALPHA answer", "delta", "gamma"].sort()
    );
  });

  it("[C25] completions export json holds the selected completions", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json`
    );
    expect(file.status, file.text).toBe(200);
    const body = JSON.parse(file.text);
    expect(body.format).toBe("prompt-studio-completions");
    expect(body.version).toBe(1);
    expect(body.prompt).toEqual({ id: completionsPrompt.id, name: completionsPromptName });
    expect(body.completions.map((row: any) => row.id).sort()).toEqual(
      Object.values(rows).sort()
    );
    const alpha = body.completions.find((row: any) => row.id === rows.alpha);
    expect(alpha.output).toBe("Alpha answer");
    expect(alpha.rating).toBe("great");
    expect(alpha.sent).toEqual([
      { role: "system", text: "SysA" },
      { role: "user", text: "UsrA" },
    ]);
    expect(alpha.params).toEqual({ temperature: 0.2 });
  });

  it("[C26] completions export xlsx answers the minimal sheet XML zipped with fflate", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=xlsx`
    );
    expect(file.status, file.text).toBe(200);
    expect(file.headers.get("content-type")).toContain("spreadsheetml");
    const entries = unzipSync(new Uint8Array(file.bytes));
    const sheet = Buffer.from(entries["xl/worksheets/sheet1.xml"]).toString("utf8");
    expect(sheet).toContain("<row r=\"1\">");
    expect(sheet).toContain("Alpha answer");
    expect(sheet).toContain("inlineStr");
  });

  it("[C27] completions export ignores search, rating, ref and archived unless apply is requested", async () => {
    const query = new URLSearchParams({
      format: "json",
      search: "no-such-output",
      rating: "bad",
      ref: "var-missing",
      archived: "true",
    });
    const withoutApply = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?${query}`
    );
    expect(withoutApply.status, withoutApply.text).toBe(200);
    expect(JSON.parse(withoutApply.text).completions.map((row: any) => row.id).sort()).toEqual(
      Object.values(rows).sort()
    );
    query.set("apply", "1");
    const withApply = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?${query}`
    );
    expect(withApply.status, withApply.text).toBe(200);
    expect(JSON.parse(withApply.text).completions).toHaveLength(0);
  });

  it("[C28] with apply the search query keeps outputs containing the text ignoring case", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&search=alpha`
    );
    expect(file.status, file.text).toBe(200);
    expect(JSON.parse(file.text).completions.map((row: any) => row.id)).toEqual([rows.alpha]);
    const archived = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&search=ALPHA&archived=true`
    );
    expect(archived.status, archived.text).toBe(200);
    expect(JSON.parse(archived.text).completions.map((row: any) => row.id)).toEqual([rows.beta]);
  });

  it("[C29] with apply the rating query keeps the completions with one of the given grades", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&rating=bad&rating=neutral`
    );
    expect(file.status, file.text).toBe(200);
    expect(JSON.parse(file.text).completions.map((row: any) => row.id).sort()).toEqual(
      [rows.gamma, rows.delta].sort()
    );
  });

  it("[C30] with apply the ref query keeps the completions whose refs hold that variant or item", async () => {
    const byVariant = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&ref=var-a`
    );
    expect(byVariant.status, byVariant.text).toBe(200);
    expect(JSON.parse(byVariant.text).completions.map((row: any) => row.id).sort()).toEqual(
      [rows.alpha, rows.gamma].sort()
    );
    const byItem = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&ref=item-a`
    );
    expect(byItem.status, byItem.text).toBe(200);
    expect(JSON.parse(byItem.text).completions.map((row: any) => row.id)).toEqual([rows.alpha]);
  });

  it("[C31] with apply the archived query selects archived or unarchived completions", async () => {
    const archived = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&archived=true`
    );
    expect(archived.status, archived.text).toBe(200);
    expect(JSON.parse(archived.text).completions.map((row: any) => row.id)).toEqual([rows.beta]);
    const active = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&apply=1&archived=false`
    );
    expect(active.status, active.text).toBe(200);
    expect(JSON.parse(active.text).completions.map((row: any) => row.id).sort()).toEqual(
      [rows.alpha, rows.gamma, rows.delta].sort()
    );
  });

  it("[C32] Include info adds the completion info columns and its absence omits them", async () => {
    const withInfo = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&info=1&apply=1&search=Alpha+answer`
    );
    expect(withInfo.status, withInfo.text).toBe(200);
    const lines = withInfo.text.split("\n");
    expect(lines[0]).toBe(
      "id,createdAt,model,provider,durationMs,inputTokens,outputTokens,cost,currency,output"
    );
    const row = lines[1].split(",");
    expect(row[0]).toBe(rows.alpha);
    expect(row[2]).toBe("mock-model");
    expect(row[3]).toBe("mock");
    expect(row[4]).toBe("120");
    expect(row[5]).toBe("100");
    expect(row[6]).toBe("20");
    expect(row[7]).toBe("0.5");
    expect(row[8]).toBe("USD");
    expect(row[9]).toBe("Alpha answer");
    const withoutInfo = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&apply=1`
    );
    expect(withoutInfo.status, withoutInfo.text).toBe(200);
    expect(withoutInfo.text.split("\n")[0]).toBe("output");
  });

  it("[C33] Include ratings adds the rating column and its absence omits it", async () => {
    const withRatings = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&ratings=1`
    );
    expect(withRatings.status, withRatings.text).toBe(200);
    const lines = withRatings.text.split("\n");
    expect(lines[0]).toBe("rating,output");
    const grades = lines.slice(1).map((line) => line.split(",")[0]);
    expect(grades.sort()).toEqual(["bad", "good", "great", "neutral"]);
    const withoutRatings = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv`
    );
    expect(withoutRatings.status, withoutRatings.text).toBe(200);
    expect(withoutRatings.text.split("\n")[0]).toBe("output");
  });

  it("[C34] Include model settings adds the frozen parameters and its absence omits them", async () => {
    const withSettings = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&settings=1&apply=1&search=Alpha+answer`
    );
    expect(withSettings.status, withSettings.text).toBe(200);
    const lines = withSettings.text.split("\n");
    expect(lines[0]).toBe("params,output");
    expect(lines[1]).toContain('"{""temperature"":0.2}"');
    const withoutSettings = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv`
    );
    expect(withoutSettings.status, withoutSettings.text).toBe(200);
    expect(withoutSettings.text.split("\n")[0]).toBe("output");
  });

  it("[C35] Include prompts adds the frozen sent system and user text and its absence omits it", async () => {
    const withPrompts = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&prompts=1&apply=1&search=Alpha+answer`
    );
    expect(withPrompts.status, withPrompts.text).toBe(200);
    const lines = withPrompts.text.split("\n");
    expect(lines[0]).toBe("system,user,output");
    expect(lines[1]).toBe("SysA,UsrA,Alpha answer");
    const withoutPrompts = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv`
    );
    expect(withoutPrompts.status, withoutPrompts.text).toBe(200);
    expect(withoutPrompts.text.split("\n")[0]).toBe("output");
  });

  it("[C36] completionId exports exactly that completion; unknown or another prompt answers 404", async () => {
    const file = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&completionId=${rows.gamma}&ratings=1&settings=1&prompts=1&info=1`
    );
    expect(file.status, file.text).toBe(200);
    const body = JSON.parse(file.text);
    expect(body.completions).toHaveLength(1);
    expect(body.completions[0].id).toBe(rows.gamma);
    expect(body.completions[0].rating).toBe("bad");
    const unknown = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=json&completionId=missing-${randomUUID()}`
    );
    expect(unknown.status, unknown.text).toBe(404);
    const otherPrompt = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions/export?format=json&completionId=${rows.alpha}`
    );
    expect(otherPrompt.status, otherPrompt.text).toBe(404);
  });

  it("[C37] completions export answers 200 for 10000 selected and 413 asking to filter for 10001", async () => {
    const largeProject = await newNamedProject("Large export");
    const large = await createPrompt(baseUrl, largeProject, "Large");
    const studio = await libService<any>("harness-prompt-studio");
    const base = Date.now() - 1_000_000;
    for (let index = 0; index < 10001; index += 1) {
      await studio.createCompletion(
        new PromptStudioCompletion({
          id: `completion-large-${index}`,
          projectId: largeProject,
          promptId: large.id,
          status: "done",
          provider: "mock",
          model: "mock-model",
          params: {},
          sent: [],
          hash: `hash-large-${index}`,
          fragments: [],
          variables: [],
          refs: "",
          output: `row ${index}`,
          priceKnown: false,
          ...(index < 10000 ? { rating: "great" as any } : {}),
          evaluations: [],
          createdAt: base + index,
          updatedAt: base + index,
        })
      );
    }
    const tooLarge = await download(
      `/prompt-studio/prompts/${large.id}/completions/export?format=csv`
    );
    expect(tooLarge.status, tooLarge.text).toBe(413);
    expect(tooLarge.text).toMatch(/filter/i);
    expect(tooLarge.headers.get("content-disposition")).toBeNull();
    const selected = await download(
      `/prompt-studio/prompts/${large.id}/completions/export?format=csv&apply=1&rating=great`
    );
    expect(selected.status, selected.text.slice(0, 200)).toBe(200);
    expect(selected.text.split("\n")).toHaveLength(10001);
  });

  it("[C38] completions export answers 400 for a bad format or filter value", async () => {
    const cases = [
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export`,
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=txt`,
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&apply=1&rating=awful`,
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&archived=maybe`,
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv&apply=maybe`,
    ];
    for (const path of cases) {
      const response = await api(baseUrl, "GET", path);
      expect(response.status, path).toBe(400);
    }
  });

  it("[C39] completions export answers 404 for an unknown prompt id", async () => {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/unknown-${randomUUID()}/completions/export?format=csv`
    );
    expect(response.status, response.text).toBe(404);
  });

  it("[C40] xlsx completions export answers 501 when fflate cannot be loaded", async () => {
    const service = await libService<any>("harness-prompt-studio-export");
    const original = service.archiveWriter;
    service.archiveWriter = async () => {
      throw new Error("Cannot find package 'fflate'");
    };
    try {
      const xlsx = await download(
        `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=xlsx`
      );
      expect(xlsx.status, xlsx.text).toBe(501);
      const csv = await download(
        `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=csv`
      );
      expect(csv.status, csv.text).toBe(200);
    } finally {
      service.archiveWriter = original;
    }
  });

  it("[C42] completions export Content-Disposition names the file with safe prompt name and date", async () => {
    for (const format of ["csv", "json"]) {
      const file = await download(
        `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=${format}`
      );
      expect(file.status, file.text).toBe(200);
      expect(file.headers.get("content-disposition")).toBe(
        `attachment; filename="Grade--prompt-2-completions-${localDay()}.${format}"`
      );
    }
    const xlsx = await download(
      `/prompt-studio/prompts/${completionsPrompt.id}/completions/export?format=xlsx`
    );
    expect(xlsx.status, xlsx.text).toBe(200);
    expect(xlsx.headers.get("content-disposition")).toBe(
      `attachment; filename="Grade--prompt-2-completions-${localDay()}.xlsx"`
    );
  });
});
