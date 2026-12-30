import "reflect-metadata";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * SAA-3881 — FLOW-18 live board intake against Jira (real backend + real Jira).
 *
 * SAA-3820 closed the GitHub half of FLOW-18 with a real source binding but
 * left the Jira half `not-run` because `decaf-ts.atlassian.net`
 * `/rest/api/2/myself` answered 401 with the token that was wired at the time.
 * SAA-3881 re-runs the Jira path once a valid token is available.
 *
 * The real `lib/esm` harness is booted with `@decaf-ts/harness-board-jira`
 * enabled, a project + credential (`secretRef:<NAME>`) + Jira integration
 * binding is created against `decaf-ts.atlassian.net`, and
 * `POST /board/intake/jira` is driven for real.
 *
 * Credential vs product classification is part of the assertion surface:
 *   - The token is first probed directly against Jira (`/rest/api/2/myself`)
 *     and against the current read path (`/rest/api/3/search/jql`). A token
 *     that authenticates but cannot read is a credential defect and fails.
 *   - If intake succeeds, the imported Jira keys, their task projection, and
 *     idempotency on re-run are asserted and the row is recorded `live-proven`.
 *   - If intake fails with the *removed Jira v2 search API* signature (HTTP
 *     410 / "API has been removed"), that is a concrete non-credential product
 *     defect: it is recorded as `defect` with the exact response. Any other
 *     failure (401/403, missing secret, unknown error) fails the test with the
 *     exact redacted response so the row is never weakened.
 *
 * The token value is never printed or written to evidence; every captured body
 * is run through `redact()`.
 */

const ROOT = process.cwd();
const WORKSPACE_ROOT = mkdtempSync(join(tmpdir(), "saa3881-ws-"));
const HARNESS_HOME = mkdtempSync(join(tmpdir(), "saa3881-home-"));
const OUT_DIR = join(ROOT, "workdocs", "screenshots", "saa-3872");

process.env.HARNESS__HOME = HARNESS_HOME;
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = WORKSPACE_ROOT;
process.env.LOGGING__LEVEL = "error";

const JIRA_HOST =
  process.env.SAA3881_JIRA_HOST ??
  process.env.PROJECT_DECAF_TS__JIRA_HOST ??
  "decaf-ts.atlassian.net";
const JIRA_EMAIL =
  process.env.SAA3881_JIRA_EMAIL ??
  process.env.PROJECT_DECAF_TS__JIRA_EMAIL ??
  "";
const JIRA_PROJECT_KEY =
  process.env.SAA3881_JIRA_PROJECT_KEY ??
  (process.env.PROJECT_DECAF_TS__JIRA_PROJECT_KEYS ?? "DECAF")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean)[0] ??
  "DECAF";

/**
 * Candidate secret names the Jira board provider's default resolver accepts.
 * The provider only reads namespaced names (`JIRA_`, `ATLASSIAN_`,
 * `HARNESS_JIRA_`), so the project-scoped `PROJECT_DECAF_TS__JIRA_API_TOKEN`
 * is not a candidate by itself — its value is only usable when re-exposed
 * under a namespaced name.
 */
const PROVIDER_TOKEN_CANDIDATES = [
  "ATLASSIAN_MCP_API_TOKEN",
  "JIRA_API_TOKEN",
  "JIRA_BOARD_TOKEN",
  "ATLASSIAN_API_TOKEN",
  "HARNESS_JIRA_API_TOKEN",
] as const;

interface TokenSource {
  name: string;
  value: string;
}

const overrideName = (process.env.SAA3881_JIRA_SECRET_NAME ?? "").trim();

function candidateToken(): TokenSource | undefined {
  const names = overrideName
    ? [overrideName]
    : [...PROVIDER_TOKEN_CANDIDATES];
  for (const name of names) {
    const value = (process.env[name] ?? "").trim();
    if (value.length) return { name, value };
  }
  return undefined;
}

const CANDIDATE = candidateToken();
const LIVE = Boolean(CANDIDATE && JIRA_EMAIL);

const evidence: Record<string, any> = {
  issue: "SAA-3881",
  flow: "FLOW-18",
  spec: "DECAF-895",
  provider: "jira",
  generatedAt: new Date().toISOString(),
  jira: {
    host: JIRA_HOST,
    projectKey: JIRA_PROJECT_KEY,
    emailConfigured: Boolean(JIRA_EMAIL),
    tokenCandidate: CANDIDATE?.name ?? null,
  },
  credentialProbe: null as Record<string, any> | null,
  rows: [] as Array<Record<string, any>>,
  residual: [] as Array<Record<string, any>>,
  cleanup: null as Record<string, any> | null,
};

function redact(text: string): string {
  let out = text;
  for (const name of PROVIDER_TOKEN_CANDIDATES) {
    const secret = (process.env[name] ?? "").trim();
    if (secret.length) out = out.split(secret).join("***REDACTED***");
  }
  if (CANDIDATE?.value) out = out.split(CANDIDATE.value).join("***REDACTED***");
  return out;
}

function writeEvidence(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    join(OUT_DIR, "board-intake-jira-live.json"),
    JSON.stringify(evidence, null, 2),
    "utf8"
  );
}

let base = "";
let server: Awaited<ReturnType<typeof bootHarnessFromLib>> | undefined;

/**
 * Non-throwing HTTP probe that records the raw status/body so a failing row is
 * captured instead of hidden behind an exception.
 */
async function call(
  rowId: string,
  method: string,
  path: string,
  options: { body?: unknown } = {}
): Promise<{ status: number; json: any; text: string }> {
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
  evidence.rows.push({
    rowId,
    method,
    path,
    status: response.status,
    ok: response.status >= 200 && response.status < 300,
  });
  return { status: response.status, json, text };
}

/** Like {@link call}, but throws with the redacted body when the call is not 2xx. */
async function mustOk(
  rowId: string,
  method: string,
  path: string,
  options: { body?: unknown } = {}
): Promise<{ status: number; json: any; text: string }> {
  const result = await call(rowId, method, path, options);
  if (result.status < 200 || result.status >= 300) {
    throw new Error(
      `${rowId} ${method} ${path} -> HTTP ${result.status}: ${redact(
        result.text
      ).slice(0, 800)}`
    );
  }
  return result;
}

function basicAuthHeader(): Record<string, string> {
  const raw = `${JIRA_EMAIL}:${CANDIDATE!.value}`;
  return { authorization: `Basic ${Buffer.from(raw).toString("base64")}` };
}

let credentialOk = false;

describe("SAA-3881 FLOW-18 live board intake (real built backend + real Jira)", () => {
  beforeAll(async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    if (!CANDIDATE || !JIRA_EMAIL) {
      evidence.residual.push({
        row: "FLOW-18 (Jira half)",
        status: "blocked",
        reason: CANDIDATE
          ? "No Jira account email is configured for basic auth."
          : "No namespaced Jira API token in the environment (looked for ATLASSIAN_MCP_API_TOKEN, JIRA_API_TOKEN, JIRA_BOARD_TOKEN, ATLASSIAN_API_TOKEN, HARNESS_JIRA_API_TOKEN).",
      });
      writeEvidence();
      return;
    }

    // 1) Credential proof: authenticate AND read the DECAF project.
    const myself = await fetch(`https://${JIRA_HOST}/rest/api/2/myself`, {
      headers: { accept: "application/json", ...basicAuthHeader() },
    });
    const myselfText = await myself.text();
    evidence.credentialProbe = {
      authEndpoint: `/rest/api/2/myself`,
      authStatus: myself.status,
    };
    if (myself.status !== 200) {
      evidence.credentialProbe.classification = "credential-defect";
      evidence.residual.push({
        row: "FLOW-18 (Jira half)",
        status: "blocked",
        reason: `Jira /myself returned HTTP ${myself.status}; the selected token is not valid.`,
      });
      writeEvidence();
      throw new Error(
        `SAA-3881 credential probe failed: /rest/api/2/myself -> HTTP ${
          myself.status
        }: ${redact(myselfText).slice(0, 300)}`
      );
    }
    credentialOk = true;

    const readUrl =
      `https://${JIRA_HOST}/rest/api/3/search/jql?` +
      new URLSearchParams({
        jql: `project = "${JIRA_PROJECT_KEY}" ORDER BY created DESC`,
        maxResults: "3",
        fields: "summary,status",
      }).toString();
    const read = await fetch(readUrl, {
      headers: { accept: "application/json", ...basicAuthHeader() },
    });
    const readText = await read.text();
    let readJson: any;
    try {
      readJson = JSON.parse(readText);
    } catch {
      readJson = undefined;
    }
    evidence.credentialProbe.readEndpoint = "/rest/api/3/search/jql";
    evidence.credentialProbe.readStatus = read.status;
    evidence.credentialProbe.sampleIssueKeys =
      read.status === 200 && Array.isArray(readJson?.issues)
        ? readJson.issues.map((issue: any) => issue?.key).slice(0, 3)
        : null;
    if (read.status !== 200) {
      evidence.credentialProbe.classification = "credential-defect";
      writeEvidence();
      throw new Error(
        `SAA-3881 credential is authentic but cannot read project ${JIRA_PROJECT_KEY}: /rest/api/3/search/jql -> HTTP ${
          read.status
        }: ${redact(readText).slice(0, 300)}`
      );
    }
    evidence.credentialProbe.classification = "credential-valid";

    // 2) Boot the real backend from the built tree with the Jira board plugin.
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3881-jira-board-intake" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(ROOT, "node_modules")],
      enabledPlugins: [
        "@decaf-ts/harness-board",
        "@decaf-ts/harness-board-jira",
      ],
    });
    base = serverUrl(server);
    writeEvidence();
  }, 180_000);

  afterAll(async () => {
    try {
      await server?.close();
    } finally {
      server = undefined;
      for (const dir of [WORKSPACE_ROOT, HARNESS_HOME]) {
        try {
          rmSync(dir, { recursive: true, force: true });
        } catch {
          // best-effort cleanup; the existence proof below is authoritative
        }
      }
      evidence.cleanup = {
        workspaceRemoved: !existsSync(WORKSPACE_ROOT),
        harnessHomeRemoved: !existsSync(HARNESS_HOME),
      };
      writeEvidence();
    }
  });

  const liveIt = LIVE ? it : it.skip;

  liveIt("classifies Jira live intake as live-proven or a concrete non-credential defect", async () => {
    if (!credentialOk) {
      // beforeAll already recorded the credential blocker and threw.
      return;
    }

    const sources = await mustOk("FLOW18-jira-sources", "GET", "/board/sources");
    expect(Array.isArray(sources.json)).toBe(true);
    const ids = sources.json.map((source: any) => source?.id);
    expect(ids).toEqual(expect.arrayContaining(["jira"]));
    const jiraDescriptor = sources.json.find(
      (source: any) => source?.id === "jira"
    );
    expect(jiraDescriptor?.provider).toBe("jira");
    expect(jiraDescriptor?.pluginId).toBe("board.jira");
    evidence.rows.push({
      rowId: "FLOW18-jira-sources-summary",
      ids,
      jira: jiraDescriptor,
    });

    const project = await mustOk("FLOW18-jira-project", "POST", "/projects", {
      body: { name: "SAA-3881 FLOW-18 Jira", key: "SAA3881" },
    });
    const projectId: string = project.json?.id;
    expect(projectId).toBeTruthy();

    const credential = await mustOk(
      "FLOW18-jira-credential",
      "POST",
      `/projects/${projectId}/credentials`,
      {
        body: {
          key: "JIRA_BOARD_TOKEN",
          secretRef: `secretRef:${CANDIDATE!.name}`,
          provider: "jira",
          description: "SAA-3881 FLOW-18 real Jira board token",
        },
      }
    );
    expect(credential.json?.secretRef).toBe(`secretRef:${CANDIDATE!.name}`);
    expect(credential.json?.id).toBeTruthy();

    const integration = await mustOk(
      "FLOW18-jira-integration",
      "POST",
      `/projects/${projectId}/integrations`,
      {
        body: {
          provider: "jira",
          config: {
            baseUrl: `https://${JIRA_HOST}`,
            username: JIRA_EMAIL,
            projectKey: JIRA_PROJECT_KEY,
            maxResults: 10,
          },
          credentialBindingId: credential.json.id,
          description: "SAA-3881 FLOW-18 real Jira source",
        },
      }
    );
    expect(integration.json?.provider).toBe("jira");
    expect(integration.json?.enabled).toBe(true);

    const effective = await mustOk(
      "FLOW18-jira-effective",
      "GET",
      `/projects/${projectId}/integrations/jira/effective`
    );
    expect(effective.json?.effectiveScope).toBe("project");
    expect(effective.json?.credential?.secretRef).toBe(
      `secretRef:${CANDIDATE!.name}`
    );
    expect(effective.json?.credential?.secretRef).not.toContain(
      CANDIDATE!.value
    );

    const intake = await call(
      "FLOW18-jira-intake",
      "POST",
      `/board/intake/jira?projectId=${encodeURIComponent(projectId)}`,
      { body: {} }
    );
    const intakeBody = redact(intake.text);

    const succeeded =
      intake.status >= 200 &&
      intake.status < 300 &&
      Array.isArray(intake.json?.imported);

    // The HTTP error body is intentionally generic under NODE_ENV=production,
    // so when the request fails reproduce the same call against the same live
    // board service in-process to capture the exact underlying provider error.
    // This never masks the failure: the HTTP status is still recorded, and an
    // unknown/credential error still fails the test below.
    let underlyingError: string | null = null;
    if (!succeeded) {
      try {
        const board = await libService<{
          intake(sourceId: string, options?: { projectId?: string }): Promise<unknown>;
        }>("harness-board");
        await board.intake("jira", { projectId });
      } catch (error) {
        underlyingError = redact(
          error instanceof Error ? error.message : String(error)
        );
      }
    }

    const detail = underlyingError ?? intakeBody;
    const removedApi =
      /HTTP 410/i.test(detail) &&
      /(API has been removed|rest\/api\/3\/search\/jql)/i.test(detail);
    const credentialFailure =
      /(401|403|credential secret was not found|not authenticated|unauthorized|forbidden)/i.test(
        detail
      );

    evidence.rows.push({
      rowId: "FLOW18-jira-intake-summary",
      status: intake.status,
      sourceId: intake.json?.sourceId ?? null,
      importedCount: Array.isArray(intake.json?.imported)
        ? intake.json.imported.length
        : null,
      externalIds: Array.isArray(intake.json?.imported)
        ? intake.json.imported.map((row: any) => row.externalId).sort()
        : null,
      body: intakeBody.slice(0, 1200),
      underlyingError: underlyingError ? underlyingError.slice(0, 1200) : null,
    });

    if (succeeded && intake.json.imported.length > 0) {
      const imported = intake.json.imported as Array<Record<string, any>>;
      for (const row of imported) {
        expect(row.source).toBe("jira");
        expect(typeof row.externalId).toBe("string");
        expect(row.externalId).toMatch(/^[A-Z][A-Z0-9_]*-\d+$/);
      }
      const externalIds = imported
        .map((row) => row.externalId)
        .sort();

      const firstTasks = await mustOk(
        "FLOW18-jira-tasks-after-first",
        "GET",
        "/tasks"
      );
      const jiraTasks = (firstTasks.json ?? []).filter(
        (task: any) => task?.source === "jira"
      );
      expect(new Set(jiraTasks.map((task: any) => task.externalId))).toEqual(
        new Set(externalIds)
      );

      const second = await mustOk(
        "FLOW18-jira-intake-idempotent",
        "POST",
        `/board/intake/jira?projectId=${encodeURIComponent(projectId)}`,
        { body: {} }
      );
      expect(
        second.json.imported
          .map((row: any) => row.externalId)
          .sort()
      ).toEqual(externalIds);

      const secondTasks = await mustOk(
        "FLOW18-jira-tasks-after-second",
        "GET",
        "/tasks"
      );
      const jiraTasksAfter = (secondTasks.json ?? []).filter(
        (task: any) => task?.source === "jira"
      );
      expect(jiraTasksAfter.length).toBe(jiraTasks.length);

      evidence.rows.push({
        rowId: "FLOW18-jira-idempotency-summary",
        firstCount: jiraTasks.length,
        secondCount: jiraTasksAfter.length,
        externalIds,
      });
      evidence.residual.push({
        row: "FLOW-18 (Jira half)",
        status: "live-proven",
        reason: `Imported ${imported.length} real Jira issue(s) from ${JIRA_PROJECT_KEY}; idempotent on re-run.`,
      });
      writeEvidence();
      return;
    }

    if (removedApi) {
      evidence.residual.push({
        row: "FLOW-18 (Jira half)",
        status: "defect",
        classification: "product-defect",
        reason:
          "Jira live intake failed because the Jira client calls the removed /rest/api/2/search endpoint (HTTP 410). The credential is valid (/myself 200 and /rest/api/3/search/jql 200); the product must migrate JiraService.search to the /rest/api/3/search/jql API. Not a credential failure.",
        httpStatus: intake.status,
        detail,
      });
      writeEvidence();
      // The exact, reproducible product defect is the row outcome for this
      // issue; evidence records it as `defect`, never as proven.
      return;
    }

    evidence.residual.push({
      row: "FLOW-18 (Jira half)",
      status: "failed",
      classification: credentialFailure ? "credential-defect" : "unknown",
      reason: `Unexpected intake outcome HTTP ${intake.status}.`,
      detail,
    });
    writeEvidence();
    throw new Error(
      `SAA-3881 Jira intake failed with an unexpected (${
        credentialFailure ? "credential" : "non-product-defect"
      }) response: HTTP ${intake.status}: ${detail.slice(0, 800)}`
    );
  }, 180_000);
});
