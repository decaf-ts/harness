import {
  ResourceRegistry,
  protocolOf,
  type ResourceProvider,
  type ResourceResult,
} from "../../../../../src/client/app/core/resources";
import { HarnessError } from "../../../../../src/core/errors";

interface StreamController {
  push(frame: ResourceResult<unknown>): void;
  end(): void;
}

function controllableStream(signal: AbortSignal): {
  stream: AsyncIterable<ResourceResult<unknown>>;
  controller: StreamController;
} {
  const queue: ResourceResult<unknown>[] = [];
  let wake: (() => void) | null = null;
  let ended = false;
  const notify = (): void => {
    if (wake) {
      const resolve = wake;
      wake = null;
      resolve();
    }
  };
  signal.addEventListener(
    "abort",
    () => {
      ended = true;
      notify();
    },
    { once: true },
  );
  const stream: AsyncIterable<ResourceResult<unknown>> = {
    async *[Symbol.asyncIterator]() {
      while (true) {
        if (queue.length) {
          yield queue.shift()!;
          continue;
        }
        if (ended || signal.aborted) return;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    },
  };
  return {
    stream,
    controller: {
      push: (frame) => {
        queue.push(frame);
        notify();
      },
      end: () => {
        ended = true;
        notify();
      },
    },
  };
}

async function until(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("condition was not met before the timeout");
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

function recordingProvider(protocol = "session"): {
  provider: ResourceProvider;
  open: jest.Mock;
  signals: AbortSignal[];
  controllers: StreamController[];
} {
  const signals: AbortSignal[] = [];
  const controllers: StreamController[] = [];
  const open = jest.fn((address: string, ctx: { signal: AbortSignal }) => {
    signals.push(ctx.signal);
    const { stream, controller } = controllableStream(ctx.signal);
    controllers.push(controller);
    return stream;
  });
  return {
    provider: { protocol, open },
    open,
    signals,
    controllers,
  };
}

describe("protocolOf", () => {
  it("extracts the lower-cased protocol host of dsh-resource URLs", () => {
    expect(protocolOf("dsh-resource://session/abc")).toBe("session");
    expect(protocolOf("dsh-resource://SESSION/abc")).toBe("session");
    expect(protocolOf("dsh-resource://blob/one/two")).toBe("blob");
  });

  it("returns undefined for non-resource schemes, empty hosts, and malformed URLs", () => {
    expect(protocolOf("https://example.com/session/abc")).toBeUndefined();
    expect(protocolOf("dsh-resource:///abc")).toBeUndefined();
    expect(protocolOf("not a url")).toBeUndefined();
  });
});

describe("ResourceRegistry", () => {
  it("reports none for an unknown provider and never opens anything", () => {
    const registry = new ResourceRegistry();
    const address = "dsh-resource://missing/abc";
    const controller = new AbortController();

    expect(registry.source(address).getSnapshot()).toEqual({
      status: "none",
      value: undefined,
      failure: undefined,
    });

    registry.pin(address, controller.signal);
    expect(registry.source(address).getSnapshot().status).toBe("none");
  });

  it("opens the provider for the first holder and replaces values and failures on later frames", async () => {
    const registry = new ResourceRegistry();
    const { provider, open, signals, controllers } = recordingProvider();
    registry.register(provider);
    const address = "dsh-resource://session/abc";
    const first = new AbortController();

    registry.pin(address, first.signal);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(address, { signal: signals[0] });
    expect(registry.source(address).getSnapshot().status).toBe("loading");

    controllers[0].push({ ok: true, value: { revision: 1 } });
    await until(() => registry.source(address).getSnapshot().status === "live");
    expect(registry.source(address).getSnapshot()).toEqual({
      status: "live",
      value: { revision: 1 },
      failure: undefined,
    });

    controllers[0].push({ ok: true, value: { revision: 2 } });
    await until(
      () => (registry.source(address).getSnapshot().value as { revision: number })?.revision === 2,
    );

    controllers[0].push({ ok: false, error: { message: "boom", code: "E_TEST" } });
    await until(() => registry.source(address).getSnapshot().status === "failed");
    expect(registry.source(address).getSnapshot()).toEqual({
      status: "failed",
      value: { revision: 2 },
      failure: { message: "boom", code: "E_TEST" },
    });

    // A second holder shares the already-open provider.
    const second = new AbortController();
    registry.pin(address, second.signal);
    expect(open).toHaveBeenCalledTimes(1);

    first.abort();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(signals[0].aborted).toBe(false);
    expect(registry.source(address).getSnapshot().status).toBe("failed");

    second.abort();
    await until(() => signals[0].aborted);
    expect(registry.source(address).getSnapshot()).toEqual({
      status: "loading",
      value: undefined,
      failure: undefined,
    });
  });

  it("opens records that were pinned before their provider registered", async () => {
    const registry = new ResourceRegistry();
    const address = "dsh-resource://late/one";
    const controller = new AbortController();
    registry.pin(address, controller.signal);
    expect(registry.source(address).getSnapshot().status).toBe("none");

    const { provider, open, controllers } = recordingProvider("late");
    registry.register(provider);
    await until(() => open.mock.calls.length === 1);
    expect(registry.source(address).getSnapshot().status).toBe("loading");

    controllers[0].push({ ok: true, value: "ready" });
    await until(() => registry.source(address).getSnapshot().status === "live");
    expect(registry.source(address).getSnapshot().value).toBe("ready");

    controller.abort();
  });

  it("holds a record while it has subscribers and releases it on unsubscribe", async () => {
    const registry = new ResourceRegistry();
    const { provider, open, signals, controllers } = recordingProvider("session");
    registry.register(provider);
    const address = "dsh-resource://session/sub";

    const unsubscribe = registry.source(address).subscribe(() => undefined);
    expect(open).toHaveBeenCalledTimes(1);
    controllers[0].push({ ok: true, value: "live-value" });
    await until(() => registry.source(address).getSnapshot().status === "live");

    unsubscribe();
    await until(() => signals[0].aborted);
    expect(registry.source(address).getSnapshot().status).toBe("loading");
  });

  it("rejects a second provider for the same protocol", () => {
    const registry = new ResourceRegistry();
    registry.register(recordingProvider("session").provider);

    expect(() => registry.register(recordingProvider("session").provider)).toThrow(
      HarnessError,
    );
  });

  it("stops held records when the provider registration is disposed", async () => {
    const registry = new ResourceRegistry();
    const { provider, signals } = recordingProvider("session");
    const dispose = registry.register(provider);
    const address = "dsh-resource://session/abc";
    const controller = new AbortController();
    registry.pin(address, controller.signal);

    dispose();
    await until(() => signals[0].aborted);
    expect(registry.source(address).getSnapshot().status).toBe("none");
    controller.abort();
  });
});
