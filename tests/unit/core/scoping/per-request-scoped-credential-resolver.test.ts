import "reflect-metadata";
import {
  PerRequestScopedCredentialResolver,
  type EffectiveCredentialSource,
  type SecretReferenceSource,
} from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import {
  DEFAULT_ORGANIZATION_ID,
  type BindingScope,
  type BindingScopeType,
  type EffectiveCredentialBinding,
} from "../../../../src/backend/core/scoping/models";
import type { LlmCredentialResolver } from "../../../../src/backend/core/credentials";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import { describe } from "vitest";

const PROJECT_SECRET = "sk-project-scoped-secret";
const WORKSPACE_SECRET = "sk-workspace-scoped-secret";
const ORG_SECRET = "sk-organization-scoped-secret";
const FALLBACK_SECRET = "sk-default-org-fallback-secret";

type Level = BindingScopeType;

interface BindingSpec {
  id: string;
  secretName: string;
}

type BindingBook = Partial<Record<Level, BindingSpec>>;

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

/**
 * Effective-binding double that follows the same precedence the real
 * `EffectiveBindingResolver` produces: the most specific supplied scope with a
 * binding wins, and a request only consults a level it can reach.
 */
interface KnownScopes {
  projects?: string[];
  workspaces?: string[];
}

function effectiveSource(
  bindings: BindingBook,
  calls: BindingScope[] = [],
  known: KnownScopes = {}
): EffectiveCredentialSource {
  return {
    async resolveCredential(
      scope: BindingScope,
      key: string
    ): Promise<EffectiveCredentialBinding> {
      calls.push({ ...scope });
      if (scope.projectId && !(known.projects ?? []).includes(scope.projectId)) {
        throw new ScopeError(
          "SCOPE_NOT_FOUND",
          `Project "${scope.projectId}" was not found`
        );
      }
      if (
        scope.workspaceId &&
        !(known.workspaces ?? []).includes(scope.workspaceId)
      ) {
        throw new ScopeError(
          "SCOPE_NOT_FOUND",
          `Workspace "${scope.workspaceId}" was not found`
        );
      }
      const chain: Level[] = [];
      if (scope.projectId) chain.push("project");
      if (scope.projectId || scope.workspaceId) chain.push("workspace");
      chain.push("organization");
      for (const level of chain) {
        const binding = bindings[level];
        if (!binding) continue;
        return {
          binding: {
            id: binding.id,
            scopeType: level,
            scopeId:
              level === "organization"
                ? scope.organizationId ?? DEFAULT_ORGANIZATION_ID
                : level === "project"
                  ? String(scope.projectId)
                  : String(scope.workspaceId),
            organizationId:
              scope.organizationId ?? DEFAULT_ORGANIZATION_ID,
            key,
            secretRef: `secretRef:${binding.secretName}`,
            createdAt: 1,
            updatedAt: 1,
          },
          effectiveScope: level,
          sourceId: binding.id,
        };
      }
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        `No binding for "${key}" in the requested scope`
      );
    },
  };
}

function secretStore(
  values: Record<string, string>,
  calls: string[] = []
): SecretReferenceSource {
  const read = (reference: string): string => {
    const name = reference
      .replace(/^\$\{credential:/, "")
      .replace(/\}$/, "");
    calls.push(name);
    const value = values[name];
    if (value === undefined) {
      throw new Error(`Secret "${name}" was not found`);
    }
    return value;
  };
  return {
    async resolve(reference: string): Promise<string> {
      return read(reference);
    },
    async refresh(reference: string): Promise<string> {
      return read(reference);
    },
  };
}

function fallbackResolver(
  calls: string[] = [],
  value = FALLBACK_SECRET
): LlmCredentialResolver {
  return {
    async resolve(): Promise<string> {
      calls.push("resolve");
      return value;
    },
    async refresh(): Promise<string> {
      calls.push("refresh");
      return value;
    },
  };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("PerRequestScopedCredentialResolver (unit)", () => {
  const reporter = installReporter("unit-per-request-scoped-resolver");

  void itReportsOnFailure(
    "resolves a project-scoped request with the project secret and merges the default organization scope",
    async () => {
      const sourceCalls: BindingScope[] = [];
      const storeCalls: string[] = [];
      const fallbackCalls: string[] = [];
      const bindings: BindingBook = {
        project: { id: "binding-project", secretName: "PROJECT_SECRET" },
      };
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource(bindings, sourceCalls, {
          projects: ["project-1"],
        }),
        secretStore({ PROJECT_SECRET }, storeCalls),
        fallbackResolver(fallbackCalls)
      );

      const resolved = await resolver.resolveScoped(
        "Bearer ${credential:KEY}",
        { projectId: "project-1" }
      );

      const report = newReport();
      report.assertToBe(
        `Bearer ${PROJECT_SECRET}`,
        resolved,
        "resolved project secret"
      );
      report.assertToEqual(
        [{ organizationId: DEFAULT_ORGANIZATION_ID, projectId: "project-1" }],
        sourceCalls,
        "merged request scope forwarded to the effective source"
      );
      report.assertToEqual(["PROJECT_SECRET"], storeCalls, "secret lookups");
      report.assertToEqual(
        [],
        fallbackCalls,
        "resolved project binding does not consult the fallback"
      );
      await submitReport(reporter, report, { data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "follows project → workspace → organization as the more specific binding is removed",
    async () => {
      const fallbackCalls: string[] = [];
      const bindings: BindingBook = {
        project: { id: "binding-project", secretName: "PROJECT_SECRET" },
        workspace: { id: "binding-workspace", secretName: "WORKSPACE_SECRET" },
        organization: { id: "binding-org", secretName: "ORG_SECRET" },
      };
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource(bindings, [], {
          projects: ["project-1"],
          workspaces: ["workspace-1"],
        }),
        secretStore({
          PROJECT_SECRET,
          WORKSPACE_SECRET,
          ORG_SECRET,
        }),
        fallbackResolver(fallbackCalls)
      );
      const scope = { projectId: "project-1", workspaceId: "workspace-1" };

      const atProject = await resolver.resolveScoped(
        "${credential:KEY}",
        scope
      );
      delete bindings.project;
      const atWorkspace = await resolver.resolveScoped(
        "${credential:KEY}",
        scope
      );
      delete bindings.workspace;
      const atOrganization = await resolver.resolveScoped(
        "${credential:KEY}",
        scope
      );

      const report = newReport();
      report.assertToBe(PROJECT_SECRET, atProject, "project wins");
      report.assertToBe(WORKSPACE_SECRET, atWorkspace, "workspace next");
      report.assertToBe(ORG_SECRET, atOrganization, "organization last");
      report.assertToEqual(
        [],
        fallbackCalls,
        "in-scope bindings never consult the default-org fallback"
      );
      await submitReport(reporter, report, {
        data: { atProject, atWorkspace, atOrganization },
      });
    }
  );

  void itReportsOnFailure(
    "uses the organization binding for a request whose project and workspace have no binding",
    async () => {
      const fallbackCalls: string[] = [];
      const bindings: BindingBook = {
        organization: { id: "binding-org", secretName: "ORG_SECRET" },
      };
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource(bindings, [], {
          projects: ["project-without-binding"],
        }),
        secretStore({ ORG_SECRET }),
        fallbackResolver(fallbackCalls)
      );

      const resolved = await resolver.resolveScoped(
        "${credential:KEY}",
        { projectId: "project-without-binding" }
      );

      const report = newReport();
      report.assertToBe(ORG_SECRET, resolved, "organization fallback");
      report.assertToEqual(
        [],
        fallbackCalls,
        "organization binding is resolved in-scope, not through the fallback"
      );
      await submitReport(reporter, report, { data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "delegates a request with no scope to the default-org resolver without consulting the source",
    async () => {
      const sourceCalls: BindingScope[] = [];
      const fallbackCalls: string[] = [];
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource({}, sourceCalls),
        secretStore({}),
        fallbackResolver(fallbackCalls)
      );

      const resolved = await resolver.resolve("${credential:KEY}");

      const report = newReport();
      report.assertToBe(FALLBACK_SECRET, resolved, "fallback resolved value");
      report.assertToEqual(["resolve"], fallbackCalls, "fallback used");
      report.assertToEqual([], sourceCalls, "scoped source untouched");
      await submitReport(reporter, report, { data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "falls back to the default-org resolver for an unknown project inside the default tenant",
    async () => {
      const sourceCalls: BindingScope[] = [];
      const fallbackCalls: string[] = [];
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource({}, sourceCalls),
        secretStore({}),
        fallbackResolver(fallbackCalls)
      );

      const resolved = await resolver.resolveScoped(
        "${credential:KEY}",
        { projectId: "unknown-project" }
      );

      const report = newReport();
      report.assertToBe(
        FALLBACK_SECRET,
        resolved,
        "unknown project in the default tenant falls back"
      );
      report.assertToEqual(["resolve"], fallbackCalls, "fallback used");
      report.assertToBe(
        1,
        sourceCalls.length,
        "one scoped lookup before falling back"
      );
      await submitReport(reporter, report, { data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "fails closed for a different tenant instead of borrowing the default-org binding",
    async () => {
      const sourceCalls: BindingScope[] = [];
      const fallbackCalls: string[] = [];
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource({}, sourceCalls),
        secretStore({}),
        fallbackResolver(fallbackCalls)
      );

      const error = await rejection(
        resolver.resolveScoped("${credential:KEY}", {
          organizationId: "other-tenant",
          projectId: "project-1",
        })
      );

      const report = newReport();
      report.assertToBe(
        "ScopeError",
        (error as Error)?.name,
        "cross-tenant unresolved is a ScopeError"
      );
      report.assertToBe(
        "SCOPE_NOT_FOUND",
        (error as ScopeError)?.scopeCode,
        "cross-tenant unknown project scope code"
      );
      report.assertToEqual(
        [],
        fallbackCalls,
        "cross-tenant request never uses the default-org fallback"
      );
      report.assertToEqual(
        [
          {
            organizationId: "other-tenant",
            projectId: "project-1",
          },
        ],
        sourceCalls,
        "the request tenant bounds the scoped lookup"
      );
      report.assertToBe(
        false,
        String((error as Error)?.message ?? "").includes(FALLBACK_SECRET),
        "error message never carries a secret value"
      );
      await submitReport(reporter, report, {
        data: { error: String((error as Error)?.message ?? "") },
      });
    }
  );

  void itReportsOnFailure(
    "fails closed when a known project has no binding for the key",
    async () => {
      const fallbackCalls: string[] = [];
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource({}, [], { projects: ["project-1"] }),
        secretStore({}),
        fallbackResolver(fallbackCalls)
      );

      const error = await rejection(
        resolver.resolveScoped("${credential:KEY}", {
          projectId: "project-1",
        })
      );

      const report = newReport();
      report.assertToBe(
        "BINDING_NOT_FOUND",
        (error as ScopeError)?.scopeCode,
        "missing key binding is not an unknown scope"
      );
      report.assertToEqual(
        [],
        fallbackCalls,
        "a known scope with no binding does not borrow the default key"
      );
      await submitReport(reporter, report, {
        data: { error: String((error as Error)?.message ?? "") },
      });
    }
  );

  void itReportsOnFailure(
    "propagates a secret-resolution failure without switching to another key",
    async () => {
      const fallbackCalls: string[] = [];
      const bindings: BindingBook = {
        project: { id: "binding-project", secretName: "MISSING_SECRET" },
        organization: { id: "binding-org", secretName: "ORG_SECRET" },
      };
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource(bindings, [], { projects: ["project-1"] }),
        secretStore({ ORG_SECRET }),
        fallbackResolver(fallbackCalls)
      );

      const error = await rejection(
        resolver.resolveScoped("${credential:KEY}", {
          projectId: "project-1",
        })
      );

      const report = newReport();
      report.assertToBe(
        true,
        error instanceof Error,
        "secret failure surfaces as an error"
      );
      report.assertToBe(
        false,
        error instanceof ScopeError &&
          (error as ScopeError).scopeCode === "BINDING_NOT_FOUND",
        "missing secret is not reported as a missing binding"
      );
      report.assertToEqual(
        [],
        fallbackCalls,
        "the default key is never substituted for an unresolvable binding"
      );
      report.assertToBe(
        false,
        String((error as Error)?.message ?? "").includes(ORG_SECRET),
        "error message never carries another key"
      );
      await submitReport(reporter, report, {
        data: { error: String((error as Error)?.message ?? "") },
      });
    }
  );

  void itReportsOnFailure(
    "refreshScoped re-reads the secret for the request scope",
    async () => {
      let reads = 0;
      const source = effectiveSource(
        {
          project: { id: "binding-project", secretName: "PROJECT_SECRET" },
        },
        [],
        { projects: ["project-1"] }
      );
      const secrets: SecretReferenceSource = {
        async resolve(): Promise<string> {
          reads += 1;
          return PROJECT_SECRET;
        },
        async refresh(): Promise<string> {
          reads += 100;
          return PROJECT_SECRET;
        },
      };
      const resolver = new PerRequestScopedCredentialResolver(
        source,
        secrets,
        fallbackResolver()
      );

      const resolved = await resolver.refreshScoped(
        "${credential:KEY}",
        { projectId: "project-1" }
      );

      const report = newReport();
      report.assertToBe(PROJECT_SECRET, resolved, "refreshed secret");
      report.assertToBe(100, reads, "only the refresh path was used");
      await submitReport(reporter, report, { data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "refresh with no scope delegates to the fallback refresh path",
    async () => {
      const fallbackCalls: string[] = [];
      const resolver = new PerRequestScopedCredentialResolver(
        effectiveSource({}),
        secretStore({}),
        fallbackResolver(fallbackCalls)
      );

      const resolved = await resolver.refresh("${credential:KEY}");

      const report = newReport();
      report.assertToBe(FALLBACK_SECRET, resolved, "fallback refreshed value");
      report.assertToEqual(["refresh"], fallbackCalls, "fallback refresh used");
      await submitReport(reporter, report, { data: { resolved } });
    }
  );
});
