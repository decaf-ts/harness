import { PlaywrightSession } from "../../../../../plugins/browser/src/backend/browser/playwright-driver";
import { describe, it, expect } from "vitest";

class FakeCdp {
  readonly sent: string[] = [];
  detached = 0;

  constructor(private readonly reply: (method: string) => unknown = () => ({})) {}

  async send(method: string, _params?: Record<string, unknown>): Promise<unknown> {
    this.sent.push(method);
    return this.reply(method);
  }

  on(): void {
    /* no events */
  }

  off(): void {
    /* no events */
  }

  async detach(): Promise<void> {
    this.detached += 1;
  }
}

/** A wait the test ends. */
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, wait: () => opened };
}

type SessionArgs = ConstructorParameters<typeof PlaywrightSession>;

describe("the protocol session of the playwright driver", () => {
  it("[C44] detaches a frame session opened while its own session was detached", async () => {
    const release = gate();
    let reached!: () => void;
    const creating = new Promise<void>((resolve) => (reached = resolve));
    const root = new FakeCdp();
    const frame = new FakeCdp((method) =>
      method === "Target.getTargetInfo" ? { targetInfo: { targetId: "frame-target" } } : {}
    );
    const main = {};
    const child = {};
    const page = {
      mainFrame: () => main,
      frames: () => [main, child],
      context: () => ({
        newCDPSession: async () => {
          reached();
          await release.wait();
          return frame;
        },
      }),
    };
    const session = new PlaywrightSession(root as unknown as SessionArgs[0], page as unknown as SessionArgs[1]);
    const attaching = session.send("Target.attachToTarget", { targetId: "frame-target" });
    await creating;
    await session.detach();
    expect(root.detached).toBe(1);
    release.open();
    await expect(attaching).rejects.toThrow(/detached/i);
    expect(frame.detached).toBe(1);
  });
});
