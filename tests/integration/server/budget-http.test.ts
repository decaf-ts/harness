import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { putJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-budget-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-budget-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__AUTH__TOKEN;
delete process.env.HARNESS__AI__COST;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface BudgetProviderUsage {
  provider: string;
  cap: number | null;
  spent: number;
  currency: string;
  usageRatio: number | null;
  state: string;
}

interface BudgetView {
  scope: string;
  projectId: string | null;
  limit: number;
  daily: number | null;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  spent: number;
  spentToday: number;
  spentCurrency: string;
  warningAt: number;
  hardStopAt: number;
  usageRatio: number;
  state: string;
  dailyState: string;
  month: string;
  callsWithoutPrice: number;
  uncounted: { currency: string; amount: number }[];
  providerUsage: BudgetProviderUsage[];
  updatedAt: string | null;
}

interface CostTotalsView {
  totalCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
}

interface CostRowLike {
  projectId?: string;
  provider: string;
  totalCost: number;
  currency: string;
}

interface CostServiceLike {
  record(input: Record<string, any>): unknown;
  rows(): CostRowLike[];
  totals(): CostTotalsView;
  clear(): void;
}

function providerUsage(
  view: BudgetView,
  provider: string
): BudgetProviderUsage {
  const found = view.providerUsage.find((entry) => entry.provider === provider);
  if (!found) throw new Error(`provider "${provider}" missing from providerUsage`);
  return found;
}

describe("harness server integration: /ai/budget REST surface", () => {
  const reporter = installReporter("integration-server-budget-http");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3893-budget-http" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - GET /ai/budget returns the default company view when nothing is persisted",
    async () => {
      const report = newReport();
      const response = await request<BudgetView>(`${baseUrl}/ai/budget`);

      report.assertToBe(200, response.status, "status");
      report.assertToBe("company", response.body.scope, "scope");
      report.assertToBe(null, response.body.projectId, "projectId");
      report.assertToBe(0, response.body.limit, "limit");
      report.assertToBe("USD", response.body.currency, "currency");
      report.assertToBe(0.8, response.body.warningThreshold, "warningThreshold");
      report.assertToBe(1, response.body.hardStopThreshold, "hardStopThreshold");
      report.assertToEqual({}, response.body.providerCaps, "providerCaps");
      report.assertToBe(0, response.body.spent, "spent");
      report.assertToBe("USD", response.body.spentCurrency, "spentCurrency");
      report.assertToBe(0, response.body.warningAt, "warningAt");
      report.assertToBe(0, response.body.hardStopAt, "hardStopAt");
      report.assertToBe(0, response.body.usageRatio, "usageRatio");
      report.assertToBe("unset", response.body.state, "state");
      report.assertToEqual([], response.body.providerUsage, "providerUsage");
      report.assertToBe(null, response.body.updatedAt, "updatedAt");

      await submitReport(reporter, report, {
        status: response.status,
        data: response.body,
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - PUT /ai/budget persists the company layer and GET reflects it",
    async () => {
      const report = newReport();
      const put = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        limit: 120,
        currency: "eur",
        warningThreshold: 0.5,
        hardStopThreshold: 0.9,
        providerCaps: { alpha: 30, beta: 0 },
      });

      report.assertToBe(200, put.status, "PUT status");
      report.assertToBe("company", put.body.scope, "PUT scope");
      report.assertToBe(120, put.body.limit, "PUT limit");
      report.assertToBe("EUR", put.body.currency, "currency normalized uppercase");
      report.assertToBe(0.5, put.body.warningThreshold, "warningThreshold");
      report.assertToBe(0.9, put.body.hardStopThreshold, "hardStopThreshold");
      report.assertToEqual(
        { alpha: 30, beta: 0 },
        put.body.providerCaps,
        "providerCaps echoed"
      );
      report.assertToBe(60, put.body.warningAt, "warningAt derived");
      report.assertToBe(108, put.body.hardStopAt, "hardStopAt derived");
      report.assertToBe("string", typeof put.body.updatedAt, "updatedAt stamped");

      const get = await request<BudgetView>(`${baseUrl}/ai/budget`);
      report.assertToBe(200, get.status, "GET status");
      report.assertToBe(120, get.body.limit, "GET limit persisted");
      report.assertToBe("EUR", get.body.currency, "GET currency persisted");
      report.assertToEqual(
        { alpha: 30, beta: 0 },
        get.body.providerCaps,
        "GET providerCaps persisted"
      );

      await submitReport(reporter, report, {
        status: put.status,
        data: { put: put.body, get: get.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - project scope round-trips through projectId and scopeId and leaves company untouched",
    async () => {
      const report = newReport();
      const before = await request<BudgetView>(`${baseUrl}/ai/budget`);

      const put = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-alpha",
        limit: 50,
        currency: "gbp",
        warningThreshold: 0.4,
        hardStopThreshold: 0.75,
        providerCaps: { alpha: 10 },
      });
      report.assertToBe(200, put.status, "project PUT status");
      report.assertToBe("project", put.body.scope, "project scope");
      report.assertToBe("proj-alpha", put.body.projectId, "projectId echo");
      report.assertToBe(50, put.body.limit, "project limit");
      report.assertToBe("GBP", put.body.currency, "project currency normalized");

      const byProjectId = await request<BudgetView>(
        `${baseUrl}/ai/budget?scope=project&projectId=proj-alpha`
      );
      report.assertToBe(200, byProjectId.status, "project GET status");
      report.assertToBe("project", byProjectId.body.scope, "GET project scope");
      report.assertToBe(50, byProjectId.body.limit, "GET project limit persisted");
      report.assertToBe(
        "GBP",
        byProjectId.body.currency,
        "GET project currency persisted"
      );
      report.assertToEqual(
        { alpha: 10 },
        byProjectId.body.providerCaps,
        "GET project caps persisted"
      );

      const byScopeId = await request<BudgetView>(
        `${baseUrl}/ai/budget?scopeId=proj-alpha`
      );
      report.assertToBe(200, byScopeId.status, "scopeId alias status");
      report.assertToBe("project", byScopeId.body.scope, "scopeId implies project");
      report.assertToBe(50, byScopeId.body.limit, "scopeId alias reads same layer");

      const after = await request<BudgetView>(`${baseUrl}/ai/budget`);
      report.assertToBe(120, after.body.limit, "company limit untouched");
      report.assertToBe("EUR", after.body.currency, "company currency untouched");
      report.assertToEqual(
        { alpha: 30, beta: 0 },
        after.body.providerCaps,
        "company caps untouched"
      );
      report.assertToBe(
        before.body.updatedAt,
        after.body.updatedAt,
        "company updatedAt untouched by project write"
      );

      await submitReport(reporter, report, {
        status: put.status,
        data: { put: put.body, byProjectId: byProjectId.body, company: after.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - invalid scopes and bodies are rejected with 400 without mutating state",
    async () => {
      const report = newReport();
      const before = await request<BudgetView>(`${baseUrl}/ai/budget`);

      const cases: Array<[string, unknown]> = [
        ["unknown scope", { scope: "team", limit: 10, currency: "USD" }],
        ["project without projectId", { scope: "project", limit: 10, currency: "USD" }],
        ["array body", [1, 2]],
        ["null body", null],
        ["zero limit", { limit: 0, currency: "USD" }],
        ["negative limit", { limit: -5, currency: "USD" }],
        ["non-number limit", { limit: "10", currency: "USD" }],
        ["bad currency", { limit: 10, currency: "US" }],
        [
          "warning above hard-stop",
          { limit: 10, currency: "USD", warningThreshold: 0.9, hardStopThreshold: 0.5 },
        ],
        ["negative provider cap", { limit: 10, currency: "USD", providerCaps: { alpha: -1 } }],
        ["array provider caps", { limit: 10, currency: "USD", providerCaps: [1] }],
      ];

      for (const [label, body] of cases) {
        const response = await putJson<Record<string, any>>(
          `${baseUrl}/ai/budget`,
          body
        );
        report.assertToBe(400, response.status, `${label} status`);
        report.assertToBe(400, response.body.status, `${label} envelope status`);
        report.assertToBeDefined(response.body.error, `${label} error`);
        report.assertToBe("string", typeof response.body.error, `${label} error text`);
      }

      const after = await request<BudgetView>(`${baseUrl}/ai/budget`);
      report.assertToBe(120, after.body.limit, "company limit unchanged");
      report.assertToEqual(
        before.body.providerCaps,
        after.body.providerCaps,
        "company caps unchanged"
      );
      report.assertToBe(
        before.body.updatedAt,
        after.body.updatedAt,
        "company updatedAt unchanged"
      );

      await submitReport(reporter, report, {
        status: 400,
        data: { before: before.body, after: after.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - spend counts only the currency of the limit and names the others",
    async () => {
      const report = newReport();
      const cost = await libService<CostServiceLike>("harness-cost");
      cost.clear();

      const usd = (amount: number) => ({
        inputPerMillion: amount,
        outputPerMillion: 0,
        currency: "USD",
      });
      const usage = { inputTokens: 1_000_000, outputTokens: 0 };

      cost.record({
        provider: "alpha",
        model: "alpha-model",
        projectId: "proj-alpha",
        usage,
        pricing: usd(2),
      });
      cost.record({
        provider: "beta",
        model: "beta-model",
        projectId: "proj-beta",
        usage,
        pricing: usd(3),
      });
      cost.record({
        provider: "gamma",
        model: "gamma-model",
        projectId: "proj-alpha",
        usage,
        pricing: usd(1),
      });

      const totals = cost.totals();
      report.assertToBe(6, totals.totalCost, "recorded cost total");

      const company = await request<BudgetView>(`${baseUrl}/ai/budget`);
      report.assertToBe(200, company.status, "company budget status");
      report.assertToBe(
        0,
        company.body.spent,
        "USD calls do not count in an EUR limit"
      );
      report.assertToBe("EUR", company.body.spentCurrency, "limit currency");
      report.assertToEqual(
        [{ currency: "USD", amount: 6 }],
        company.body.uncounted,
        "USD amount named, not added"
      );
      report.assertToBe(0, company.body.callsWithoutPrice, "no unknown price");
      report.assertToBe(0, company.body.usageRatio, "company usage ratio");
      report.assertToBe("ok", company.body.state, "company state ok");
      report.assertToEqual(
        ["alpha", "beta", "gamma"],
        company.body.providerUsage.map((entry) => entry.provider),
        "providerUsage grouped across rows"
      );

      const alpha = providerUsage(company.body, "alpha");
      report.assertToBe(30, alpha.cap, "alpha cap echoed");
      report.assertToBe(0, alpha.spent, "alpha spend in the limit currency");
      report.assertToBe("ok", alpha.state, "alpha state ok");

      const beta = providerUsage(company.body, "beta");
      report.assertToBe(0, beta.cap, "beta zero cap echoed");
      report.assertToBe(0, beta.spent, "beta spend in the limit currency");
      report.assertToBe("ok", beta.state, "zero cap with no spend is ok");

      const gamma = providerUsage(company.body, "gamma");
      report.assertToBe(null, gamma.cap, "uncapped provider has null cap");
      report.assertToBe(0, gamma.spent, "gamma spend in the limit currency");
      report.assertToBe("unset", gamma.state, "uncapped provider state unset");

      const project = await request<BudgetView>(
        `${baseUrl}/ai/budget?scope=project&projectId=proj-alpha`
      );
      report.assertToBe(200, project.status, "project budget status");
      report.assertToBe(
        0,
        project.body.spent,
        "project spend in the limit currency"
      );
      report.assertToEqual(
        [{ currency: "USD", amount: 3 }],
        project.body.uncounted,
        "project other currency named"
      );
      report.assertToEqual(
        ["alpha", "gamma"],
        project.body.providerUsage.map((entry) => entry.provider),
        "project providerUsage only covers its rows"
      );

      const costTotals = await request<CostTotalsView>(
        `${baseUrl}/ai/cost/totals`
      );
      report.assertToBe(200, costTotals.status, "cost totals status");
      report.assertToBe(6, costTotals.body.totalCost, "cost totals unchanged");
      report.assertToBe(3, costTotals.body.calls, "cost totals call count unchanged");

      await submitReport(reporter, report, {
        status: company.status,
        data: { company: company.body, project: project.body, costTotals: costTotals.body },
      });
    }
  );

  void itReportsOnFailure(
    "limit null is stored as none, and an absent one is still 400 when nothing else changes",
    async () => {
      const report = newReport();
      const set = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-clear",
        limit: 10,
        currency: "USD",
      });
      report.assertToBe(200, set.status, "set limit");
      const cleared = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-clear",
        limit: null,
        currency: "USD",
      });
      report.assertToBe(200, cleared.status, "null limit accepted");
      report.assertToBe(0, cleared.body.limit, "null stored as none");
      report.assertToBe("unset", cleared.body.state, "state unset");
      const absent = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-clear",
        currency: "USD",
      });
      report.assertToBe(400, absent.status, "absent limit alone refused");
      const absentCurrency = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-clear",
        limit: 5,
      });
      report.assertToBe(400, absentCurrency.status, "absent currency alone refused");
      const after = await request<BudgetView>(
        `${baseUrl}/ai/budget?scope=project&projectId=proj-clear`
      );
      report.assertToBe(0, after.body.limit, "limit stayed none");
      await submitReport(reporter, report, { status: cleared.status, data: cleared.body });
    }
  );

  void itReportsOnFailure(
    "a request with only a daily limit keeps the limit and the currency",
    async () => {
      const report = newReport();
      const set = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-daily",
        limit: 40,
        currency: "cad",
      });
      report.assertToBe(200, set.status, "set limit and currency");
      const daily = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-daily",
        daily: 5,
      });
      report.assertToBe(200, daily.status, "daily accepted alone");
      report.assertToBe(40, daily.body.limit, "limit kept");
      report.assertToBe("CAD", daily.body.currency, "currency kept");
      report.assertToBe(5, daily.body.daily, "daily stored");
      const removed = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-daily",
        daily: null,
      });
      report.assertToBe(200, removed.status, "daily null accepted");
      report.assertToBe(null, removed.body.daily, "daily taken out");
      report.assertToBe(40, removed.body.limit, "limit still kept");
      const invalid = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-daily",
        daily: 0,
      });
      report.assertToBe(400, invalid.status, "daily zero refused");
      await submitReport(reporter, report, { status: daily.status, data: daily.body });
    }
  );
});
