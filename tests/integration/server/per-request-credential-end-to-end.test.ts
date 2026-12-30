import "reflect-metadata";
import { inspect } from "node:util";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { LlmCredentialError } from "../../../src/backend/core/credentials";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { bootHarness, postJson, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const ORG_SECRET = "sk-h1-organization-secret";
const PROJECT_SECRET = "sk-h1-project-secret";
const ORG_SECRET_ENV = "SAA3686_LLM_ORG_SECRET";
const PROJECT_SECRET_ENV = "SAA3686_LLM_PROJECT_SECRET";
const PROVIDER_BASE_URL = "https://api.deepseek.invalid";

const harnessHome = mkdtempSync(join(tmpdir(), "harness-f5-home-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-f5-ws-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-f5-data-"));

// Immutable environment must be installed before the bootstrap module (and its
// LlmEnvironment accumulator) is first imported. `bootHarness` lazily imports
// `src/backend/server/bootstrap` inside the test, after this module body has run.
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "deepseek";
process.env.HARNESS__LLM__API_KEY = "${credential:LLM_KEY}";
process.env.HARNESS__LLM__BASE_URL = PROVIDER_BASE_URL;
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env[ORG_SECRET_ENV] = ORG_SECRET;
process.env[PROJECT_SECRET_ENV] = PROJECT_SECRET;
process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = `${ORG_SECRET_ENV},${PROJECT_SECRET_ENV}`;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface RecordedCall {
  url: string;
  init: RequestInit;
}

function sseResponse(): Response {
  return new Response("data: [DONE]\n\n", {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function authorization(call: RecordedCall): string | undefined {
  const headers = call.init.headers as Record<string, string> | undefined;
  return headers?.authorization;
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

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function oneMessageRequest(
  credentialScope?: Record<string, string>
): Record<string, any> {
  return {
    messages: [{ id: "user-1", role: "user", content: "hello" }],
    ...(credentialScope ? { credentialScope } : {}),
  };
}

describe("SAA-3686 F5: reference-config boot and per-request credential scope", () => {
  const reporter = installReporter("integration-per-request-credential-e2e");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let realFetch: typeof fetch;
  const calls: RecordedCall[] = [];

  beforeAll(async () => {
    // Empty binding store (default fs persistence): no organization/project
    // binding exists yet, so a `${credential:...}` provider config must defer
    // instead of failing boot.
    server = await bootHarness({
      profile: "base",
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      persistence: {
        adapter: "fs",
        root: dataRoot,
        alias: "saa-3686-f5-reference-config-boot",
      },
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await server?.close();
    await removeDir(harnessHome);
    await removeDir(workspaceRoot);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "H1 boot proof (default fs) + deferred boot + per-request precedence with real outbound headers",
    async () => {
      const captured = captureConsole();
      // A recording fetch double: only provider traffic to the fake DeepSeek
      // base URL is captured; HTTP calls used to seed scoping rows delegate to
      // the real fetch so the seed path stays end-to-end.
      realFetch = globalThis.fetch.bind(globalThis);
      globalThis.fetch = (async (
        url: string | URL | Request,
        init: RequestInit = {}
      ) => {
        const target = String(url);
        if (!target.startsWith(PROVIDER_BASE_URL)) {
          return realFetch(url, init);
        }
        calls.push({ url: target, init });
        return sseResponse();
      }) as typeof fetch;

      try {
        const llm = Service.get<any>("harness-llm");
        const booted = !!llm && llm.ready === true;
        const deferredKey = llm?.providerService?.config?.apiKey;

        // 1) The server booted on an empty binding store instead of failing
        //    with CREDENTIAL_RESOLVER_MISSING.
        const deferredError = await rejection(
          llm.stream(oneMessageRequest(), () => undefined)
        );
        const deferredCalls = calls.length;

        // 2) Seed the organization binding, then the same unscoped request
        //    resolves the org secret.
        const orgBinding = await postJson(`${baseUrl}/credentials`, {
          key: "LLM_KEY",
          secretRef: `secretRef:${ORG_SECRET_ENV}`,
        });
        await llm.stream(oneMessageRequest(), () => undefined);

        // 3) Seed a project binding with a different secret; a scoped request
        //    must use the project secret while an unscoped one keeps the org
        //    secret.
        const project = await postJson<Record<string, any>>(
          `${baseUrl}/projects`,
          { name: "F5 H1 Project", key: "F5H1" }
        );
        const projectBinding = await postJson(
          `${baseUrl}/projects/${project.body.id}/credentials`,
          { key: "LLM_KEY", secretRef: `secretRef:${PROJECT_SECRET_ENV}` }
        );
        await llm.stream(
          oneMessageRequest({ projectId: project.body.id }),
          () => undefined
        );
        await llm.stream(oneMessageRequest(), () => undefined);

        const headers = calls.map(authorization);
        const logs = captured.messages.join("\n");
        const errorText = String((deferredError as Error)?.message ?? "");

        const report = newReport();
        report.assertToBe(true, booted, "server boots with a credential reference");
        report.assertToBe(
          "deepseek",
          llm.provider,
          "the deepseek provider is active"
        );
        report.assertToBe(
          "",
          deferredKey,
          "boot defers the unresolved reference (empty boot key)"
        );
        report.assertToBe(
          true,
          deferredError instanceof LlmCredentialError,
          "an unscoped request with no binding fails closed as LlmCredentialError"
        );
        report.assertToBe(
          0,
          deferredCalls,
          "the deferred unscoped request makes zero provider calls"
        );
        report.assertToBe(
          201,
          orgBinding.status,
          "organization binding seeded"
        );
        report.assertToBe(
          201,
          projectBinding.status,
          "project binding seeded"
        );
        report.assertToBe(3, calls.length, "exactly three provider calls");
        report.assertToEqual(
          [
            `Bearer ${ORG_SECRET}`,
            `Bearer ${PROJECT_SECRET}`,
            `Bearer ${ORG_SECRET}`,
          ],
          headers,
          "project scope uses the project secret and unscoped uses the org secret"
        );
        for (const [name, secret] of [
          ["org", ORG_SECRET],
          ["project", PROJECT_SECRET],
        ] as Array<[string, string]>) {
          report.assertToBe(
            false,
            logs.includes(secret),
            `logs never contain the ${name} secret`
          );
          report.assertToBe(
            false,
            errorText.includes(secret),
            `the deferred-boot error text never contains the ${name} secret`
          );
        }

        await submitReport(reporter, report, {
          data: {
            booted,
            deferredKey,
            deferredCalls,
            headers,
            orgBinding: orgBinding.status,
            projectBinding: projectBinding.status,
          },
        });
      } finally {
        captured.restore();
      }
    }
  );
});
