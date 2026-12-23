import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";

// Side-effect import only. The AI-plane services must be registered as a
// consequence of loading the real built-in AI bundle (the module graph
// `bootstrapHarnessServer` mounts for every profile), so this file deliberately
// does NOT import LlmRoutingService or CostService directly. Importing either
// class would register it on its own and mask a missing bundle wiring.
//
// The full `src/backend/server/bootstrap` module is exercised from the library build in
// the server integration suites; importing its TypeScript source here would
// pull `@nestjs/core` ESM into the Jest CommonJS runtime, so the bundle is the
// equivalent registration unit under this runner.
import "../../../src/backend/plugins/builtin/ai.bundle";

const AI_ROUTING_SERVICE = "harness-ai-routing";
const COST_SERVICE = "harness-cost";

function tryResolve(name: string): { service?: any; error?: unknown } {
  try {
    return { service: Service.get(name) };
  } catch (error) {
    return { error };
  }
}

describe("AI plane boot registration (integration)", () => {
  const reporter = installReporter("integration-ai-boot-registration");

  void itReportsOnFailure(
    "bootstrap side effects register harness-ai-routing and harness-cost",
    async () => {
      const report = newReport();

      const routing = tryResolve(AI_ROUTING_SERVICE);
      const cost = tryResolve(COST_SERVICE);

      report.assertToBe(
        undefined,
        routing.error,
        `${AI_ROUTING_SERVICE} resolves without throwing`
      );
      report.assertToBe(
        undefined,
        cost.error,
        `${COST_SERVICE} resolves without throwing`
      );

      report.assertToBe(
        "LlmRoutingService",
        routing.service?.constructor?.name,
        "routing service is an LlmRoutingService"
      );
      report.assertToBe(
        "CostService",
        cost.service?.constructor?.name,
        "cost service is a CostService"
      );

      // The registration must provide the real service surface, not a bare
      // token: a stub would satisfy Service.get but not carry these methods.
      report.assertToBe(
        "function",
        typeof routing.service?.resolve,
        "routing service exposes resolve()"
      );
      report.assertToBe(
        "function",
        typeof routing.service?.chain,
        "routing service exposes chain()"
      );
      report.assertToBe(
        "function",
        typeof routing.service?.executeWithFallback,
        "routing service exposes executeWithFallback()"
      );
      report.assertToBe(
        "function",
        typeof cost.service?.record,
        "cost service exposes record()"
      );
      report.assertToBe(
        "function",
        typeof cost.service?.rows,
        "cost service exposes rows()"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          routing: routing.service?.constructor?.name,
          cost: cost.service?.constructor?.name,
        },
      });
    }
  );
});
