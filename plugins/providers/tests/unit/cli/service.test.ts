import { afterEach, describe, expect } from "vitest";
import "reflect-metadata";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import type { CliDriver } from "../../../src/cli/backend/CliDriver";
import { openBench, otherDriver, type CliBench } from "./support";

const CLI = join(__dirname, "../../../src/cli");

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sources(join(folder, entry.name)) : [join(folder, entry.name)]
  );
}

describe("CliService", () => {
  let bench: CliBench | undefined;
  const open = async (driver: Partial<CliDriver> = {}): Promise<CliBench> =>
    (bench = await openBench([{ label: "Other", driver: otherDriver(driver) }]));
  const offered = () => bench!.llm.configuredProviders().find(({ id }) => id === "other-cli");
  afterEach(async () => {
    await bench?.close();
    bench = undefined;
  });

  it("C64 another program needs only its driver", async () => {
    const { service } = await open();
    expect(await service.list()).toEqual([
      { id: "other", label: "Other", installed: true, version: "1.0", signedIn: true, account: "me", on: false },
    ]);
    const view = await service.update("other", { on: true });
    expect(view.models.map(({ id }) => id)).toEqual(["small", "large"]);
    expect(await service.quota.read("other")).toMatchObject({ status: "ok", windows: [{ kind: "5h" }] });
    const parts = [];
    const request = { model: "small", messages: [{ role: "user" as const, content: "hello" }] };
    for await (const part of service.conversations.turn("other", request)) parts.push(part);
    expect(parts).toEqual([
      { type: "text", text: "small: hello" },
      { type: "usage", inputTokens: 1, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 },
    ]);

    const naming = sources(CLI)
      .filter((path) => path.endsWith(".ts") && !path.endsWith(".spec.ts"))
      .filter((path) => /claude/i.test(readFileSync(path, "utf8")))
      .map((path) => relative(CLI, path))
      .filter((path) => !path.startsWith(join("backend", "claude")));
    expect(naming).toEqual([join("backend", "drivers.ts")]);
  });

  it("gives every driver the agent text and the project instructions switch", async () => {
    const seen: unknown[] = [];
    const { service } = await open({
      honorsProjectInstructions: true,
      async *turn(request) {
        seen.push(request);
        yield { type: "text", text: request.prompt };
        yield { type: "usage", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
      },
    });
    await service.update("other", { on: true });
    const request = {
      model: "small",
      messages: [{ id: "u-1", role: "user" as const, content: "hello" }],
      agentInstructions: "PERSONA",
      projectInstructions: false,
    };
    for await (const _ of service.conversations.turn("other", request)) void _;
    expect(seen).toEqual([
      expect.objectContaining({
        prompt: "hello",
        agentInstructions: "PERSONA",
        projectInstructions: false,
      }),
    ]);
  });

  it("refuses a turn whose program cannot leave project instructions out", async () => {
    const { service } = await open({ honorsProjectInstructions: false });
    await service.update("other", { on: true });
    await expect(
      (async () => {
        for await (const _ of service.conversations.turn("other", {
          model: "small",
          messages: [{ id: "u-1", role: "user" as const, content: "hello" }],
          projectInstructions: false,
        })) void _;
      })()
    ).rejects.toMatchObject({
      message: expect.stringContaining("project instructions"),
    });
  });

  it("C6 offers the models only while the CLI and the plugin are on", async () => {
    const { service } = await open();
    await service.update("other", { on: true });
    expect(offered()).toMatchObject({
      id: "other-cli",
      label: "Other",
      models: ["small", "large"],
      defaultModel: "small",
    });
    await service.update("other", { models: [{ id: "large" }, { id: "small", enabled: false }] });
    expect(offered()?.models).toEqual(["large"]);
    await service.update("other", { on: false });
    expect(offered()).toBeUndefined();
    await service.update("other", { on: true });
    await bench!.restart();
    expect(offered()?.models).toEqual(["large"]);
    await bench!.service.dispose();
    expect(offered()).toBeUndefined();
  });

  it("stays on when its models cannot be fetched", async () => {
    const { service } = await open({ models: () => Promise.reject(new Error("no answer")) });
    expect(await service.update("other", { on: true })).toMatchObject({ on: true, models: [] });
  });

  it("does not turn on over a provider of the user with the same id", async () => {
    const { service, llm } = await open();
    llm.registerProvider({ kind: "llm-provider", id: "other-cli", models: ["mine"] } as never);
    await expect(service.update("other", { on: true })).rejects.toMatchObject({ code: 409 });
    expect((await service.row("other")).on).toBe(false);
  });

  it("answers the last known login when the program does not tell it", async () => {
    let answer: Awaited<ReturnType<CliDriver["status"]>> = {
      installed: true,
      version: "1.0",
      signedIn: true,
      account: "me",
      plan: "pro",
    };
    const { service } = await open({ status: async () => answer });
    await Promise.all([service.get("other"), service.status("other", "terminal")]);
    answer = { installed: true, stale: true, reason: "unanswered" };
    expect(await service.get("other")).toMatchObject({
      version: "1.0",
      signedIn: true,
      account: "me",
      plan: "pro",
      stale: true,
    });
    // Another login: nothing of the earlier one stays, also after a restart.
    answer = { installed: true, signedIn: true, account: "you" };
    await service.get("other");
    answer = { installed: true, stale: true, reason: "unanswered" };
    const after = await (await bench!.restart()).get("other");
    expect(after).toMatchObject({ signedIn: true, account: "you", stale: true });
    expect(after).not.toHaveProperty("plan");
  });

  it("says that a program did not answer, and not that it is signed out", async () => {
    const { service } = await open({ status: () => Promise.reject(new Error("no answer")) });
    await service.save("other", () => ({ on: true }));
    await expect(service.models.fetch("other")).rejects.toMatchObject({ code: 503 });
    expect(await service.quota.read("other")).toMatchObject({ status: "unavailable" });
  });

  it("asks the program once for two questions at once", async () => {
    let asked = 0;
    const { service } = await open({
      status: async () => {
        asked += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { installed: true, signedIn: true };
      },
    });
    await Promise.all([service.get("other"), service.list(), service.get("other")]);
    expect(asked).toBe(1);
  });

  it("refuses to ask a program that is signed out, and an unknown profile", async () => {
    const { service } = await open({ status: async () => ({ installed: true, signedIn: false }) });
    await service.save("other", () => ({ on: true }));
    await expect(service.quota.read("other")).rejects.toMatchObject({ code: 409 });
    await expect(service.models.fetch("other")).rejects.toMatchObject({ code: 409 });
    await expect(service.quota.read("other", { profile: "../x" })).rejects.toMatchObject({ code: 404 });
  });

  it.each([
    [null],
    [[]],
    [{ surprise: 1 }],
    [{ on: "yes" }],
    [{ way: "fast" }],
    [{ timeLimit: 0 }],
    [{ timeLimit: 1.5 }],
    [{ profile: "x" }],
    [{ models: [{ id: "unknown" }] }],
    [{ mcpServers: [{ name: "a b", url: "https://x.test" }] }],
    [{ mcpServers: [{ name: "a" }] }],
    [{ mcpServers: [{ name: "a", url: "file:///etc/passwd" }] }],
    [{ mcpServers: [{ name: "a", url: "https://me:pass@x.test" }] }],
    [{ mcpServers: [{ name: "a", command: ["x"] }, { name: "a", command: ["y"] }] }],
    [{ environment: [{ name: "A=B", value: "1" }] }],
    [{ environment: [{ name: "A" }] }],
    [{ environment: [{ name: "A", value: "x\0y" }] }],
    [{ environment: [{ name: "A", value: "1" }, { name: "A", value: "2" }] }],
    // A good secret beside a bad field: nothing is stored.
    [{ environment: [{ name: "A", value: "secret", secret: true }], way: "fast" }],
  ])("refuses %j and changes nothing", async (body) => {
    const { service, secrets } = await open();
    await expect(service.update("other", body as never)).rejects.toMatchObject({ code: 400 });
    expect((await service.row("other")).updatedAt).toBe(0);
    expect(secrets.size).toBe(0);
  });

  it("a server named harness_team is refused", async () => {
    const { service } = await open();
    await expect(
      service.update("other", {
        mcpServers: [{ name: "harness_team", command: ["node", "server.js"] }],
      })
    ).rejects.toMatchObject({
      code: 400,
      message: expect.stringContaining("The name harness_team is of the harness"),
    });
  });

  it("removes a secret with its variable, and never makes it plain by itself", async () => {
    const { service, secrets } = await open();
    await service.update("other", { environment: [{ name: "A", value: "hidden", secret: true }] });
    expect([...secrets.values()]).toEqual(["hidden"]);
    expect((await service.row("other")).environment[0]).not.toHaveProperty("value", "hidden");
    await expect(
      service.update("other", { environment: [{ name: "A", secret: false }] })
    ).rejects.toMatchObject({ code: 400 });
    await service.update("other", { environment: [{ name: "A", value: "seen" }] });
    expect(secrets.size).toBe(0);
  });

  it("stores no secret when the row cannot be saved", async () => {
    const { service, secrets } = await open();
    const host = service as unknown as { write: (...args: unknown[]) => Promise<unknown> };
    const original = host.write;
    host.write = () => Promise.reject(new Error("row write failed"));
    try {
      await expect(
        service.update("other", {
          environment: [{ name: "A", value: "hidden", secret: true }],
        })
      ).rejects.toThrow("row write failed");
    } finally {
      host.write = original;
    }
    expect(secrets.size).toBe(0);
  });
});
