/**
 * Integration contract for the terminal plugin PTY parity service.
 *
 * Drives the real terminal frame projection over the working-tree persistent PTY
 * registry: open -> snapshot, write -> ack, read -> paginated output, reconnect
 * -> monotonic snapshot, resize -> state, close -> exited state, plus owner
 * isolation. No transport is mocked.
 */
import { PtyError } from "@decaf-ts/integrations";
import { createTerminalPty, describePosix, pollUntil } from "./support";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describePosix("TerminalPtyService PTY parity integration", () => {
  let service: ReturnType<typeof createTerminalPty>;

  beforeEach(() => {
    service = createTerminalPty();
  });

  afterEach(async () => {
    await service.dispose();
  });

  it("projects open/write/read/reconnect/resize/close into the terminal frame vocabulary", async () => {
    const owner = "owner-contract";
    const opened = await service.open(owner, { argv: ["cat"] });

    expect(opened.type).toBe("snapshot");
    expect(typeof opened.sequence).toBe("number");
    expect(typeof opened.screen).toBe("string");
    expect(Array.isArray(opened.lines)).toBe(true);
    expect(typeof opened.totalLines).toBe("number");
    expect(opened.writable).toBe(true);
    expect(opened.info.status.kind).toBe("running");
    expect(opened.info.status.state).toBe("running");
    const id = opened.info.sessionId;

    const ack = await service.write(owner, id, {
      data: "contract-hello",
      submit: true,
      wait: true,
      timeoutMs: 5000,
    });
    expect(ack).toEqual({ type: "ack", sessionId: id, accepted: true });

    await pollUntil(
      async () =>
        (
          await service.read(owner, id, { offset: 0, count: 50 })
        ).text.includes("contract-hello"),
      "the written text to appear in the output frame"
    );

    const output = await service.read(owner, id, { offset: 0, count: 50 });
    expect(output.type).toBe("output");
    expect(output.sessionId).toBe(id);
    expect(output.text).toContain("contract-hello");
    expect(output.lineBegin).toBe(0);
    expect(output.lineEnd).toBeGreaterThanOrEqual(1);
    expect(output.totalLines).toBeGreaterThanOrEqual(1);
    expect(typeof output.sequence).toBe("number");
    expect(typeof output.truncated).toBe("boolean");

    const reconnect = await service.reconnect(owner, id);
    expect(reconnect.type).toBe("snapshot");
    expect(reconnect.screen).toContain("contract-hello");
    expect(reconnect.lines.join("\n")).toContain("contract-hello");
    expect(reconnect.sequence).toBeGreaterThanOrEqual(output.sequence);
    expect(reconnect.writable).toBe(true);
    expect(reconnect.info.status.kind).toBe("running");

    await service.write(owner, id, {
      data: "second-line",
      submit: true,
      wait: true,
      timeoutMs: 5000,
    });
    await pollUntil(
      async () =>
        (await service.reconnect(owner, id)).screen.includes("second-line"),
      "reconnect to replay the second line"
    );
    const reconnect2 = await service.reconnect(owner, id);
    expect(reconnect2.sequence).toBeGreaterThan(reconnect.sequence);
    expect(reconnect2.screen).toContain("second-line");

    const state = await service.resize(owner, id, 100, 30);
    expect(state.type).toBe("state");
    expect(state.info.sessionId).toBe(id);
    expect(state.writable).toBe(true);
    expect(state.info.status.kind).toBe("running");

    const closed = await service.close(owner, id, "contract test");
    expect(closed.type).toBe("state");
    expect(closed.writable).toBe(false);
    expect(closed.info.status.kind).toBe("exited");

    await expect(service.reconnect(owner, id)).rejects.toBeInstanceOf(PtyError);
  });

  it("enforces owner isolation across the projected surface", async () => {
    const opened = await service.open("owner-a", { argv: ["cat"] });
    const id = opened.info.sessionId;

    expect(await service.list("owner-b")).toEqual([]);
    expect(await service.hasOwnerActivity("owner-b")).toBe(false);
    await expect(service.reconnect("owner-b", id)).rejects.toBeInstanceOf(
      PtyError
    );

    expect(await service.hasOwnerActivity("owner-a")).toBe(true);
    const owned = await service.list("owner-a");
    expect(owned.map((item) => item.sessionId)).toEqual([id]);

    await service.close("owner-a", id);
    expect(await service.list("owner-a")).toEqual([]);
  });
});
