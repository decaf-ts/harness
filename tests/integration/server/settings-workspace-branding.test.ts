import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { SettingsService } from "../../../src/server/services/SettingsService";
import type { HarnessServer } from "../../../src/server/bootstrap";
import {
  bootHarness,
  putJson,
  request,
  serverUrl,
} from "./server-support";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-settings-branding-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-settings-branding-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

jest.setTimeout(90000);

const _PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("settings workspace and branding validation", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "workspace-settings-branding" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  test("C4 a workspace group with sidebarCollapse hidden round-trips through the settings row", async () => {
    const updated = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: {
        workspace: {
          sidebarCollapse: "hidden",
          sidebarActions: "icons",
          workFolder: "workdocs/ai",
          turnRailThreshold: 5,
        },
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.values?.workspace?.sidebarCollapse).toBe("hidden");
    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.status).toBe(200);
    expect(read.body.values?.workspace?.sidebarCollapse).toBe("hidden");
  });

  test("a preferences group round-trips next to the others, and an invalid one is refused", async () => {
    const put = (preferences: Record<string, unknown>) =>
      putJson<Record<string, any>>(`${baseUrl}/settings`, { values: { preferences } });
    const updated = await put({ language: "pt", fontSize: 18, busySend: "interrupt" });
    expect(updated.status).toBe(200);
    expect((await put({ fontSize: 99 })).status).toBe(400);
    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.body.values?.preferences).toEqual({
      sessionPermission: "",
      language: "pt",
      fontSize: 18,
      workDetail: "standard",
      busySend: "interrupt",
    });
    expect(read.body.values?.workspace?.sidebarCollapse).toBe("hidden");
  });

  test("C5 a workspace group with sidebarActions list round-trips through the settings row", async () => {
    const updated = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: {
        workspace: {
          sidebarCollapse: "icons",
          sidebarActions: "list",
          workFolder: "docs\\ai",
          turnRailThreshold: 5,
        },
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.values?.workspace?.sidebarActions).toBe("list");
    expect(updated.body.values?.workspace?.workFolder).toBe("docs/ai");
    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.body.values?.workspace?.sidebarActions).toBe("list");
    expect(read.body.values?.workspace?.workFolder).toBe("docs/ai");
  });

  test("C7 an invalid work folder is rejected with 400 and nothing is stored", async () => {
    const before = await request<Record<string, any>>(`${baseUrl}/settings`);
    const storedBefore = before.body.values?.workspace;

    for (const invalid of ["/etc", "C:/x", "a/../b", "a//b", "./a"]) {
      const rejected = await putJson<Record<string, any>>(
        `${baseUrl}/settings`,
        {
          values: {
            workspace: {
              sidebarCollapse: "hidden",
              sidebarActions: "list",
              workFolder: invalid,
              turnRailThreshold: 5,
            },
          },
        }
      );
      expect(rejected.status).toBe(400);
      expect(JSON.stringify(rejected.body)).toMatch(/relative path/i);
    }

    const after = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(after.body.values?.workspace).toEqual(storedBefore);
  });


  test("C14 defaultEditor round-trips through settings and invalid values are rejected", async () => {
    const accepted = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: {
        workspace: {
          defaultEditor: "code.desktop",
          sidebarCollapse: "icons",
          sidebarActions: "icons",
          workFolder: "workdocs/ai",
          turnRailThreshold: 5,
        },
      },
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.values?.workspace?.defaultEditor).toBe("code.desktop");
    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.body.values?.workspace?.defaultEditor).toBe("code.desktop");

    const storedBefore = read.body.values?.workspace;
    for (const invalid of ["../code", "Visual Studio Code"]) {
      const rejected = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
        values: {
          workspace: {
            defaultEditor: invalid,
            sidebarCollapse: "icons",
            sidebarActions: "icons",
            workFolder: "workdocs/ai",
            turnRailThreshold: 5,
          },
        },
      });
      expect(rejected.status).toBe(400);
      expect(JSON.stringify(rejected.body)).toContain("defaultEditor");
    }
    const after = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(after.body.values?.workspace).toEqual(storedBefore);

    const cleared = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: {
        workspace: {
          defaultEditor: "",
          sidebarCollapse: "icons",
          sidebarActions: "icons",
          workFolder: "workdocs/ai",
          turnRailThreshold: 5,
        },
      },
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.values?.workspace?.defaultEditor).toBeNull();

    const omitted = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: {
        workspace: {
          sidebarCollapse: "icons",
          sidebarActions: "icons",
          workFolder: "workdocs/ai",
          turnRailThreshold: 5,
        },
      },
    });
    expect(omitted.status).toBe(200);
    expect(omitted.body.values?.workspace?.defaultEditor).toBeNull();
    const readOmitted = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(readOmitted.body.values?.workspace?.defaultEditor).toBeNull();
  });

  test("C21 a headline of 81 characters is rejected with 400", async () => {
    const accepted = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: { branding: { heroHeadline: "a".repeat(80) } },
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.values?.branding?.heroHeadline).toBe("a".repeat(80));

    const rejected = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: { branding: { heroHeadline: "a".repeat(81) } },
    });
    expect(rejected.status).toBe(400);
    expect(JSON.stringify(rejected.body)).toMatch(/80 characters/);

    const read = await request<Record<string, any>>(`${baseUrl}/settings`);
    expect(read.body.values?.branding?.heroHeadline).toBe("a".repeat(80));
  });

  test("two concurrent updates of different groups keep both", async () => {
    const settings = Service.get("harness-settings") as SettingsService;
    await Promise.all([
      settings.update({ branding: { heroHeadline: "Concurrent" } }),
      settings.update({
        workspace: {
          sidebarCollapse: "hidden",
          sidebarActions: "list",
          workFolder: "workdocs/concurrent",
          turnRailThreshold: 5,
        },
      }),
    ]);
    const read = await settings.get();
    expect(read.values?.branding?.heroHeadline).toBe("Concurrent");
    expect(read.values?.workspace?.workFolder).toBe("workdocs/concurrent");
  });
});
