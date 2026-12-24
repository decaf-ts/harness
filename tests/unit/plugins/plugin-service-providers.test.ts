import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { HarnessError } from "../../../src/shared/errors";
import {
  HARNESS_SERVICE_PROVIDED_EVENT,
  HARNESS_SERVICE_WITHDRAWN_EVENT,
  type ServiceChangeEvent,
  type ServiceRegistryEventPayload,
} from "../../../src/backend/core/registry/HarnessRegistry";
import {
  installReporter,
  newReport,
  submitReport,
  waitFor,
} from "../core/tools/support";
import {
  cleanupWp2Harness,
  createWp2Harness,
  uniqueName,
  type Wp2Harness,
} from "./wp2-support";
import { describe, beforeEach, afterEach } from "vitest";

describe("HarnessRegistry service provider stack (WP2)", () => {
  const reporter = installReporter("unit-wp2-service-providers");
  let harness: Wp2Harness;
  const injectableKeys: string[] = [];

  beforeEach(() => {
    harness = createWp2Harness();
  });

  afterEach(async () => {
    await cleanupWp2Harness(harness);
    const cache = (
      Injectables.getRegistry() as unknown as {
        cache: Record<PropertyKey, unknown>;
      }
    ).cache;
    for (const key of injectableKeys.splice(0)) {
      delete cache[Symbol.for(key)];
    }
  });

  void itReportsOnFailure(
    "STEP 1 - provide stacks providers LIFO, exposes serviceProviders records, and idempotent disposers restore or remove",
    async () => {
      const report = newReport();
      const key = uniqueName("wp2-stack-key");
      const first = { id: "first" };
      const second = { id: "second" };

      const disposeFirst = harness.registry.provide(
        key,
        first,
        "owner-a",
        "1.0.0"
      );
      const disposeSecond = harness.registry.provide(key, second, "owner-b");

      report.assertToBe(
        second,
        harness.registry.resolveService(key),
        "latest provider wins"
      );
      report.assertToEqual(
        [
          { key, value: first, owner: "owner-a", version: "1.0.0" },
          { key, value: second, owner: "owner-b" },
        ],
        harness.registry.serviceProviders(key),
        "serviceProviders returns the stack in push order"
      );

      disposeSecond();
      report.assertToBe(
        first,
        harness.registry.resolveService(key),
        "disposing the latest restores the previous provider"
      );
      report.assertToEqual(
        [{ key, value: first, owner: "owner-a", version: "1.0.0" }],
        harness.registry.serviceProviders(key),
        "stack contains only the previous provider"
      );

      disposeSecond();
      report.assertToBe(
        first,
        harness.registry.resolveService(key),
        "disposer is idempotent"
      );

      disposeFirst();
      report.assertToEqual(
        [],
        harness.registry.serviceProviders(key),
        "disposing the last provider removes the stack"
      );
      let failure: unknown;
      try {
        harness.registry.resolveService(key);
      } catch (error: unknown) {
        failure = error;
      }
      report.assertToBe(
        true,
        failure instanceof HarnessError,
        "missing service throws HarnessError"
      );
      report.assertToBe(
        503,
        (failure as HarnessError | undefined)?.code,
        "service unavailable code is 503"
      );
      report.assertToContain(
        String(failure),
        "ServiceUnavailableError",
        "service unavailable error name is carried in the message"
      );
      report.assertToContain(String(failure), key, "error names the service key");

      await submitReport(reporter, report, {
        status: 200,
        data: { providers: harness.registry.serviceProviders(key) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - explicit providers override the Injectables fallback, and the fallback resolves when no explicit provider remains",
    async () => {
      const report = newReport();
      const key = uniqueName("wp2-injectable-key");
      const injectable = { id: "injectable-fallback" };
      const explicit = { id: "explicit-provider" };
      injectableKeys.push(key);
      Injectables.register(
        injectable as never,
        Symbol.for(key) as never,
        { singleton: true } as never
      );

      report.assertToBe(
        true,
        harness.registry.hasService(key),
        "hasService reflects an injectable fallback"
      );
      report.assertToBe(
        injectable,
        harness.registry.resolveService(key),
        "injectable fallback resolves without an explicit provider"
      );

      const dispose = harness.registry.provide(key, explicit, "owner-explicit");
      report.assertToBe(
        explicit,
        harness.registry.resolveService(key),
        "explicit provider wins over the injectable fallback"
      );
      report.assertToBe(
        true,
        harness.registry.hasService(key),
        "hasService reflects an explicit provider"
      );

      dispose();
      report.assertToBe(
        injectable,
        harness.registry.resolveService(key),
        "disposing the last explicit provider falls back to Injectables"
      );
      report.assertToBe(
        true,
        harness.registry.hasService(key),
        "hasService stays true for the injectable fallback"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { key },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - provide and its disposer publish registry/service-provided and registry/service-withdrawn with {key, owner}, and notify onServiceChange",
    async () => {
      const report = newReport();
      const key = uniqueName("wp2-events-key");
      const provided: ServiceRegistryEventPayload[] = [];
      const withdrawn: ServiceRegistryEventPayload[] = [];
      const changes: ServiceChangeEvent[] = [];
      const providedSub = harness.bus
        .observable<ServiceRegistryEventPayload>(
          HARNESS_SERVICE_PROVIDED_EVENT
        )
        .subscribe((payload) => provided.push(payload));
      const withdrawnSub = harness.bus
        .observable<ServiceRegistryEventPayload>(
          HARNESS_SERVICE_WITHDRAWN_EVENT
        )
        .subscribe((payload) => withdrawn.push(payload));
      const disposeListener = harness.registry.onServiceChange((event) =>
        changes.push(event)
      );

      const dispose = harness.registry.provide(
        key,
        { id: "evented" },
        "owner-events",
        "2.0.0"
      );
      await waitFor(
        async () => provided.length,
        (count) => count >= 1
      );

      report.assertToEqual(
        [{ key, owner: "owner-events" }],
        provided,
        "provided event payload is {key, owner}"
      );
      report.assertToEqual(
        [
          {
            type: "provided",
            key,
            owner: "owner-events",
            version: "2.0.0",
          },
        ],
        changes,
        "onServiceChange saw the provided event"
      );

      dispose();
      await waitFor(
        async () => withdrawn.length,
        (count) => count >= 1
      );

      report.assertToEqual(
        [{ key, owner: "owner-events" }],
        withdrawn,
        "withdrawn event payload is {key, owner}"
      );
      report.assertToEqual(
        [
          {
            type: "provided",
            key,
            owner: "owner-events",
            version: "2.0.0",
          },
          {
            type: "withdrawn",
            key,
            owner: "owner-events",
            version: "2.0.0",
          },
        ],
        changes,
        "onServiceChange saw the withdrawn event in order"
      );

      disposeListener();
      const disposeSecond = harness.registry.provide(key, { id: 2 }, "owner-2");
      disposeSecond();
      report.assertToBe(2, changes.length, "disposed listener receives no events");

      providedSub.unsubscribe();
      withdrawnSub.unsubscribe();

      await submitReport(reporter, report, {
        status: 200,
        data: { provided, withdrawn, changes },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - hasService reflects explicit providers, removal, and injectable fallback",
    async () => {
      const report = newReport();
      const key = uniqueName("wp2-has-key");
      report.assertToBe(
        false,
        harness.registry.hasService(key),
        "unknown service is absent"
      );
      report.assertToBe(
        false,
        harness.registry.hasService("   "),
        "blank key is absent"
      );

      const dispose = harness.registry.provide(key, { id: "present" }, "owner");
      report.assertToBe(true, harness.registry.hasService(key), "provided service is present");
      dispose();
      report.assertToBe(false, harness.registry.hasService(key), "withdrawn service is absent");

      const injectableKey = uniqueName("wp2-has-injectable");
      injectableKeys.push(injectableKey);
      Injectables.register(
        { id: randomUUID() } as never,
        Symbol.for(injectableKey) as never,
        { singleton: true } as never
      );
      report.assertToBe(
        true,
        harness.registry.hasService(injectableKey),
        "injectable fallback is reported by hasService"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { key, injectableKey },
      });
    }
  );
});
