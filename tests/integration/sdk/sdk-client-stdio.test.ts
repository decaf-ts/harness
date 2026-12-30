import "reflect-metadata";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";
import {
  HarnessSdkClient,
  type HarnessSdkNotification,
  type HarnessSdkSubscription,
} from "../../../src/backend/sdk/client";
import {
  SDK_PROTOCOL_VERSION,
  SDK_RPC_ERRORS,
  SDK_SERVER_NAME,
  SdkVersionMismatchError,
} from "../../../src/backend/sdk/protocol";
import { describe, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const ROOT = resolve(__dirname, "../../..");
const BUILT_SERVER = resolve(ROOT, "lib/cjs/backend/sdk/server.cjs");
const HAS_BUILT_SERVER = existsSync(BUILT_SERVER);
const SESSION_ID = `sdk-integration-${Date.now()}`;
const STDIO_BOOTSTRAP = `
"use strict";
const { serveSdkStdio } = require(${JSON.stringify(BUILT_SERVER)});
const report = (error) => {
  const message = error && error.stack ? error.stack : String(error);
  process.stderr.write(message + "\\n");
};
serveSdkStdio({
  boot: { persistence: { adapter: "ram", alias: "sdk-integration-" + process.pid } },
  onError: report,
}).catch((error) => {
  report(error);
  process.exit(1);
});
`;

const integrationTest = HAS_BUILT_SERVER ? itReportsOnFailure : it.skip;

async function withTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

describe("SDK stdio integration: real client -> compiled runtime subprocess", () => {
  const reporter = installReporter("integration-sdk-client-stdio");

  void integrationTest(
    "STEP 5 - spawns the runtime subprocess and completes initialize -> ping -> session/prompt (mock) -> session.event -> clean close",
    async () => {
      const report = newReport();
      const client = new HarnessSdkClient({
        command: process.execPath,
        args: ["-e", STDIO_BOOTSTRAP],
        cwd: ROOT,
        initializeTimeoutMs: 60000,
        requestTimeoutMs: 60000,
        shutdownTimeoutMs: 10000,
      });
      let subscription: HarnessSdkSubscription | undefined;
      try {
        subscription = client.subscribeSession(SESSION_ID);

        const init = await withTimeout(
          client.initialize({ provider: "mock", model: "mock" }),
          60000,
          "initialize"
        );
        report.assertToBe(
          SDK_SERVER_NAME,
          init.serverInfo.name,
          "initialize reports the SDK runtime identity"
        );
        report.assertToBe(
          SDK_PROTOCOL_VERSION,
          init.protocolVersion,
          "initialize reports the negotiated protocol version"
        );

        const ping = await withTimeout(client.ping(), 30000, "ping");
        report.assertToBe(true, ping.pong, "ping returns pong true");
        report.assertToBe(
          "number",
          typeof ping.at,
          "ping returns a numeric timestamp"
        );

        const prompt = await withTimeout(
          client.prompt(SESSION_ID, "hello from the sdk client"),
          60000,
          "session/prompt"
        );
        report.assertToBe(
          SESSION_ID,
          prompt.sessionId,
          "prompt echoes the session id"
        );
        report.assertToBe("stop", prompt.finishReason, "mock turn finishes");
        report.assertToContain(
          prompt.text,
          "Mock response",
          "mock provider answer text"
        );
        report.assertToBe(
          true,
          prompt.steps >= 1,
          "prompt reports at least one step"
        );
        report.assertToBe(
          true,
          prompt.events >= 1,
          "prompt reports at least one durable event"
        );

        const notification: HarnessSdkNotification = await withTimeout(
          subscription.next(),
          30000,
          "session.event notification"
        );
        report.assertToBe(
          "session.event",
          notification.method,
          "notification method is session.event"
        );
        report.assertToBe(
          SESSION_ID,
          notification.params.sessionId,
          "notification carries the session id"
        );
        const event = notification.params.event as Record<string, unknown>;
        report.assertToBe(
          "object",
          typeof event,
          "notification carries an event payload"
        );
        report.assertToBe(
          "string",
          typeof event.type,
          "event payload carries a type"
        );
        report.assertToBe(
          "number",
          typeof event.seq,
          "event payload carries a sequence number"
        );

        await withTimeout(client.close(), 30000, "client close");
        report.assertToBe(true, true, "client closes cleanly");

        let afterClose: unknown;
        try {
          await client.ping();
        } catch (error) {
          afterClose = error;
        }
        report.assertToBeDefined(
          afterClose,
          "a request after close rejects instead of hanging"
        );
      } finally {
        subscription?.close();
        await client.close().catch(() => undefined);
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId: SESSION_ID },
      });
    }
  );

  void integrationTest(
    "STEP 2c - the real client maps a -32010 wire rejection to SdkVersionMismatchError",
    async () => {
      const report = newReport();
      const client = new HarnessSdkClient({
        command: process.execPath,
        args: ["-e", STDIO_BOOTSTRAP],
        cwd: ROOT,
        initializeTimeoutMs: 60000,
        shutdownTimeoutMs: 10000,
      });
      try {
        let failure: unknown;
        try {
          await withTimeout(
            client.initialize({ protocolVersion: "2.0.0" }),
            60000,
            "mismatched initialize"
          );
        } catch (error) {
          failure = error;
        }
        report.assertToBe(
          true,
          failure instanceof SdkVersionMismatchError,
          "client maps the wire rejection to SdkVersionMismatchError"
        );
        report.assertToBe(
          SDK_RPC_ERRORS.versionMismatch,
          (failure as SdkVersionMismatchError)?.jsonRpcCode,
          "client mismatch error carries -32010"
        );
      } finally {
        await client.close().catch(() => undefined);
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { versionMismatch: true },
      });
    }
  );
});
