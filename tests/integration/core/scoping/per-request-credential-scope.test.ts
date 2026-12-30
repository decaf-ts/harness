import "reflect-metadata";
import { inspect } from "node:util";
import {
  environmentPerRequestScopedCredentialResolver,
  environmentScopedCredentialResolver,
} from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { DEFAULT_ORGANIZATION_ID } from "../../../../src/backend/core/scoping/models";
import { bootScopingUnit, type ScopingUnit } from "./support";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import { afterEach, beforeEach, describe, vi } from "vitest";

const PROJECT_SECRET = "sk-integration-project-secret";
const WORKSPACE_SECRET = "sk-integration-workspace-secret";
const ORG_SECRET = "sk-integration-organization-secret";
const SECOND_WORKSPACE_SECRET = "sk-integration-second-workspace-secret";

function installReporter(suite: string): TestReporter {
  const reporter = new TestReporter(suite);
  setReporter(reporter);
  return reporter;
}

function newReport(): ReportExpect {
  return new ReportExpect();
}

async function submitReport(
  reporter: TestReporter,
  report: ReportExpect,
  response: Record<string, any> = { status: 200, data: {} }
): Promise<void> {
  const rendered = report.getReport();
  try {
    await reportObjects(reporter, report, response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n${rendered}`, { cause: error });
  }
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function captureConsole(): { messages: string[]; restore: () => void } {
  const messages: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      messages.push(
        args
          .map((entry) =>
            typeof entry === "string"
              ? entry
              : inspect(entry, { depth: 6, breakLength: Infinity })
          )
          .join(" ")
      );
    })
  );
  return {
    messages,
    restore: () => spies.forEach((spy) => spy.mockRestore()),
  };
}

function resolverFor(
  unit: ScopingUnit,
  env: NodeJS.ProcessEnv
): {
  perRequest: ReturnType<
    typeof environmentPerRequestScopedCredentialResolver
  >;
} {
  const fallback = environmentScopedCredentialResolver(
    unit.effective,
    { organizationId: DEFAULT_ORGANIZATION_ID },
    env
  );
  const perRequest = environmentPerRequestScopedCredentialResolver(
    unit.effective,
    fallback,
    { organizationId: DEFAULT_ORGANIZATION_ID },
    env
  );
  return { perRequest };
}

const ENV = {
  ORG_SECRET,
  PROJECT_SECRET,
  WORKSPACE_SECRET,
  SECOND_WORKSPACE_SECRET,
};

describe("per-request LLM credential scope (real RAM scoping services)", () => {
  const reporter = installReporter("integration-per-request-credential-scope");
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-per-request-scope");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  void itReportsOnFailure(
    "selects the project binding, then workspace, then organization for one request scope",
    async () => {
      const { credentials, projects } = unit;
      const workspaceId = await unit.newWorkspace("Alpha");
      const project = await projects.create({
        name: "Project",
        key: "PROJ",
        workspaceId,
      });

      await credentials.create("organization", undefined, {
        key: "LLM_KEY",
        secretRef: "secretRef:ORG_SECRET",
      });
      const workspaceBinding = await credentials.create("workspace", workspaceId, {
        key: "LLM_KEY",
        secretRef: "secretRef:WORKSPACE_SECRET",
      });
      const projectBinding = await credentials.create("project", project.id, {
        key: "LLM_KEY",
        secretRef: "secretRef:PROJECT_SECRET",
      });

      const { perRequest } = resolverFor(unit, ENV);
      const atProject = await perRequest.resolveScoped(
        "Bearer ${credential:LLM_KEY}",
        { projectId: project.id }
      );

      await credentials.delete(projectBinding.id);
      const atWorkspace = await perRequest.resolveScoped(
        "Bearer ${credential:LLM_KEY}",
        { projectId: project.id }
      );

      await credentials.delete(workspaceBinding.id);
      const atOrganization = await perRequest.resolveScoped(
        "Bearer ${credential:LLM_KEY}",
        { projectId: project.id }
      );

      const report = newReport();
      report.assertToBe(
        `Bearer ${PROJECT_SECRET}`,
        atProject,
        "project beats workspace and organization"
      );
      report.assertToBe(
        `Bearer ${WORKSPACE_SECRET}`,
        atWorkspace,
        "workspace inherited from the project next"
      );
      report.assertToBe(
        `Bearer ${ORG_SECRET}`,
        atOrganization,
        "organization last"
      );
      await submitReport(reporter, report, {
        data: { atProject, atWorkspace, atOrganization },
      });
    }
  );

  void itReportsOnFailure(
    "keeps single-organization behavior and falls back for an unknown project",
    async () => {
      await unit.credentials.create("organization", undefined, {
        key: "LLM_KEY",
        secretRef: "secretRef:ORG_SECRET",
      });
      const secondWorkspace = await unit.newWorkspace("Second");
      await unit.credentials.create("workspace", secondWorkspace, {
        key: "LLM_KEY",
        secretRef: "secretRef:SECOND_WORKSPACE_SECRET",
      });
      const { perRequest } = resolverFor(unit, ENV);

      const unscoped = await perRequest.resolve("${credential:LLM_KEY}");
      const unknownProject = await perRequest.resolveScoped(
        "${credential:LLM_KEY}",
        { projectId: "project-does-not-exist" }
      );
      const explicitWorkspace = await perRequest.resolveScoped(
        "${credential:LLM_KEY}",
        { workspaceId: secondWorkspace }
      );

      const report = newReport();
      report.assertToBe(
        ORG_SECRET,
        unscoped,
        "no request scope uses the default-org binding"
      );
      report.assertToBe(
        ORG_SECRET,
        unknownProject,
        "unknown project in the default tenant falls back to the default org"
      );
      report.assertToBe(
        SECOND_WORKSPACE_SECRET,
        explicitWorkspace,
        "an explicit workspace selects that workspace's binding"
      );
      await submitReport(reporter, report, {
        data: { unscoped, unknownProject, explicitWorkspace },
      });
    }
  );

  void itReportsOnFailure(
    "fails closed when a known project has no binding for the key",
    async () => {
      const project = await unit.projects.create({
        name: "Project",
        key: "PROJ",
      });
      const { perRequest } = resolverFor(unit, ENV);

      const error = await rejection(
        perRequest.resolveScoped("${credential:LLM_KEY}", {
          projectId: project.id,
        })
      );

      const report = newReport();
      report.assertToBe(
        "BINDING_NOT_FOUND",
        (error as ScopeError)?.scopeCode,
        "missing binding is reported as BINDING_NOT_FOUND"
      );
      report.assertToBe(
        false,
        String((error as Error)?.message ?? "").includes(ORG_SECRET),
        "no key value leaks into the error"
      );
      await submitReport(reporter, report, {
        data: { error: String((error as Error)?.message ?? "") },
      });
    }
  );

  void itReportsOnFailure(
    "propagates a missing scoped secret instead of switching to the default key",
    async () => {
      const project = await unit.projects.create({
        name: "Project",
        key: "PROJ",
      });
      await unit.credentials.create("organization", undefined, {
        key: "LLM_KEY",
        secretRef: "secretRef:ORG_SECRET",
      });
      await unit.credentials.create("project", project.id, {
        key: "LLM_KEY",
        secretRef: "secretRef:PROJECT_SECRET_MISSING",
      });
      const { perRequest } = resolverFor(unit, ENV);

      const error = await rejection(
        perRequest.resolveScoped("${credential:LLM_KEY}", {
          projectId: project.id,
        })
      );

      const report = newReport();
      report.assertToBe(
        true,
        error instanceof Error,
        "an unresolvable binding secret surfaces as an error"
      );
      report.assertToBe(
        false,
        String((error as Error)?.message ?? "").includes(ORG_SECRET),
        "the default-org key is not substituted"
      );
      report.assertToBe(
        false,
        String((error as Error)?.message ?? "").includes(PROJECT_SECRET),
        "no resolved secret leaks into the error"
      );
      await submitReport(reporter, report, {
        data: { error: String((error as Error)?.message ?? "") },
      });
    }
  );

  void itReportsOnFailure(
    "fails closed for a different tenant with no binding instead of using the default org",
    async () => {
      const project = await unit.projects.create({
        name: "Project",
        key: "PROJ",
      });
      await unit.credentials.create("organization", undefined, {
        key: "LLM_KEY",
        secretRef: "secretRef:ORG_SECRET",
      });
      const { perRequest } = resolverFor(unit, ENV);

      const error = await rejection(
        perRequest.resolveScoped("${credential:LLM_KEY}", {
          organizationId: "other-tenant",
          projectId: project.id,
        })
      );

      const report = newReport();
      report.assertToBe(
        "BINDING_NOT_FOUND",
        (error as ScopeError)?.scopeCode,
        "cross-tenant unresolved scope error"
      );
      report.assertToBe(
        false,
        String((error as Error)?.message ?? "").includes(ORG_SECRET),
        "the default tenant's key never crosses tenants"
      );
      await submitReport(reporter, report, {
        data: { error: String((error as Error)?.message ?? "") },
      });
    }
  );

  void itReportsOnFailure(
    "never writes a resolved secret to logs during success or failure",
    async () => {
      const workspaceId = await unit.newWorkspace("Alpha");
      const project = await unit.projects.create({
        name: "Project",
        key: "PROJ",
        workspaceId,
      });
      await unit.credentials.create("organization", undefined, {
        key: "LLM_KEY",
        secretRef: "secretRef:ORG_SECRET",
      });
      await unit.credentials.create("project", project.id, {
        key: "LLM_KEY",
        secretRef: "secretRef:PROJECT_SECRET",
      });
      const { perRequest } = resolverFor(unit, ENV);
      const captured = captureConsole();

      try {
        const resolved = await perRequest.resolveScoped(
          "Bearer ${credential:LLM_KEY}",
          { projectId: project.id }
        );
        const error = await rejection(
          perRequest.resolveScoped("${credential:LLM_KEY}", {
            organizationId: "other-tenant",
            projectId: project.id,
          })
        );
        const logs = captured.messages.join("\n");

        const report = newReport();
        report.assertToBe(
          `Bearer ${PROJECT_SECRET}`,
          resolved,
          "project secret resolved"
        );
        report.assertToBe(true, error instanceof Error, "unknown project rejects");
        for (const [name, secret] of Object.entries(ENV)) {
          report.assertToBe(
            false,
            logs.includes(secret),
            `logs never contain ${name}`
          );
        }
        await submitReport(reporter, report, {
          data: { resolved, error: String((error as Error)?.message ?? "") },
        });
      } finally {
        captured.restore();
      }
    }
  );
});
