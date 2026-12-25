import { afterEach, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ModelService } from "@decaf-ts/core";
import { claudeEnvironment } from "../../../src/cli/backend/claude/environment";
import { signInCommand } from "../../../src/cli/backend/claude/status";
import { CliProfile, cliProfileKey } from "../../../src/cli/shared/models/CliProfile";
import { CliSession, cliSessionKey } from "../../../src/cli/shared/models/CliSession";
import { openBench, type CliBench } from "./support";
import { FAKE_LOGIN, type FakeClaude } from "../../../../../tests/integration/server/fixtures/fake-claude";

describe("the profiles of a CLI", () => {
  let bench: CliBench;
  let fake: FakeClaude;

  beforeEach(async () => {
    bench = await openBench();
    fake = bench.install();
  });
  afterEach(() => bench.close());

  const profiles = () => bench.service.profiles;
  const folder = (id: string) => join(bench.root, "harness", "cli", "claude", id);
  const create = async (name: string) => (await profiles().create("claude", name)).id;
  const makeDefault = (id: string) => profiles().update("claude", id, { isDefault: true });

  /** What the user does in a terminal: signs the profile in to an account. */
  const signIn = (id: string, email: string) => {
    fake.set({ login: { ...FAKE_LOGIN, email } });
    execFileSync(fake.path, ["auth", "login"], { env: { CLAUDE_CONFIG_DIR: folder(id) } });
    fake.set({});
  };

  /** The row a turn leaves: the conversation started with this profile. */
  const startedWith = (conversation: string, profile: string) =>
    ModelService.forModel<CliSession, ModelService<CliSession>>(CliSession).create(
      new CliSession({
        id: cliSessionKey("claude", conversation),
        cli: "claude",
        sessionId: conversation,
        profile,
        nativeId: `native-${conversation}`,
        updatedAt: 1,
      })
    );

  /** Every start of the program that is not a question about its state. */
  const otherStarts = () =>
    fake
      .calls()
      .map(({ args }) => args.join(" "))
      .filter((args) => args !== "--version" && args !== "auth status --json");

  it("C42 the terminal profile uses the login where it is", async () => {
    expect(await profiles().list("claude")).toEqual([
      expect.objectContaining({ id: "terminal", name: "terminal", isDefault: true }),
    ]);
    expect(await profiles().login("claude", "terminal")).toEqual({});
    const config = await bench.service.config("claude");
    expect([config.profile, config.folder, config.token]).toEqual(["terminal", undefined, undefined]);
    // Linux, macOS and Windows: nothing is added to where the program looks by itself.
    for (const inherited of [
      { HOME: "/home/person" },
      { HOME: "/Users/person" },
      { USERPROFILE: "C:\\Users\\person" },
    ] as Array<Record<string, string>>) {
      expect(claudeEnvironment({ inherited, variables: {} })).toEqual(inherited);
    }
    for (const os of ["linux", "darwin", "win32"] as const) {
      expect(signInCommand(undefined, os)).toBe("claude auth login");
    }
    expect(existsSync(join(bench.root, "harness", "cli"))).toBe(false);
    expect(existsSync(join(bench.root, "home"))).toBe(false);
  });

  it("C17 leaves an expired login to the next conversation: the profiles", async () => {
    const id = await create("Work");
    signIn(id, "work@example.test");
    await profiles().list("claude");
    const expired = JSON.stringify({
      claudeAiOauth: { expiresAt: Date.now() - 1000, refreshToken: "not-a-token" },
    });
    mkdirSync(join(bench.root, "home", ".claude"), { recursive: true });
    writeFileSync(join(bench.root, "home", ".claude", ".credentials.json"), expired);
    writeFileSync(join(folder(id), ".credentials.json"), expired);
    fake.forget();

    const listed = await profiles().list("claude");
    expect(listed).toEqual([
      expect.objectContaining({ id: "terminal", account: "person@example.test", stale: true }),
      expect.objectContaining({
        id,
        signedIn: true,
        account: "work@example.test",
        stale: true,
        reason: "renewal",
      }),
    ]);
    // The message is let through: it is the one that renews the login.
    await makeDefault(id);
    (await profiles().use("claude", "new")).release();
    expect(fake.calls()).toEqual([]);
  });

  it("C46 refuses a repeated login", async () => {
    const first = await create("First");
    const second = await create("Second");
    signIn(first, "work@example.test");
    signIn(second, "work@example.test");
    const listed = await profiles().list("claude");
    expect(listed.map(({ name, repeated }) => [name, repeated ?? false])).toEqual([
      ["terminal", false],
      ["First", false],
      ["Second", true],
    ]);

    await makeDefault(second);
    await expect(profiles().use("claude", "one")).rejects.toMatchObject({
      code: 409,
      message: expect.stringContaining('"Second" has the same login as "First"'),
    });
    await makeDefault(first);
    (await profiles().use("claude", "one")).release();
    // The refused message holds nothing.
    await expect(profiles().remove("claude", second)).resolves.toBeUndefined();
    // The login of this computer counts as a profile too.
    const same = await create("Same as the computer");
    signIn(same, FAKE_LOGIN.email);
    await makeDefault(same);
    await expect(profiles().use("claude", "two")).rejects.toMatchObject({ code: 409 });
  });

  it("C46 refuses a repeated login only while the earlier profile is still signed in", async () => {
    const first = await create("First");
    const second = await create("Second");
    signIn(first, "work@example.test");
    signIn(second, "work@example.test");
    const listed = await profiles().list("claude");
    expect(listed.find(({ id }) => id === first)?.signedIn).toBe(true);
    // Set the default while both are still signed in, so the last stored row of the first says so.
    await makeDefault(second);
    rmSync(join(folder(first), "fake-login.json"));

    const use = await profiles().use("claude", "one");
    expect(use.profile).toBe(second);
    use.release();
  });

  it("C37 orders profiles by creation, also when the base36 stamp grows", async () => {
    const repo = ModelService.forModel<CliProfile, ModelService<CliProfile>>(CliProfile);
    for (const [profile, name, updatedAt] of [
      ["pz123456", "First", 1],
      ["p100123456", "Second", 2],
    ] as const) {
      await repo.create(
        new CliProfile({
          id: cliProfileKey("claude", profile),
          cli: "claude",
          profile,
          name,
          updatedAt,
        })
      );
    }
    expect((await profiles().list("claude")).map(({ id }) => id)).toEqual([
      "terminal",
      "pz123456",
      "p100123456",
    ]);
  });

  it("C47 a conversation keeps its profile", async () => {
    const work = await create("Work");
    signIn(work, "work@example.test");
    const before = await profiles().use("claude", "old");
    expect([before.profile, before.session]).toEqual(["terminal", undefined]);
    before.release();
    await startedWith("old", "terminal");

    await makeDefault(work);
    const added = await profiles().use("claude", "new");
    const kept = await profiles().use("claude", "old");
    const none = await profiles().use("claude");
    expect([added.profile, kept.profile, none.profile]).toEqual([work, "terminal", work]);
    expect(kept.session?.nativeId).toBe("native-old");
    expect(added.session).toBeUndefined();
  });

  it("C48 never runs on another login", async () => {
    const work = await create("Work");
    await startedWith("one", work);
    fake.forget();
    await expect(profiles().use("claude", "one")).rejects.toMatchObject({
      code: 409,
      message: expect.stringContaining('"Work" is signed out'),
    });
    expect(otherStarts()).toEqual([]);
    expect(fake.calls().map(({ env }) => env.CLAUDE_CONFIG_DIR)).toEqual([folder(work), folder(work)]);
    expect(bench.service.processes.size).toBe(0);
  });

  it("C72 moves the conversation of a removed profile", async () => {
    const gone = await create("Gone");
    signIn(gone, "gone@example.test");
    await startedWith("one", gone);
    await profiles().remove("claude", gone);
    const moved = await profiles().use("claude", "one");
    // No session to resume: the CLI is given the earlier conversation.
    expect([moved.profile, moved.session]).toEqual(["terminal", undefined]);
    moved.release();
  });

  it("C49 keeps a profile that is answering a conversation", async () => {
    const work = await create("Work");
    signIn(work, "work@example.test");
    await startedWith("one", work);
    const first = await profiles().use("claude", "one");
    const second = await profiles().use("claude", "one");
    await expect(profiles().remove("claude", work)).rejects.toMatchObject({ code: 409 });
    first.release();
    first.release();
    await expect(profiles().remove("claude", work)).rejects.toMatchObject({ code: 409 });
    second.release();
    await profiles().remove("claude", work);
    expect(existsSync(folder(work))).toBe(false);
  });

  it("C49 removes no folder a link leads to", async () => {
    const work = await create("Work");
    const other = await create("Other");
    const outside = join(bench.root, "outside");
    renameSync(folder(work), outside);
    writeFileSync(join(outside, "keep"), "");
    for (const target of [outside, folder(other)]) {
      symlinkSync(target, folder(work));
      await expect(profiles().remove("claude", work)).rejects.toMatchObject({ code: 409 });
      renameSync(folder(work), join(bench.root, `link-${readdirSync(bench.root).length}`));
    }
    expect([existsSync(join(outside, "keep")), existsSync(folder(other))]).toEqual([true, true]);
    // With no folder left there is only the row to remove.
    await profiles().remove("claude", work);
    expect((await profiles().list("claude")).map(({ id }) => id)).toEqual(["terminal", other]);
  });

  it.each([
    [null],
    [{ surprise: 1 }],
    [{ isDefault: "yes" }],
    [{ name: 1 }],
    [{ name: "a\nb" }],
    [{ token: "" }],
    [{ token: "two words" }],
    [{ token: 1 }],
    // A good token beside a bad field: nothing is stored.
    [{ token: "a-token", name: ".." }],
  ])("refuses %j and changes nothing", async (body) => {
    const work = await create("Work");
    await expect(profiles().update("claude", work, body as never)).rejects.toMatchObject({
      code: 400,
    });
    expect((await profiles().list("claude"))[1].name).toBe("Work");
    expect(bench.secrets.size).toBe(0);
  });

  it("gives the terminal profile no token, and never leaves no default", async () => {
    await expect(profiles().update("claude", "terminal", { token: "a-token" })).rejects.toMatchObject(
      { code: 400 }
    );
    await expect(
      profiles().update("claude", "terminal", { isDefault: false })
    ).rejects.toMatchObject({ code: 400 });
    expect(bench.secrets.size).toBe(0);
  });
});
