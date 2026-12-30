import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(async () => undefined),
  close: vi.fn(async () => undefined),
}));

vi.mock("../../../src/backend/cli/runtime", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../src/backend/cli/runtime")>();
  return {
    ...actual,
    bootCliRuntime: vi.fn(async () => ({
      profile: { name: "web" },
      host: "127.0.0.1",
      port: 4321,
      listen: mocks.listen,
      close: mocks.close,
    })),
  };
});

import { webCommand } from "../../../src/backend/cli/commands/serve";

describe("harness web shutdown signals", () => {
  let write: ReturnType<typeof vi.spyOn> | undefined;

  beforeEach(() => {
    mocks.listen.mockClear();
    mocks.close.mockClear();
  });

  afterEach(() => {
    write?.mockRestore();
    write = undefined;
  });

  it.each(["SIGINT", "SIGTERM", "SIGHUP"])(
    "closes the server on %s",
    async (signal) => {
      const listenersBefore = process.listenerCount(signal);
      write = vi
        .spyOn(process.stdout, "write")
        .mockImplementation(() => true);
      const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
      const pending = webCommand().parseAsync(["node", "web"]);
      await vi.waitFor(() =>
        expect(process.listenerCount(signal)).toBeGreaterThan(listenersBefore)
      );
      (process as unknown as NodeJS.EventEmitter).emit(signal);
      await pending;
      expect(mocks.close).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);
      exit.mockRestore();
    }
  );
});
