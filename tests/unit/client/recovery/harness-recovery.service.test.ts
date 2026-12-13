/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { Injector, runInInjectionContext } from "@angular/core";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import { HarnessRecoveryService } from "../../../../src/client/app/services/harness-recovery.service";
import type {
  HarnessRecoveryStreamHandlers,
} from "../../../../src/client/app/services/harness-api.client";
import type {
  SessionAutoResumeItem,
  SessionAutoResumeStatus,
  SessionAutoResumeView,
} from "@decaf-ts/for-angular/harness-ui";

function item(
  sessionId: string,
  status: SessionAutoResumeStatus,
): SessionAutoResumeItem {
  return { sessionId, status };
}

function view(
  overrides: Partial<SessionAutoResumeView> = {},
): SessionAutoResumeView {
  return {
    previousRun: "settled",
    policy: "ask",
    unsettledPolicy: "ask",
    selectionLimit: 10,
    items: [],
    earlierRuns: [],
    ...overrides,
  };
}

interface FakeApi {
  isPluginEnabled: jest.Mock<Promise<boolean>, [string]>;
  autoResumeView: jest.Mock<Promise<SessionAutoResumeView>, []>;
  autoResumeDecide: jest.Mock<
    Promise<SessionAutoResumeView>,
    [unknown]
  >;
  startRecoveryStream: jest.Mock<
    { controller: AbortController; ready: Promise<void> },
    [HarnessRecoveryStreamHandlers]
  >;
}

function fakeApi(): FakeApi {
  return {
    isPluginEnabled: jest.fn(async () => true),
    autoResumeView: jest.fn(async () => view()),
    autoResumeDecide: jest.fn(async () => view()),
    startRecoveryStream: jest.fn(() => ({
      controller: new AbortController(),
      ready: Promise.resolve(),
    })),
  };
}

function createService(api: FakeApi): HarnessRecoveryService {
  const injector = Injector.create({
    providers: [{ provide: HarnessApiClient, useValue: api }],
  });
  return runInInjectionContext(injector, () => new HarnessRecoveryService());
}

describe("HarnessRecoveryService", () => {
  it("probes the plugin id, keeps the view null, and requests nothing when disabled", async () => {
    const api = fakeApi();
    api.isPluginEnabled.mockResolvedValue(false);
    const service = createService(api);

    await service.ensureStarted();

    expect(api.isPluginEnabled).toHaveBeenCalledTimes(1);
    expect(api.isPluginEnabled).toHaveBeenCalledWith("session-auto-resume");
    expect(api.autoResumeView).not.toHaveBeenCalled();
    expect(api.startRecoveryStream).not.toHaveBeenCalled();
    expect(service.enabled()).toBe(false);
    expect(service.view()).toBeNull();
    expect(service.undecided()).toEqual([]);
    expect(service.hasWork()).toBe(false);

    await service.refresh();
    expect(api.autoResumeView).not.toHaveBeenCalled();
    await expect(service.resume("s-1")).resolves.toBe(false);
    expect(api.autoResumeDecide).not.toHaveBeenCalled();
  });

  it("fetches the view once and opens the live stream when enabled", async () => {
    const api = fakeApi();
    const loaded = view({
      items: [
        item("s-1", "awaiting-decision"),
        item("s-2", "queued"),
      ],
    });
    api.autoResumeView.mockResolvedValue(loaded);
    const service = createService(api);

    await service.ensureStarted();
    await service.ensureStarted();

    expect(api.isPluginEnabled).toHaveBeenCalledTimes(1);
    expect(api.autoResumeView).toHaveBeenCalledTimes(1);
    expect(api.startRecoveryStream).toHaveBeenCalledTimes(1);
    expect(service.enabled()).toBe(true);
    expect(service.view()).toEqual(loaded);
    expect(service.hasWork()).toBe(true);
    expect(service.undecided().map((entry) => entry.sessionId)).toEqual([
      "s-1",
    ]);
  });

  it("replaces the view with each frame the live stream publishes", async () => {
    const api = fakeApi();
    const service = createService(api);
    await service.ensureStarted();

    const handlers = api.startRecoveryStream.mock.calls[0][0];
    const streamed = view({ items: [item("s-9", "awaiting-decision")] });
    handlers.onView(streamed);

    expect(service.view()).toEqual(streamed);
  });

  it("disposes the stream and ignores later frames", async () => {
    const api = fakeApi();
    const loaded = view({ items: [item("s-1", "awaiting-decision")] });
    api.autoResumeView.mockResolvedValue(loaded);
    const service = createService(api);
    await service.ensureStarted();
    const handlers = api.startRecoveryStream.mock.calls[0][0];
    const stream = api.startRecoveryStream.mock.results[0].value;

    service.dispose();
    handlers.onView(view({ items: [item("late", "awaiting-decision")] }));

    expect(stream.controller.signal.aborted).toBe(true);
    expect(service.view()).toEqual(loaded);
  });

  it("sets busy while a decision is in flight and replaces the view on success", async () => {
    const api = fakeApi();
    const service = createService(api);
    await service.ensureStarted();
    const next = view({ items: [item("s-1", "queued")] });

    let resolveDecide!: (value: SessionAutoResumeView) => void;
    api.autoResumeDecide.mockReturnValue(
      new Promise((resolve) => {
        resolveDecide = resolve;
      }),
    );

    const pending = service.resume("s-1");
    expect(service.busy()).toBe(true);

    resolveDecide(next);
    await expect(pending).resolves.toBe(true);

    expect(api.autoResumeDecide).toHaveBeenCalledWith({ resume: ["s-1"] });
    expect(service.busy()).toBe(false);
    expect(service.error()).toBeNull();
    expect(service.view()).toEqual(next);
  });

  it("surfaces the decision error and keeps the last view on failure", async () => {
    const api = fakeApi();
    const loaded = view({ items: [item("s-1", "awaiting-decision")] });
    api.autoResumeView.mockResolvedValue(loaded);
    const service = createService(api);
    await service.ensureStarted();

    api.autoResumeDecide.mockRejectedValue(new Error("decide exploded"));

    await expect(service.resume("s-1")).resolves.toBe(false);

    expect(service.busy()).toBe(false);
    expect(service.error()).toBe("decide exploded");
    expect(service.view()).toEqual(loaded);
  });

  it("maps each decision to the expected request body", async () => {
    const api = fakeApi();
    const loaded = view({
      items: [
        item("a", "awaiting-decision"),
        item("b", "awaiting-decision"),
      ],
    });
    api.autoResumeView.mockResolvedValue(loaded);
    api.autoResumeDecide.mockResolvedValue(loaded);
    const service = createService(api);
    await service.ensureStarted();

    await service.resume("a");
    await service.dismiss("b");
    await service.resumeAll();
    await service.dismissAll();
    await service.acknowledge("run-1");

    expect(api.autoResumeDecide.mock.calls.map(([body]) => body)).toEqual([
      { resume: ["a"] },
      { dismiss: ["b"] },
      { resume: ["a", "b"] },
      { dismiss: ["a", "b"] },
      { acknowledge: ["run-1"] },
    ]);
  });

  it("does not issue a resume-all decision when nothing is undecided", async () => {
    const api = fakeApi();
    api.autoResumeView.mockResolvedValue(
      view({ items: [item("done", "resumed")] }),
    );
    const service = createService(api);
    await service.ensureStarted();

    await expect(service.resumeAll()).resolves.toBe(false);
    expect(api.autoResumeDecide).not.toHaveBeenCalled();
  });
});
