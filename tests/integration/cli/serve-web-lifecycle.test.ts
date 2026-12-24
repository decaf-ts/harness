import "reflect-metadata";
import net from "node:net";
import { existsSync } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

const ROOT = resolve(__dirname, "../../..");
const LAUNCHER = resolve(ROOT, "bin/harness.cjs");
const BUILT_CLI = resolve(ROOT, "lib/cjs/backend/cli/bin.cjs");
// Booting through the real launcher needs the compiled CLI; report it as a
// build-gated skip on a fresh checkout before `npm run build`, never as a
// false failure of this sub-phase.
const HAS_BUILT_CLI = existsSync(BUILT_CLI);

interface SpawnedServer {
  port: number;
  child: ChildProcess;
  readStdout: () => string;
  readStderr: () => string;
}

function freePort(): Promise<number> {
  return new Promise<number>((resolvePort, rejectPort) => {
    const server = net.createServer();
    server.once("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        rejectPort(new Error("could not resolve an ephemeral TCP port"));
        return;
      }
      const port = address.port;
      server.close(() => resolvePort(port));
    });
  });
}

async function bootServer(command: "serve" | "web"): Promise<SpawnedServer> {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [LAUNCHER, command, "--port", String(port), "--persistence", "ram"],
    { cwd: ROOT, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );

  let stdout = "";
  let stderr = "";
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr!.on("data", (chunk: string) => {
    stderr += chunk;
  });

  try {
    await new Promise<void>((resolveListening, rejectListening) => {
      let settled = false;
      const finish = (error?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poll);
        child.off("close", onExit);
        if (error) rejectListening(error);
        else resolveListening();
      };
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              `${command} did not report listening within the timeout: ${stderr.slice(
                -1500
              )}`
            )
          ),
        90000
      );
      const poll = setInterval(() => {
        if (/listening on/.test(stdout)) finish();
      }, 100);
      const onExit = (code: number | null, signal: string | null): void =>
        finish(
          new Error(
            `${command} exited before listening (code=${String(
              code
            )}, signal=${String(signal)}): ${stderr.slice(-1500)}`
          )
        );
      child.once("close", onExit);
    });
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
    throw error;
  }

  return {
    port,
    child,
    readStdout: () => stdout,
    readStderr: () => stderr,
  };
}

function connectTcp(port: number): Promise<void> {
  return new Promise<void>((resolveConnect, rejectConnect) => {
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.end();
      resolveConnect();
    });
    socket.once("error", rejectConnect);
    socket.setTimeout(10000, () => {
      socket.destroy();
      rejectConnect(new Error(`TCP connect to port ${port} timed out`));
    });
  });
}

function waitForExit(
  child: ChildProcess,
  timeoutMs: number
): Promise<{ code: number | null; signal: string | null }> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }
  return new Promise((resolveExit, rejectExit) => {
    const timer = setTimeout(
      () => rejectExit(new Error("server did not exit after SIGTERM")),
      timeoutMs
    );
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolveExit({ code, signal });
    });
  });
}

async function canRebind(port: number): Promise<boolean> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const rebound = await new Promise<boolean>((resolveRebind) => {
      const server = net.createServer();
      server.once("error", () => resolveRebind(false));
      server.listen(port, "127.0.0.1", () => server.close(() => resolveRebind(true)));
    });
    if (rebound) return true;
    await new Promise((next) => setTimeout(next, 100));
  }
  return false;
}

describe("integration: serve/web lifecycle through the real launcher", () => {
  (["serve", "web"] as const).forEach((command) => {
    const suite = HAS_BUILT_CLI ? itReportsOnFailure : it.skip;
    void suite(
      `${command} boots on a free port, accepts TCP, prints its URL and shuts down on SIGTERM with no orphan listener`,
      async () => {
        const server = await bootServer(command);
        try {
          const out = server.readStdout();
          const urlMatch = out.match(/listening on (http:\/\/\S+)/);
          expect(urlMatch).not.toBeNull();
          const url = urlMatch![1];

          const profile = command === "serve" ? "base" : "web";
          expect(out).toContain(`harness ${profile} listening on`);
          expect(url.endsWith(`:${server.port}`)).toBe(true);

          await connectTcp(server.port);

          server.child.kill("SIGTERM");
          const { code, signal } = await waitForExit(server.child, 60000);

          // The serve/web command installs a graceful SIGTERM handler and
          // prints this line before closing the Nest application.
          expect(server.readStdout()).toContain(
            "received SIGTERM, shutting down"
          );
          // Nest's enableShutdownHooks re-raises the signal after the graceful
          // close, so a signal-terminated process (code null, signal SIGTERM)
          // is the expected clean outcome; an explicit 0 is equally valid.
          expect(code === 0 || signal === "SIGTERM").toBe(true);

          // No orphan listener: the port is immediately usable again once the
          // graceful shutdown has completed.
          await expect(canRebind(server.port)).resolves.toBe(true);
        } finally {
          if (server.child.exitCode === null && server.child.signalCode === null) {
            server.child.kill("SIGKILL");
          }
        }
      }
    );
  });
});
