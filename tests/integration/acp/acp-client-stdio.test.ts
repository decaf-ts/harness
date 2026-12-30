import "reflect-metadata";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";
import {
  HarnessAcpClient,
  type HarnessAcpSubscription,
} from "../../../src/backend/acp/client";
import {
  ACP_PROTOCOL_VERSION,
  ACP_SERVER_NAME,
} from "../../../src/backend/acp/protocol";
import { describe, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

const ROOT = resolve(__dirname, "../../..");
const BUILT_SERVER = resolve(ROOT, "lib/cjs/backend/acp/server.cjs");
const HAS_BUILT_SERVER = existsSync(BUILT_SERVER);
const STDIO_BOOTSTRAP = `
"use strict";
const { serveAcpStdio } = require(${JSON.stringify(BUILT_SERVER)});
const report = (error) => {
  const message = error && error.stack ? error.stack : String(error);
  process.stderr.write(message + "\\n");
};
serveAcpStdio({
  boot: { persistence: { adapter: "ram", alias: "acp-integration-" + process.pid } },
  provider: "mock",
  model: "mock",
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

interface Frame {
  jsonrpc?: string;
  id?: string | number;
  method?: string;
  params?: Record<string, any>;
  result?: Record<string, any>;
  error?: { code: number; message: string };
}

interface RawFlowResult {
  frames: Frame[];
  exitCode: number | null;
  stderr: string;
}

function driveRawStdio(): Promise<RawFlowResult> {
  const child = spawn(process.execPath, ["-e", STDIO_BOOTSTRAP], {
    cwd: ROOT,
    // The runner's setup sets a private HARNESS__HOME: the child inherits it or reads the home of the user.
    env: { ...process.env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  return new Promise<RawFlowResult>((resolvePromise, rejectPromise) => {
    const frames: Frame[] = [];
    let outBuffer = "";
    let stderr = "";
    let sentNew = false;
    let sentPrompt = false;
    let parseFailure: Error | undefined;
    let settled = false;
    const settle = (error?: Error, result?: RawFlowResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) rejectPromise(error);
      else resolvePromise(result as RawFlowResult);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // child may already be gone
      }
      settle(new Error("raw ACP stdio flow timed out after 120000ms"));
    }, 120000);
    timer.unref?.();

    child.on("error", (error) => settle(error));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      outBuffer += chunk;
      for (;;) {
        const newline = outBuffer.indexOf("\n");
        if (newline < 0) break;
        const line = outBuffer.slice(0, newline).trim();
        outBuffer = outBuffer.slice(newline + 1);
        if (!line) continue;
        let frame: Frame;
        try {
          frame = JSON.parse(line) as Frame;
        } catch (error) {
          parseFailure =
            error instanceof Error ? error : new Error(String(error));
          try {
            child.kill("SIGKILL");
          } catch {
            // child may already be gone
          }
          settle(
            new Error(
              `non-JSON line on ACP stdout: ${JSON.stringify(line.slice(0, 200))}`
            )
          );
          return;
        }
        frames.push(frame);
        if (frame.id === "init" && frame.result) {
          child.stdin.write(
            `${JSON.stringify({
              jsonrpc: "2.0",
              id: "new",
              method: "session/new",
              params: { cwd: ROOT, mcpServers: [] },
            })}\n`
          );
        } else if (frame.id === "new" && frame.result) {
          if (!sentNew) {
            sentNew = true;
            child.stdin.write(
              `${JSON.stringify({
                jsonrpc: "2.0",
                id: "prompt",
                method: "session/prompt",
                params: {
                  sessionId: frame.result.sessionId,
                  prompt: [{ type: "text", text: "hello over raw stdio" }],
                },
              })}\n`
            );
          }
        } else if (frame.id === "prompt" && frame.result) {
          if (!sentPrompt) {
            sentPrompt = true;
            child.stdin.end();
          }
        }
      }
    });
    child.on("close", (code) => {
      if (parseFailure) {
        settle(
          new Error(`ACP stdout carried a non-JSON line: ${parseFailure.message}`)
        );
        return;
      }
      settle(undefined, { frames, exitCode: code, stderr });
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: "init",
        method: "initialize",
        params: { protocolVersion: 1 },
      })}\n`
    );
  });
}

describe("ACP stdio integration: real client -> compiled runtime subprocess", () => {
  const reporter = installReporter("integration-acp-client-stdio");

  void integrationTest(
    "STEP 4a - spawns the ACP profile and completes initialize -> session/new -> session/prompt -> session/update then exits 0 on stdin EOF",
    async () => {
      const report = newReport();
      const client = new HarnessAcpClient({
        command: process.execPath,
        args: ["-e", STDIO_BOOTSTRAP],
        cwd: ROOT,
        initializeTimeoutMs: 120000,
        requestTimeoutMs: 120000,
      });
      let subscription: HarnessAcpSubscription | undefined;
      try {
        const init = await withTimeout(
          client.initialize({ protocolVersion: 1 }),
          120000,
          "initialize"
        );
        report.assertToBe(
          ACP_PROTOCOL_VERSION,
          init.protocolVersion,
          "initialize reports ACP protocol version 1"
        );
        report.assertToBe(
          ACP_SERVER_NAME,
          init.agentInfo.name,
          "initialize reports the decaf-harness-acp identity"
        );
        report.assertToBe(
          "object",
          typeof init.agentCapabilities,
          "initialize reports agentCapabilities"
        );
        report.assertToBe(
          true,
          Array.isArray(init.authMethods),
          "initialize reports authMethods"
        );

        const session = await withTimeout(
          client.newSession({ cwd: ROOT, mcpServers: [] }),
          120000,
          "session/new"
        );
        report.assertToBe(
          "string",
          typeof session.sessionId,
          "session/new returns a string sessionId"
        );
        report.assertToBe(
          true,
          session.sessionId.length > 0,
          "session/new returns a non-empty sessionId"
        );

        subscription = client.subscribeSession(session.sessionId);

        const prompt = await withTimeout(
          client.prompt({
            sessionId: session.sessionId,
            prompt: [{ type: "text", text: "hello from the acp client" }],
          }),
          120000,
          "session/prompt"
        );
        report.assertToBe(
          "end_turn",
          prompt.stopReason,
          "session/prompt returns stopReason end_turn"
        );

        const notification = await withTimeout(
          subscription.next(),
          30000,
          "session/update notification"
        );
        report.assertToBe(
          "session/update",
          notification.method,
          "notification method is session/update"
        );
        const params = notification.params as Record<string, any>;
        report.assertToBe(
          session.sessionId,
          params.sessionId,
          "session/update carries the session id"
        );
        report.assertToBe(
          "agent_message_chunk",
          params.update?.sessionUpdate,
          "session/update carries an agent_message_chunk"
        );
        report.assertToBe(
          "text",
          params.update?.content?.type,
          "agent_message_chunk content is a text block"
        );
        report.assertToBe(
          "string",
          typeof params.update?.content?.text,
          "agent_message_chunk content carries text"
        );
        report.assertToBe(
          true,
          (params.update?.content?.text as string).length > 0,
          "agent_message_chunk text is non-empty"
        );

        await withTimeout(client.close(), 30000, "client close");
        const exitCode = (
          client as unknown as { exitCode?: number | null }
        ).exitCode;
        report.assertToBe(
          0,
          exitCode,
          "the ACP subprocess exits 0 on stdin EOF"
        );
      } finally {
        subscription?.close();
        await client.close().catch(() => undefined);
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { transport: "stdio" },
      });
    }
  );

  void integrationTest(
    "STEP 4b - stdout carries only JSON-RPC 2.0 frames through the full flow and the subprocess exits 0",
    async () => {
      const report = newReport();
      const result = await driveRawStdio();
      try {
        report.assertToBe(
          0,
          result.exitCode,
          "the ACP subprocess exits 0 on stdin EOF"
        );

        report.assertToBe(
          true,
          result.frames.length > 0,
          "stdout produced JSON-RPC frames"
        );
        const nonJsonRpc = result.frames.filter(
          (frame) => frame.jsonrpc !== "2.0"
        );
        report.assertToBe(
          0,
          nonJsonRpc.length,
          "every non-empty stdout line is a JSON-RPC 2.0 frame"
        );

        const init = result.frames.find((frame) => frame.id === "init");
        report.assertToBe(
          ACP_PROTOCOL_VERSION,
          init?.result?.protocolVersion,
          "initialize response carries protocolVersion 1"
        );
        report.assertToBe(
          ACP_SERVER_NAME,
          init?.result?.agentInfo?.name,
          "initialize response carries the ACP agent identity"
        );

        const session = result.frames.find((frame) => frame.id === "new");
        report.assertToBe(
          "string",
          typeof session?.result?.sessionId,
          "session/new response carries a sessionId"
        );

        const prompt = result.frames.find((frame) => frame.id === "prompt");
        report.assertToBe(
          "end_turn",
          prompt?.result?.stopReason,
          "session/prompt response carries stopReason end_turn"
        );

        const updates = result.frames.filter(
          (frame) => frame.method === "session/update"
        );
        report.assertToBe(
          true,
          updates.length >= 1,
          "at least one session/update frame was streamed"
        );
        const messageChunk = updates.find(
          (frame) =>
            (frame.params?.update as Record<string, any>)?.sessionUpdate ===
            "agent_message_chunk"
        );
        report.assertToBeDefined(
          messageChunk,
          "an agent_message_chunk session/update frame was streamed"
        );
        report.assertToBe(
          "string",
          typeof (
            (messageChunk?.params?.update as Record<string, any>)?.content as
              | Record<string, any>
              | undefined
          )?.text,
          "agent_message_chunk frame carries text content"
        );
      } finally {
        // no infrastructure to tear down: the subprocess already exited
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { frames: result.frames.length, exitCode: result.exitCode },
      });
    }
  );
});
