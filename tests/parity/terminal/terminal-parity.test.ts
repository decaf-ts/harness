/**
 * Terminal PTY parity contract.
 *
 * The terminal plugin projects the persistent PTY runtime into the upstream
 * controller frame vocabulary. This suite pins the exact field set of every
 * frame (`snapshot|output|state|ack`) and proves every runtime capability
 * (spawn/write/read/screen/signal/resize/kill/list) is reachable through the
 * owner-scoped terminal service.
 */
import { PtyError } from "@decaf-ts/integrations";
import { createTerminalPty, describePosix, pollUntil } from "../../integration/terminal/support";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SNAPSHOT_REQUIRED = [
  "type",
  "sequence",
  "screen",
  "lines",
  "totalLines",
  "info",
  "writable",
];
const SNAPSHOT_OPTIONAL = ["motd"];
const OUTPUT_REQUIRED = [
  "type",
  "sequence",
  "sessionId",
  "text",
  "totalLines",
  "lineBegin",
  "lineEnd",
  "truncated",
];
const STATE_REQUIRED = ["type", "info", "writable"];
const ACK_REQUIRED = ["type", "sessionId", "accepted"];
const ACK_OPTIONAL = ["signal", "targetPgid"];
const INFO_REQUIRED = ["sessionId", "type", "status"];
const INFO_OPTIONAL = ["name", "pid"];

function expectKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): void {
  const allowed = new Set([...required, ...optional]);
  for (const key of required) expect(value).toHaveProperty(key);
  for (const key of Object.keys(value)) {
    expect(allowed.has(key)).toBe(true);
  }
}

function expectInfo(info: Record<string, unknown>): void {
  expectKeys(info, INFO_REQUIRED, INFO_OPTIONAL);
  const status = info.status as Record<string, unknown>;
  if (status.kind === "running") {
    expect(Object.keys(status).sort()).toEqual(["kind", "state"]);
    expect(status.state).toBe("running");
  } else {
    expect(status.kind).toBe("exited");
    expect(Object.keys(status).sort()).toEqual([
      "exitCode",
      "kind",
      "signal",
      "state",
    ]);
  }
}

describePosix("terminal PTY parity contract", () => {
  let service: ReturnType<typeof createTerminalPty>;

  beforeEach(() => {
    service = createTerminalPty();
  });

  afterEach(async () => {
    await service.dispose();
  });

  it("emits snapshot/output/ack/state frames with the exact upstream field sets", async () => {
    const owner = "parity-owner";
    const snapshot = await service.open(owner, { argv: ["cat"] });
    expectKeys(snapshot, SNAPSHOT_REQUIRED, SNAPSHOT_OPTIONAL);
    expect(snapshot.type).toBe("snapshot");
    expectInfo(snapshot.info as unknown as Record<string, unknown>);
    const id = snapshot.info.sessionId;

    const ack = await service.write(owner, id, {
      data: "parity-line",
      submit: true,
      wait: true,
      timeoutMs: 5000,
    });
    expectKeys(ack, ACK_REQUIRED, ACK_OPTIONAL);
    expect(ack.type).toBe("ack");
    expect(ack.accepted).toBe(true);

    await pollUntil(
      async () =>
        (await service.read(owner, id, { offset: 0, count: 50 })).text.includes(
          "parity-line"
        ),
      "parity output to stream"
    );

    const output = await service.read(owner, id, { offset: 0, count: 50 });
    expectKeys(output, OUTPUT_REQUIRED);
    expect(output.type).toBe("output");
    expect(output.text).toContain("parity-line");

    const reconnect = await service.reconnect(owner, id);
    expectKeys(reconnect, SNAPSHOT_REQUIRED, SNAPSHOT_OPTIONAL);
    expectInfo(reconnect.info as unknown as Record<string, unknown>);

    const resized = await service.resize(owner, id, 100, 30);
    expectKeys(resized, STATE_REQUIRED);
    expect(resized.type).toBe("state");
    expectInfo(resized.info as unknown as Record<string, unknown>);
    expect(resized.writable).toBe(true);

    const closed = await service.close(owner, id, "parity close");
    expectKeys(closed, STATE_REQUIRED);
    expect(closed.type).toBe("state");
    expect(closed.writable).toBe(false);
    expect((closed.info as Record<string, unknown>).status).toMatchObject({
      kind: "exited",
      state: "exited",
    });
  });

  it("exposes every PTY runtime capability through the owner-scoped terminal service", async () => {
    expect(typeof service.open).toBe("function");
    expect(typeof service.write).toBe("function");
    expect(typeof service.read).toBe("function");
    expect(typeof service.reconnect).toBe("function");
    expect(typeof service.resize).toBe("function");
    expect(typeof service.signal).toBe("function");
    expect(typeof service.close).toBe("function");
    expect(typeof service.list).toBe("function");

    const owner = "parity-runtime";
    const opened = await service.open(owner, { argv: ["sleep", "30"] });
    const id = opened.info.sessionId;

    const ack = await service.write(owner, id, { data: "", submit: false });
    expectKeys(ack, ACK_REQUIRED, ACK_OPTIONAL);

    const read = await service.read(owner, id, { offset: 0, count: 10 });
    expectKeys(read, OUTPUT_REQUIRED);

    const screen = await service.reconnect(owner, id);
    expectKeys(screen, SNAPSHOT_REQUIRED, SNAPSHOT_OPTIONAL);

    const resized = await service.resize(owner, id, 80, 24);
    expectKeys(resized, STATE_REQUIRED);

    const signalled = await service.signal(owner, id, "SIGINT");
    expectKeys(signalled, ACK_REQUIRED, ACK_OPTIONAL);
    expect(signalled.accepted).toBe(true);
    expect(signalled.signal).toBe("SIGINT");
    if (signalled.targetPgid !== undefined) {
      expect(typeof signalled.targetPgid).toBe("number");
    }

    const listed = await service.list(owner);
    expect(listed.map((item) => item.sessionId)).toEqual([id]);
    expectInfo(listed[0] as unknown as Record<string, unknown>);
    expect(await service.hasOwnerActivity(owner)).toBe(true);

    // Owner scoping is enforced through the projection too.
    expect(await service.list("parity-other")).toEqual([]);
    await expect(service.reconnect("parity-other", id)).rejects.toBeInstanceOf(
      PtyError
    );

    const closed = await service.close(owner, id, "parity teardown");
    expectKeys(closed, STATE_REQUIRED);
    expect(await service.list(owner)).toEqual([]);
  });
});
