import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeOnSignal, SIGNAL_REPEAT_MS } from "../../../src/backend/server/shutdown";

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

describe("closeOnSignal", () => {
  const before = new Map<string, Set<unknown>>();
  let exit: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const signal of SIGNALS) before.set(signal, new Set(process.listeners(signal)));
    exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never) as never;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const signal of SIGNALS) {
      for (const listener of process.listeners(signal)) {
        if (!before.get(signal)!.has(listener)) process.off(signal, listener);
      }
    }
  });

  const send = (signal: string): boolean => (process as unknown as NodeJS.EventEmitter).emit(signal);

  it.each(SIGNALS)("closes once on %s and then ends the process", async (signal) => {
    const close = vi.fn(async () => undefined);
    const lines: string[] = [];
    const closed = closeOnSignal({ close }, (line) => lines.push(line));
    send(signal);
    await closed;
    expect(close).toHaveBeenCalledTimes(1);
    expect(lines).toEqual([`received ${signal}, shutting down`, "stopped"]);
    expect(exit.mock.calls).toEqual([[0]]);
  });

  it("takes the copies of one Ctrl-C as one, and a later signal as an order to end now", () => {
    void closeOnSignal({ close: () => new Promise(() => undefined) });
    send("SIGINT");
    send("SIGINT");
    send("SIGTERM");
    expect(exit).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + SIGNAL_REPEAT_MS);
    send("SIGINT");
    expect(exit.mock.calls).toEqual([[130]]);
  });

  it("ends with an error code when the close fails", async () => {
    const lines: string[] = [];
    const closed = closeOnSignal({ close: () => Promise.reject(new Error("no disk")) }, (line) => lines.push(line));
    send("SIGTERM");
    await closed;
    expect(lines).toContain("could not close: no disk");
    expect(exit.mock.calls).toEqual([[1]]);
  });
});
