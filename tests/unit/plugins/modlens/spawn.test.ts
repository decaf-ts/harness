import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  commandAvailable,
  runFixedCommand,
} from "../../../../plugins/modlens/src/util/spawn";
import { ModlensProviderError } from "../../../../plugins/modlens/src/errors";
import {
  removeDir,
  sleep,
  tempDir,
} from "../../core/tools/support";
import { describe, it, expect } from "vitest";

function node(args: string[]): {
  command: string;
  args: string[];
  cwd: string;
} {
  return { command: process.execPath, args, cwd: process.cwd() };
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("modlens fixed command runner", () => {
  it("passes argv as an array with no shell interpretation", async () => {
    const { stdout } = await runFixedCommand(
      "probe",
      node([
        "-e",
        "process.stdout.write(process.argv.slice(1).join('|'))",
        "hello world",
        "$(echo injected)",
      ]),
      10000
    );

    expect(stdout).toBe("hello world|$(echo injected)");
    expect(stdout).not.toContain("injected\n");
    expect(stdout).not.toContain("hello world|injected");
  });

  it("resolves the child's stdout and stderr", async () => {
    const result = await runFixedCommand(
      "probe",
      node([
        "-e",
        "process.stdout.write('out');process.stderr.write('err')",
      ]),
      10000
    );

    expect(result.stdout).toBe("out");
    expect(result.stderr).toBe("err");
  });

  it("forwards only the scrubbed environment, never HARNESS__ keys or secrets", async () => {
    process.env.MODLENS_TEST_PRIVATE_TOKEN = "TOP_SECRET_VALUE";
    process.env.HARNESS__MODLENS_TEST = "1";
    try {
      const { stdout } = await runFixedCommand(
        "probe",
        node([
          "-e",
          "process.stdout.write(JSON.stringify({keys:Object.keys(process.env),token:process.env.MODLENS_TEST_PRIVATE_TOKEN??'missing'}))",
        ]),
        10000
      );

      const parsed = JSON.parse(stdout) as {
        keys: string[];
        token: string;
      };
      expect(parsed.token).toBe("missing");
      expect(parsed.keys).not.toContain("MODLENS_TEST_PRIVATE_TOKEN");
      expect(parsed.keys).not.toContain("HARNESS__MODLENS_TEST");
      expect(parsed.keys.some((key) => key.startsWith("HARNESS__"))).toBe(false);
      expect(stdout).not.toContain("TOP_SECRET_VALUE");
      if (process.env.PATH) {
        expect(parsed.keys).toContain("PATH");
      }
    } finally {
      delete process.env.MODLENS_TEST_PRIVATE_TOKEN;
      delete process.env.HARNESS__MODLENS_TEST;
    }
  });

  it("redacts token shapes from an unexplained non-zero exit", async () => {
    let error: unknown;
    try {
      await runFixedCommand(
        "probe",
        node([
          "-e",
          "process.stderr.write('failed with sk-abcdefghijklmnop');process.exit(1)",
        ]),
        10000
      );
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ModlensProviderError);
    const message = (error as Error).message;
    expect(message).toContain("failed with code 1");
    expect(message).toContain("[redacted]");
    expect(message).not.toContain("sk-abcdefghijklmnop");
  });

  it("rejects a non-array argv before spawning", async () => {
    await expect(
      runFixedCommand(
        "probe",
        {
          command: process.execPath,
          args: "-e 1" as unknown as string[],
          cwd: process.cwd(),
        },
        1000
      )
    ).rejects.toThrow("Provider argv must be an array");
  });

  it("reports a missing provider binary instead of hanging", async () => {
    await expect(
      runFixedCommand(
        "probe",
        {
          command: `/nonexistent/modlens-probe-${process.pid}`,
          args: [],
          cwd: process.cwd(),
        },
        1000
      )
    ).rejects.toThrow("Provider CLI not found");
  });

  it("times out a SIGTERM-ignoring child, then escalates to SIGKILL", async () => {
    const root = await tempDir("harness-modlens-spawn-kill-");
    const pidFile = join(root, "child.pid");
    try {
      const script = [
        "const fs=require('node:fs')",
        "fs.writeFileSync(process.argv[1],String(process.pid))",
        "process.on('SIGTERM',()=>{})",
        "setInterval(()=>{},1000)",
      ].join(";");

      await expect(
        runFixedCommand("probe", node(["-e", script, pidFile]), 300)
      ).rejects.toThrow("timed out after 300 ms");

      const pid = Number.parseInt((await readFile(pidFile, "utf8")).trim(), 10);
      expect(Number.isFinite(pid)).toBe(true);
      expect(processExists(pid)).toBe(true);

      await sleep(2600);
      expect(processExists(pid)).toBe(false);
    } finally {
      await removeDir(root);
    }
  });
});

describe("modlens command availability", () => {
  it("finds the running node executable by absolute and PATH lookup", () => {
    expect(commandAvailable(process.execPath)).toBe(true);
    expect(commandAvailable("node")).toBe(true);
  });

  it("returns false for an empty or missing command", () => {
    expect(commandAvailable("")).toBe(false);
    expect(commandAvailable(`definitely-not-a-command-${process.pid}`)).toBe(false);
    expect(commandAvailable(`/nonexistent/${process.pid}`)).toBe(false);
  });
});
