import "reflect-metadata";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WebFetchTool } from "../../../../src/backend/core/tools/builtin/web-fetch.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { HarnessError } from "../../../../src/shared/errors";
import { captureRejection } from "../helpers";
import { installReporter, newReport, submitReport } from "./support";
import { describe, beforeEach, afterEach } from "vitest";

describe("built-in web_fetch tool against a loopback server", () => {
  const reporter = installReporter("unit-tool-web-fetch");
  let server: Server;
  let baseUrl: string;
  const context: ToolExecutionContext = {
    sessionId: "web-session",
    workspaceRoot: process.cwd(),
    workingDirectory: process.cwd(),
  };

  beforeEach(async () => {
    server = createServer((request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end(`hello-from-loopback:${request.url}`);
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve())
    );
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  });

  void itReportsOnFailure(
    "STEP 1 - web_fetch reads an allowlisted loopback host",
    async () => {
      const report = newReport();
      const tool = new WebFetchTool({
        allowlist: ["127.0.0.1"],
        timeoutMs: 5000,
      });

      const output = await tool.execute({ url: `${baseUrl}/hello` }, context);

      report.assertToContain(output.content, "status: 200", "status line");
      report.assertToContain(
        output.content,
        "hello-from-loopback:/hello",
        "body"
      );
      report.assertToBe(200, output.meta?.status, "status meta");
      report.assertToBe(baseUrl + "/hello", output.meta?.url, "url meta");

      await submitReport(reporter, report, {
        status: 200,
        data: { content: output.content },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - web_fetch denies a non-allowlisted host before any network call",
    async () => {
      const report = newReport();
      const tool = new WebFetchTool({ allowlist: ["allowed.example"] });

      const error = await captureRejection(
        tool.execute({ url: `${baseUrl}/blocked` }, context)
      );

      report.assertToBe(
        true,
        error instanceof HarnessError,
        "denied host is HarnessError"
      );
      report.assertToContain(
        (error as Error).message,
        "not in the configured allowlist",
        "denied host message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
