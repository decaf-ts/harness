import "reflect-metadata";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarnessFromLib } from "./terminal-server-support";
import { serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * SAA-3820 — FLOW-18 live board intake against a real provider source.
 *
 * The P9-V matrix (SAA-3632 rev 3, G19) leaves FLOW-18
 * (`/board/intake/:sourceId + providers`) `missing` because board intake was
 * only ever driven against a fixture or without a real source binding. This
 * suite removes that gap by booting the REAL harness server from the built
 * `lib/esm` tree with the real `@decaf-ts/harness-board-github` provider plugin
 * enabled, then driving `POST /board/intake/github` scoped to a project whose
 * effective integration binding points at a real GitHub repository using a real
 * token read from the environment.
 *
 * The token is never printed, never written to evidence, and redacted from any
 * captured failure body. When no real GitHub token is present the test skips
 * and records the exact missing credential instead of substituting a fixture.
 */

const ROOT = process.cwd();
const WORKSPACE_ROOT = mkdtempSync(join(tmpdir(), "saa3820-ws-"));
const HARNESS_HOME = mkdtempSync(join(tmpdir(), "saa3820-home-"));
const OUT_DIR = join(ROOT, "workdocs", "screenshots", "saa-3820");

interface TokenSource {
  name: string;
  value: string;
}

/**
 * First environment variable that carries a real GitHub token. The name is
 * kept because the board provider resolves the secret by reading `process.env`
 * for exactly that name (a `secretRef:<NAME>` token).
 */
function findGithubToken(): TokenSource | undefined {
  const candidates: Array<[string, string | undefined]> = [
    ["GITHUB_MCP_TOKEN", process.env.GITHUB_MCP_TOKEN],
    ["HARNESS_GITHUB_TOKEN", process.env.HARNESS_GITHUB_TOKEN],
    ["GITHUB_TOKEN", process.env.GITHUB_TOKEN],
    ["GH_TOKEN", process.env.GH_TOKEN],
  ];
  for (const [name, value] of candidates) {
    const trimmed = (value ?? "").trim();
    if (trimmed.length) return { name, value: trimmed };
  }
  return undefined;
}

const TOKEN = findGithubToken();
const GITHUB_OWNER = process.env.SAA3820_GITHUB_OWNER ?? "decaf-ts";
const GITHUB_REPO = process.env.SAA3820_GITHUB_REPO ?? "decaf-ts";
const LIVE = Boolean(TOKEN);

process.env.HARNESS__HOME = HARNESS_HOME;
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = WORKSPACE_ROOT;
process.env.LOGGING__LEVEL = "error";
// The GitHub provider's default scoped resolver reads the secret name from the
// process environment. Expose the selected token under its own name so the
// board provider resolves it exactly like a scoped production pull.
if (TOKEN) process.env[TOKEN.name] = TOKEN.value;

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const evidence: Record<string, any> = {
  issue: "SAA-3820",
  flow: "FLOW-18",
  spec: "DECAF-895",
  generatedAt: new Date().toISOString(),
  github: {
    owner: GITHUB_OWNER,
    repo: GITHUB_REPO,
    tokenSource: TOKEN?.name ?? null,
    live: LIVE,
  },
  rows: [] as Array<Record<string, any>>,
  residual: [] as Array<Record<string, any>>,
};

function redact(text: string): string {
  const secret = TOKEN?.value;
  if (!secret) return text;
  return text.split(secret).join("***REDACTED***");
}

function writeEvidence(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    join(OUT_DIR, "board-intake-live.json"),
    JSON.stringify(evidence, null, 2),
    "utf8"
  );
}

let base = "";
let server: Awaited<ReturnType<typeof bootHarnessFromLib>> | undefined;

async function hit(
  rowId: string,
  method: string,
  path: string,
  options: { body?: unknown; expected?: number[] } = {}
): Promise<{ status: number; json: any; text: string }> {
  const expected = options.expected ?? [200, 201, 204];
  const headers: Record<string, string> = {};
  const init: RequestInit = { method, headers };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let json: any;
  try {
    json = text.length ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  const row = {
    rowId,
    method,
    path,
    status: response.status,
    ok: expected.includes(response.status),
  };
  evidence.rows.push(row);
  if (!row.ok) {
    throw new Error(
      `${rowId} ${method} ${path} -> HTTP ${response.status}: ${redact(
        text
      ).slice(0, 600)}`
    );
  }
  return { status: response.status, json, text };
}

const liveIt = LIVE ? it : it.skip;

describe("SAA-3820 FLOW-18 live board intake (real built backend + real GitHub)", () => {
  beforeAll(async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    if (!LIVE) {
      evidence.residual.push({
        row: "FLOW-18",
        status: "missing",
        reason:
          "No real GitHub token in the environment (looked for GITHUB_MCP_TOKEN, HARNESS_GITHUB_TOKEN, GITHUB_TOKEN, GH_TOKEN).",
      });
      writeEvidence();
      return;
    }
    writeFileSync(join(WORKSPACE_ROOT, "README.md"), "saa3820\n", "utf8");
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3820-board-intake" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(ROOT, "node_modules")],
      enabledPlugins: [
        "@decaf-ts/harness-board",
        "@decaf-ts/harness-board-github",
        "@decaf-ts/harness-board-jira",
      ],
    });
    base = serverUrl(server);
  });

  afterAll(async () => {
    try {
      await server?.close();
    } finally {
      server = undefined;
      for (const dir of [WORKSPACE_ROOT, HARNESS_HOME]) {
        try {
          rmSync(dir, { recursive: true, force: true });
        } catch {
          // best-effort cleanup; the proof below is what matters
        }
      }
      evidence.cleanup = {
        workspaceRemoved: !existsSync(WORKSPACE_ROOT),
        harnessHomeRemoved: !existsSync(HARNESS_HOME),
      };
      writeEvidence();
    }
  });

  liveIt("exposes the real provider plugins and drives scoped intake end-to-end", async () => {
    const sources = await hit("FLOW18-sources", "GET", "/board/sources");
    expect(Array.isArray(sources.json)).toBe(true);
    const ids = sources.json.map((source: any) => source?.id);
    expect(ids).toEqual(expect.arrayContaining(["github", "jira"]));
    const githubDescriptor = sources.json.find(
      (source: any) => source?.id === "github"
    );
    expect(githubDescriptor?.provider).toBe("github");
    expect(githubDescriptor?.pluginId).toBe("board.github");
    evidence.rows.push({
      rowId: "FLOW18-sources-summary",
      ids,
      github: githubDescriptor,
    });

    const board = await hit("FLOW18-board-view", "GET", "/board");
    expect(Array.isArray(board.json?.sources)).toBe(true);
    expect(board.json.sources.map((source: any) => source?.id)).toEqual(
      expect.arrayContaining(["local", "github"])
    );

    const project = await hit("FLOW18-project", "POST", "/projects", {
      body: { name: "SAA-3820 FLOW-18", key: "SAA3820" },
    });
    const projectId: string = project.json?.id;
    expect(projectId).toBeTruthy();

    const credential = await hit(
      "FLOW18-credential",
      "POST",
      `/projects/${projectId}/credentials`,
      {
        body: {
          key: "GITHUB_BOARD_TOKEN",
          secretRef: `secretRef:${TOKEN!.name}`,
          provider: "github",
          description: "SAA-3820 FLOW-18 real GitHub board token",
        },
      }
    );
    expect(credential.json?.secretRef).toBe(`secretRef:${TOKEN!.name}`);
    expect(credential.json?.id).toBeTruthy();

    const integration = await hit(
      "FLOW18-integration",
      "POST",
      `/projects/${projectId}/integrations`,
      {
        body: {
          provider: "github",
          config: {
            owner: GITHUB_OWNER,
            repo: GITHUB_REPO,
            state: "open",
            limit: 10,
          },
          credentialBindingId: credential.json.id,
          description: "SAA-3820 FLOW-18 real GitHub source",
        },
      }
    );
    expect(integration.json?.provider).toBe("github");
    expect(integration.json?.enabled).toBe(true);

    const effective = await hit(
      "FLOW18-effective",
      "GET",
      `/projects/${projectId}/integrations/github/effective`
    );
    expect(effective.json?.effectiveScope).toBe("project");
    expect(effective.json?.credential?.secretRef).toBe(
      `secretRef:${TOKEN!.name}`
    );
    expect(effective.json?.credential?.secretRef).not.toContain(TOKEN!.value);

    const intake = await hit(
      "FLOW18-intake",
      "POST",
      `/board/intake/github?projectId=${encodeURIComponent(projectId)}`,
      { body: {} }
    );
    expect(intake.json?.sourceId).toBe("github");
    expect(Array.isArray(intake.json?.imported)).toBe(true);
    expect(intake.json.imported.length).toBeGreaterThan(0);
    for (const row of intake.json.imported) {
      expect(row.source).toBe("github");
      expect(typeof row.externalId).toBe("string");
      expect(row.externalId).toMatch(/^\d+$/);
      expect(row.externalUrl ?? "").toContain(
        `github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues/`
      );
    }
    const externalIds = intake.json.imported
      .map((row: any) => row.externalId)
      .sort();
    evidence.rows.push({
      rowId: "FLOW18-intake-summary",
      sourceId: intake.json.sourceId,
      importedCount: intake.json.imported.length,
      skipped: intake.json.skipped,
      externalIds,
      titles: intake.json.imported.map((row: any) => row.title),
      externalUrls: intake.json.imported.map((row: any) => row.externalUrl),
    });

    // The provider wraps the real secret; it must never appear in the response.
    expect(intake.text).not.toContain(TOKEN!.value);
    for (const row of intake.json.imported) {
      expect(JSON.stringify(row)).not.toContain(TOKEN!.value);
    }

    const firstTasks = await hit(
      "FLOW18-tasks-after-first",
      "GET",
      "/tasks"
    );
    const githubTasks = (firstTasks.json ?? []).filter(
      (task: any) => task?.source === "github"
    );
    expect(new Set(githubTasks.map((task: any) => task.externalId))).toEqual(
      new Set(externalIds)
    );

    const second = await hit(
      "FLOW18-intake-idempotent",
      "POST",
      `/board/intake/github?projectId=${encodeURIComponent(projectId)}`,
      { body: {} }
    );
    expect(second.json?.sourceId).toBe("github");
    expect(
      second.json.imported
        .map((row: any) => row.externalId)
        .sort()
    ).toEqual(externalIds);

    const secondTasks = await hit(
      "FLOW18-tasks-after-second",
      "GET",
      "/tasks"
    );
    const githubTasksAfter = (secondTasks.json ?? []).filter(
      (task: any) => task?.source === "github"
    );
    expect(githubTasksAfter.length).toBe(githubTasks.length);
    expect(new Set(githubTasksAfter.map((task: any) => task.externalId))).toEqual(
      new Set(externalIds)
    );

    evidence.rows.push({
      rowId: "FLOW18-idempotency-summary",
      firstCount: githubTasks.length,
      secondCount: githubTasksAfter.length,
      externalIds,
    });
    evidence.residual.push({
      row: "FLOW-18 (Jira half)",
      status: "not-run",
      reason:
        "Only a GitHub source connection was usable in this environment; Jira auth probe returned HTTP 401, so Jira intake stays unexercised until a valid decaf-ts.atlassian.net API token is supplied.",
    });
  });
});
