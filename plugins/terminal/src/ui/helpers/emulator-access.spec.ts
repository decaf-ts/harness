import { describe, expect, it, vi } from "vitest";
import { drawReplay } from "./emulator-access";

interface EmulatorBuffer {
  write(data: string, done?: () => void): void;
  buffer: { active: { getLine(row: number): { translateToString(trim: boolean): string } | undefined } };
  dispose(): void;
}

describe("replay", () => {
  it("drops the output still queued in the emulator", async () => {
    const { Terminal } = (await vi.importActual("@xterm/xterm")) as {
      Terminal: new (options: object) => EmulatorBuffer;
    };
    const terminal = new Terminal({ cols: 40, rows: 4, allowProposedApi: true });
    terminal.write("STALE-LIVE-OUTPUT ");
    await new Promise<void>((done) => drawReplay(terminal, "REPLAY", done));
    expect(terminal.buffer.active.getLine(0)?.translateToString(true)).toBe("REPLAY");
    terminal.dispose();
  });
});
