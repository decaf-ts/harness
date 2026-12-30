import "reflect-metadata";
import { PassThrough } from "node:stream";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import {
  JsonRpcLineTransport,
  SDK_PROTOCOL_VERSION,
  SDK_RPC_ERRORS,
  SdkVersionMismatchError,
  isProtocolVersionCompatible,
  negotiateProtocolVersion,
} from "../../../src/backend/sdk/protocol";
import { describe } from "vitest";

interface Frame {
  jsonrpc?: string;
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string };
}

function frame(
  id: string,
  method: string,
  params: Record<string, unknown> = {}
): string {
  return JSON.stringify({ jsonrpc: "2.0", id, method, params });
}

async function waitFor(
  predicate: () => boolean,
  label: string,
  timeoutMs = 2000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function makeTransport(): {
  input: PassThrough;
  output: PassThrough;
  transport: JsonRpcLineTransport;
  requests: Array<{ method: string; params: Record<string, unknown> }>;
  frames: Frame[];
} {
  const input = new PassThrough();
  const output = new PassThrough();
  const transport = new JsonRpcLineTransport(input, output);
  const requests: Array<{ method: string; params: Record<string, unknown> }> =
    [];
  const frames: Frame[] = [];
  let buffer = "";

  output.on("data", (chunk: Buffer | string) => {
    buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline < 0) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      frames.push(JSON.parse(line) as Frame);
    }
  });

  transport.onRequest(async (method, params) => {
    requests.push({ method, params });
    return { echo: method };
  });
  transport.start();

  return { input, output, transport, requests, frames };
}

describe("SDK JSON-RPC line protocol framing (unit)", () => {
  const reporter = installReporter("unit-sdk-protocol");

  void itReportsOnFailure(
    "STEP 1 - multiple frames in one chunk and a split frame parse and answer in order; malformed lines are ignored",
    async () => {
      const report = newReport();
      const harness = makeTransport();
      try {
        harness.input.write(`${frame("r1", "initialize")}\n${frame("r2", "ping")}\n`);
        await waitFor(
          () => harness.frames.length === 2,
          "two responses in one chunk"
        );
        report.assertToEqual(
          ["initialize", "ping"],
          harness.requests.map((request) => request.method),
          "request order within one chunk"
        );
        report.assertToEqual(
          ["r1", "r2"],
          harness.frames.map((item) => item.id),
          "response order within one chunk"
        );

        const splitFrame = frame("r3", "session/prompt", { sessionId: "s1" });
        const midpoint = Math.floor(splitFrame.length / 2);
        harness.input.write(splitFrame.slice(0, midpoint));
        await new Promise((resolve) => setTimeout(resolve, 15));
        report.assertToBe(
          2,
          harness.frames.length,
          "no response is emitted before the newline arrives"
        );
        harness.input.write(`${splitFrame.slice(midpoint)}\n`);
        await waitFor(
          () => harness.frames.length === 3,
          "split-frame response"
        );
        report.assertToBe("r3", harness.frames[2].id, "split frame answered");
        report.assertToBe(
          "session/prompt",
          harness.requests[2].method,
          "split frame method parsed"
        );

        harness.input.write(
          `this line is not json\n{broken\n42\n${frame("r4", "ping")}\n`
        );
        await waitFor(
          () => harness.frames.length === 4,
          "valid frame after malformed lines"
        );
        report.assertToEqual(
          ["r4"],
          harness.frames.slice(3).map((item) => item.id),
          "malformed lines produce no response frames"
        );
        report.assertToEqual(
          ["initialize", "ping", "session/prompt", "ping"],
          harness.requests.map((request) => request.method),
          "only valid requests reach the handler"
        );
      } finally {
        harness.transport.close();
        harness.input.destroy();
        harness.output.destroy();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { frames: harness.frames.length },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a matching major version is accepted while a mismatched major rejects with SdkVersionMismatchError and -32010",
    async () => {
      const report = newReport();
      report.assertToBe(
        "1.2.3",
        negotiateProtocolVersion("1.2.3", "1.0.0"),
        "matching major preserves the requested version"
      );
      report.assertToBe(
        SDK_PROTOCOL_VERSION,
        negotiateProtocolVersion(undefined),
        "missing version defaults to the supported version"
      );
      report.assertToBe(
        "1.0.0",
        negotiateProtocolVersion("", "1.0.0"),
        "empty version defaults to the supported version"
      );
      report.assertToBe(
        true,
        isProtocolVersionCompatible("1.9.0"),
        "1.x is compatible with 1.0.0"
      );
      report.assertToBe(
        false,
        isProtocolVersionCompatible("2.0.0"),
        "2.x is not compatible with 1.0.0"
      );

      let mismatch: unknown;
      try {
        negotiateProtocolVersion("2.0.0", "1.0.0");
      } catch (error) {
        mismatch = error;
      }
      report.assertToBe(
        true,
        mismatch instanceof SdkVersionMismatchError,
        "mismatched major throws SdkVersionMismatchError"
      );
      report.assertToBe(
        SDK_RPC_ERRORS.versionMismatch,
        (mismatch as SdkVersionMismatchError)?.jsonRpcCode,
        "mismatch carries JSON-RPC code -32010"
      );
      report.assertToContain(
        (mismatch as Error)?.message ?? "",
        "mismatch",
        "mismatch message explains the rejection"
      );

      let invalid: unknown;
      try {
        negotiateProtocolVersion("not-a-version", "1.0.0");
      } catch (error) {
        invalid = error;
      }
      report.assertToBe(
        true,
        invalid instanceof SdkVersionMismatchError,
        "non-semver version throws SdkVersionMismatchError"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { sdkProtocolVersion: SDK_PROTOCOL_VERSION },
      });
    }
  );
});
