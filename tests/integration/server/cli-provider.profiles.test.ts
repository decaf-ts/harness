import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, putJson, request } from "./server-support";
import { startServer, type ServerLife } from "./providers-driver-support";
import { FAKE_LOGIN, installFakeClaude, type FakeClaude } from "./fixtures/fake-claude";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

// The shell that runs the tests may have a config folder of its own: it would be the computer's.
delete process.env.CLAUDE_CONFIG_DIR;

const TOKEN = "the-login-token-of-the-user";

/** The text of every file under the folders that exist. */
function everything(...folders: string[]): string {
  return folders
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder).map((name) => join(folder, name)))
    .map((path) => (statSync(path).isDirectory() ? everything(path) : readFileSync(path, "utf8")))
    .join("\n");
}

describe("the profiles of a CLI, in the built server", () => {
  let root: string;
  let fake: FakeClaude;
  let server: ServerLife;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-cli-profiles-"));
    mkdirSync(join(root, "home"));
    fake = installFakeClaude(join(root, "bin"));
    server = await startServer(root, { PATH: fake.searchPath });
  });
  afterEach(async () => {
    await server.close();
    await removeDir(root);
  });

  const route = (path = "") => `${server.url}/cli/claude/profiles${path}`;
  const list = async () => (await request<any[]>(route())).body;
  const create = (name: unknown) => postJson<any>(route(), { name });
  const change = (id: string, body: unknown) => putJson<any>(route(`/${id}`), body);
  const remove = (id: string) => request<any>(route(`/${id}`), { method: "DELETE" });
  const folder = (id: string) => join(root, "harness", "cli", "claude", id);
  const stored = () => everything(join(root, "data"), join(root, "harness"));

  /** What the user does in a terminal: runs the command that was answered. */
  const signIn = (command: string, email: string) => {
    fake.set({ login: { ...FAKE_LOGIN, email } });
    execFileSync("/bin/sh", ["-c", command], { env: { PATH: fake.searchPath } });
    fake.set({});
  };

  it("C43 creates the folder of a profile", async () => {
    const answer = await create("Work");
    expect(answer.status).toBe(201);
    const { id } = answer.body;
    expect(answer.body).toEqual({
      id,
      name: "Work",
      signedIn: false,
      isDefault: false,
      signInCommand: `CLAUDE_CONFIG_DIR='${folder(id)}' claude auth login`,
    });
    expect(statSync(folder(id)).mode & 0o777).toBe(0o700);
    expect(readdirSync(folder(id))).toEqual([]);
  });

  it("C44 refuses a bad or repeated name", async () => {
    for (const name of ["", "a".repeat(65), "..", undefined]) {
      expect([name, (await create(name)).status]).toEqual([name, 400]);
    }
    expect((await create("a".repeat(64))).status).toBe(201);
    expect((await create("Work")).status).toBe(201);
    for (const name of ["Work", " work ", "terminal"]) {
      expect([name, (await create(name)).status]).toEqual([name, 409]);
    }
    expect(await list()).toHaveLength(3);
  });

  it("C45 shows the account of a profile", async () => {
    const { id, signInCommand } = (await create("Work")).body;
    signIn(signInCommand, "work@example.test");
    const answer = await request<any[]>(route());
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual([
      expect.objectContaining({ id: "terminal", account: FAKE_LOGIN.email, isDefault: true }),
      expect.objectContaining({
        id,
        name: "Work",
        signedIn: true,
        account: "work@example.test",
        plan: "max",
      }),
    ]);
    expect(answer.body[1]).not.toHaveProperty("repeated");
  });

  it("C49 removes a profile that is free", async () => {
    const work = (await create("Work")).body.id;
    const home = (await create("Home")).body.id;
    expect((await change(work, { token: TOKEN })).status).toBe(200);
    expect((await change(home, { isDefault: true })).status).toBe(200);
    // The name of the secret, which the store keeps beside its encrypted value.
    const secret = `_${Buffer.from(work).toString("hex").toUpperCase()}_`;
    expect(stored()).toContain(secret);

    for (const id of ["terminal", home]) expect((await remove(id)).status).toBe(409);
    const answer = await remove(work);
    expect([answer.status, answer.body]).toEqual([200, {}]);
    expect(existsSync(folder(work))).toBe(false);
    expect(existsSync(folder(home))).toBe(true);
    expect((await list()).map(({ id }) => id)).toEqual(["terminal", home]);
    expect(stored()).not.toContain(secret);
    expect((await remove(work)).status).toBe(404);
  });

  it("C50 keeps a login token in the encrypted store", async () => {
    const { id } = (await create("Work")).body;
    fake.forget();
    const answers = [await change(id, { token: TOKEN }), await request(route())];
    answers.push(await request(`${server.url}/cli/claude`));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(answers.map(({ text }) => text).join()).not.toContain(TOKEN);
    expect(stored()).not.toContain(TOKEN);
    const given = fake.calls().map(({ env }) => [env.CLAUDE_CONFIG_DIR, env.CLAUDE_CODE_OAUTH_TOKEN]);
    expect(given).toContainEqual([folder(id), TOKEN]);
    // No other login receives it.
    expect(given.filter(([dir, token]) => token && dir !== folder(id))).toEqual([]);
  });

  it("C63 renames a profile and makes it the default", async () => {
    const { id } = (await create("Work")).body;
    const answer = await change(id, { name: "Office", isDefault: true });
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ id, name: "Office", isDefault: true });
    expect((await list()).map(({ name, isDefault }) => [name, isDefault])).toEqual([
      ["terminal", false],
      ["Office", true],
    ]);
    for (const name of ["", "..", "a".repeat(65)]) {
      expect([name, (await change(id, { name })).status]).toEqual([name, 400]);
    }
    expect((await change(id, { name: "terminal" })).status).toBe(409);
    expect((await list())[1].name).toBe("Office");
  });

  it("C61 answers 404 for what does not exist", async () => {
    expect((await change("unknown", { name: "Work" })).status).toBe(404);
    expect((await remove("unknown")).status).toBe(404);
  });
});
