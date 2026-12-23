// SAA-3625 / P9-O e2e: workspace assignment and scoped credential/integration
// bindings.
//
// Drives the real `@decaf-ts/for-angular/harness-ui` projects, workspaces, and
// integrations screens against a deterministic P9-N scoping fixture. Every
// acceptance state is proven by a stable data-testid before any assertion; the
// fixture records the scoping mutations so the tests can prove `reassign:true`,
// DELETE-based unassign, reverse workspace lookup, and effective-source
// resolution instead of trusting the rendered label alone.

import { expect, test, type Page, type Route } from "@playwright/test";
import { mockHarnessApi } from "./harness-api-mock";

const NOW = 1_760_000_000_000;
const ISO_NOW = new Date(NOW).toISOString();

const PLUGINS = [
  "board-jira",
  "usage",
  "extensions-marketplace",
  "files",
  "projects",
  "terminal",
  "workspaces",
].map((key) => ({
  name: `@decaf-ts/harness-${key}`,
  version: "0.1.0",
  directory: `/plugins/${key}`,
  bundles: ["base", "web-app"],
  enabled: true,
  error: null,
}));

interface ProjectFixture {
  id: string;
  name: string;
  key: string;
  description?: string;
  workspaceId?: string;
  defaultBranch?: string;
  visibility: string;
  createdAt: number;
  updatedAt: number;
}

interface ScopingCall {
  method: string;
  path: string;
  body: unknown;
}

const WORKSPACES = [
  {
    workspaceId: "ws-1",
    path: "/work/main",
    title: "Main workspace",
    sessionIds: [],
    createdAt: ISO_NOW,
    updatedAt: ISO_NOW,
  },
  {
    workspaceId: "ws-2",
    path: "/work/scratch",
    title: "Scratch workspace",
    sessionIds: [],
    createdAt: ISO_NOW,
    updatedAt: ISO_NOW,
  },
];

const WORKSPACE_CREDENTIAL = {
  id: "cred-ws",
  scopeType: "workspace",
  scopeId: "ws-1",
  organizationId: "org-1",
  key: "JIRA_TOKEN",
  secretRef: "secretRef:WS_JIRA",
  provider: "jira",
  createdAt: NOW,
  updatedAt: NOW,
};

const ORG_CREDENTIAL = {
  id: "cred-org",
  scopeType: "organization",
  scopeId: "organization",
  organizationId: "org-1",
  key: "OPENAI_API_KEY",
  secretRef: "secretRef:ORG_OPENAI",
  provider: "openai",
  createdAt: NOW,
  updatedAt: NOW,
};

const WORKSPACE_INTEGRATION = {
  id: "int-ws",
  scopeType: "workspace",
  scopeId: "ws-1",
  organizationId: "org-1",
  provider: "github",
  config: {},
  credentialBindingId: "cred-ws",
  description: "Workspace GitHub",
  enabled: true,
  createdAt: NOW,
  updatedAt: NOW,
};

const ORG_INTEGRATION = {
  id: "int-org",
  scopeType: "organization",
  scopeId: "organization",
  organizationId: "org-1",
  provider: "jira",
  config: {},
  description: "Organization Jira",
  enabled: true,
  createdAt: NOW,
  updatedAt: NOW,
};

const DIRECTORY = {
  path: ".",
  depth: 1,
  entries: [{ name: "README.md", path: "README.md", type: "file" }],
  truncated: false,
};

const FILE_TEXT = {
  path: "README.md",
  offset: 0,
  limit: 400,
  lines: 1,
  text: "# Workspace\n",
  eof: true,
  truncated: false,
  totalLines: 1,
  totalBytes: 12,
};

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

function projectFixture(overrides: Partial<ProjectFixture> & { id: string; name: string; key: string }): ProjectFixture {
  return {
    description: `${overrides.name} project`,
    defaultBranch: "main",
    visibility: "team",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

async function installScopingApi(page: Page): Promise<{
  calls: ScopingCall[];
  projects: () => ProjectFixture[];
  record: (route: Route) => void;
}> {
  await mockHarnessApi(page, { plugins: PLUGINS });

  const calls: ScopingCall[] = [];
  let projects: ProjectFixture[] = [
    projectFixture({ id: "p1", name: "Alpha", key: "ALP", workspaceId: "ws-1" }),
    projectFixture({ id: "p2", name: "Beta", key: "BET" }),
  ];

  const record = (route: Route): void => {
    const request = route.request();
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    calls.push({
      method: request.method(),
      path: new URL(request.url()).pathname.replace("/harness-api", ""),
      body,
    });
  };

  const updateProject = (id: string, patch: Partial<ProjectFixture>): ProjectFixture | undefined => {
    projects = projects.map((project) =>
      project.id === id ? { ...project, ...patch, updatedAt: NOW + 1 } : project
    );
    return projects.find((project) => project.id === id);
  };

  await page.route("**/harness-api/tasks", (route) => json(route, 200, []));

  await page.route("**/harness-api/projects", (route) =>
    json(route, 200, projects)
  );

  await page.route("**/harness-api/projects/*/workspaces", (route) => {
    record(route);
    const id = new URL(route.request().url()).pathname.split("/").slice(-2)[0];
    if (route.request().method() === "DELETE") {
      return json(route, 200, updateProject(id, { workspaceId: undefined }));
    }
    const body = (route.request().postDataJSON() ?? {}) as {
      workspaceId?: string;
    };
    return json(route, 200, updateProject(id, { workspaceId: body.workspaceId }));
  });

  await page.route("**/harness-api/projects/*/credentials", (route) =>
    json(route, 200, [])
  );
  await page.route("**/harness-api/projects/*/integrations", (route) =>
    json(route, 200, [])
  );

  await page.route("**/harness-api/projects/*", (route) => {
    record(route);
    const id = new URL(route.request().url()).pathname.split("/").pop() as string;
    const body = (route.request().postDataJSON() ?? {}) as Partial<ProjectFixture>;
    return json(route, 200, updateProject(id, body));
  });

  await page.route("**/harness-api/workspaces", (route) =>
    json(route, 200, WORKSPACES)
  );
  await page.route("**/harness-api/workspaces/*/projects", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").slice(-2)[0];
    return json(
      route,
      200,
      projects.filter((project) => project.workspaceId === id)
    );
  });
  await page.route("**/harness-api/workspaces/*/files/list**", (route) =>
    json(route, 200, DIRECTORY)
  );
  await page.route("**/harness-api/workspaces/*/files/read**", (route) =>
    json(route, 200, FILE_TEXT)
  );
  await page.route("**/harness-api/workspaces/*/credentials", (route) =>
    json(route, 200, [WORKSPACE_CREDENTIAL])
  );
  await page.route("**/harness-api/workspaces/*/integrations", (route) =>
    json(route, 200, [WORKSPACE_INTEGRATION])
  );

  await page.route("**/harness-api/credentials", (route) =>
    json(route, 200, [ORG_CREDENTIAL])
  );
  await page.route("**/harness-api/integrations", (route) =>
    json(route, 200, [ORG_INTEGRATION])
  );

  await page.route("**/harness-api/scoping/effective/credential/**", (route) => {
    const key = decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").pop() as string
    );
    const binding = key === "JIRA_TOKEN" ? WORKSPACE_CREDENTIAL : ORG_CREDENTIAL;
    return json(route, 200, {
      binding,
      effectiveScope: binding.scopeType,
      sourceId: binding.scopeId,
    });
  });
  await page.route("**/harness-api/scoping/effective/integration/**", (route) => {
    const provider = decodeURIComponent(
      new URL(route.request().url()).pathname.split("/").pop() as string
    );
    const binding =
      provider === "github" ? WORKSPACE_INTEGRATION : ORG_INTEGRATION;
    return json(route, 200, {
      binding,
      effectiveScope: binding.scopeType,
      sourceId: binding.scopeId,
      credential: provider === "github" ? WORKSPACE_CREDENTIAL : undefined,
    });
  });

  return { calls, projects: () => projects, record };
}

async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
}

test.describe("projects workspace assignment", () => {
  test("moves a project to another workspace only after inline confirmation with reassign:true", async ({
    page,
  }) => {
    const api = await installScopingApi(page);
    await openApp(page, "/projects");

    await expect(page.locator('[data-testid="project-card-p1"]')).toBeVisible();
    await page.locator('[data-testid="project-edit-p1"]').click();
    await expect(page.locator("form.harness-projects__form")).toBeVisible();

    await page.locator("#project-workspace").selectOption("ws-2");
    await page
      .locator("form.harness-projects__form button[type='submit']")
      .click();

    await expect(
      page.locator('[data-testid="project-workspace-confirm"]')
    ).toBeVisible();
    expect(api.calls.filter((call) => call.path.endsWith("/workspaces"))).toEqual(
      []
    );

    await page
      .locator('[data-testid="project-workspace-confirm-button"]')
      .click();

    await expect(page.locator("form.harness-projects__form")).toHaveCount(0);
    const assignments = api.calls.filter((call) =>
      call.path.endsWith("/projects/p1/workspaces")
    );
    expect(assignments).toEqual([
      {
        method: "PUT",
        path: "/projects/p1/workspaces",
        body: { workspaceId: "ws-2", reassign: true },
      },
    ]);
    await expect(page.locator('[data-testid="project-card-p1"]')).toContainText(
      "ws-2"
    );
  });

  test("assigns a workspace to an unassigned project without a confirmation", async ({
    page,
  }) => {
    const api = await installScopingApi(page);
    await openApp(page, "/projects");

    await page.locator('[data-testid="project-edit-p2"]').click();
    await expect(page.locator("form.harness-projects__form")).toBeVisible();
    await page.locator("#project-workspace").selectOption("ws-1");
    await page
      .locator("form.harness-projects__form button[type='submit']")
      .click();

    await expect(page.locator("form.harness-projects__form")).toHaveCount(0);
    expect(
      api.calls.filter((call) => call.path.endsWith("/projects/p2/workspaces"))
    ).toEqual([
      {
        method: "PUT",
        path: "/projects/p2/workspaces",
        body: { workspaceId: "ws-1", reassign: false },
      },
    ]);
  });

  test("unassigns a project workspace through DELETE after confirmation", async ({
    page,
  }) => {
    const api = await installScopingApi(page);
    await openApp(page, "/projects");

    await page.locator('[data-testid="project-edit-p1"]').click();
    await expect(page.locator("form.harness-projects__form")).toBeVisible();
    await page.locator("#project-workspace").selectOption("");
    await page
      .locator("form.harness-projects__form button[type='submit']")
      .click();

    await expect(
      page.locator('[data-testid="project-workspace-confirm"]')
    ).toBeVisible();
    await page
      .locator('[data-testid="project-workspace-confirm-button"]')
      .click();

    await expect(page.locator("form.harness-projects__form")).toHaveCount(0);
    expect(
      api.calls.filter((call) => call.path.endsWith("/projects/p1/workspaces"))
    ).toEqual([
      { method: "DELETE", path: "/projects/p1/workspaces", body: null },
    ]);
  });

  test("creates a project with a workspace selected in the picker", async ({
    page,
  }) => {
    const api = await installScopingApi(page);
    await page.route("**/harness-api/projects", (route) => {
      api.record(route);
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return json(route, 201, { ...body, id: "p3", createdAt: NOW, updatedAt: NOW });
      }
      return json(route, 200, api.projects());
    });

    await openApp(page, "/projects");
    await page.locator('[data-testid="projects-new"]').click();
    await page.locator("#project-name").fill("Gamma");
    await page.locator("#project-key").fill("GAM");
    await page.locator("#project-workspace").selectOption("ws-2");
    await page
      .locator("form.harness-projects__form button[type='submit']")
      .click();

    await expect(page.locator("form.harness-projects__form")).toHaveCount(0);
    const created = api.calls.find(
      (call) => call.method === "POST" && call.path === "/projects"
    );
    expect(created?.body).toMatchObject({
      name: "Gamma",
      key: "GAM",
      workspaceId: "ws-2",
    });
  });
});

test.describe("workspaces assigned projects and scoped bindings", () => {
  test("shows the projects assigned to the workspace and the workspace-scoped effective bindings", async ({
    page,
  }) => {
    await installScopingApi(page);
    await openApp(page, "/workspaces");

    await expect(page.locator('[data-testid="workspaces-page"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="workspace-project-p1"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="workspace-project-p1"]')
    ).toContainText("Alpha");

    await expect(
      page.locator('[data-testid="credentials-section"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="credential-row-JIRA_TOKEN"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="credential-effective-JIRA_TOKEN"]')
    ).toHaveAttribute("data-source", "workspace");
    await expect(
      page.locator('[data-testid="credential-effective-OPENAI_API_KEY"]')
    ).toHaveAttribute("data-source", "organization");

    await expect(
      page.locator('[data-testid="integration-binding-row-github"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-binding-effective-github"]')
    ).toHaveAttribute("data-source", "workspace");
    await expect(
      page.locator('[data-testid="integration-binding-effective-jira"]')
    ).toHaveAttribute("data-source", "organization");
  });
});

test.describe("integrations scoped bindings panel", () => {
  test("renders project-scoped effective sources and switches to the workspace scope", async ({
    page,
  }) => {
    await installScopingApi(page);
    await openApp(page, "/integrations");

    await expect(page.locator('[data-testid="integrations-page"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-bindings"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="integration-connection"]')
    ).toBeVisible();

    await expect(
      page.locator('[data-testid="credentials-section"]')
    ).toHaveAttribute("data-scope-kind", "project");
    await expect(
      page.locator('[data-testid="credential-effective-JIRA_TOKEN"]')
    ).toHaveAttribute("data-source", "workspace");
    await expect(
      page.locator('[data-testid="credential-effective-OPENAI_API_KEY"]')
    ).toHaveAttribute("data-source", "organization");
    await expect(
      page.locator('[data-testid="integration-binding-credential-github"]')
    ).toContainText("JIRA_TOKEN (secretRef:WS_JIRA)");

    await page
      .locator('[data-testid="integration-bindings-scope-workspace"] button')
      .click();
    await expect(
      page.locator('[data-testid="integration-bindings-workspace-select"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="credentials-section"]')
    ).toHaveAttribute("data-scope-kind", "workspace");
    await expect(
      page.locator('[data-testid="integrations-bindings-section"]')
    ).toHaveAttribute("data-scope-kind", "workspace");
  });

  test("prefills the integration override provider and credential select", async ({
    page,
  }) => {
    await installScopingApi(page);
    await openApp(page, "/integrations");

    await page
      .locator(
        '[data-testid="integrations-bindings-section"] [data-testid="integration-binding-override-github"]'
      )
      .click();
    await expect(
      page.locator('[data-testid="integration-binding-provider"]')
    ).toHaveValue("github");
    await expect(
      page.locator('[data-testid="integration-binding-credential"]')
    ).toHaveValue("cred-ws");
  });

  test("prefills the credential override with a locked key and the inherited secret reference", async ({
    page,
  }) => {
    await installScopingApi(page);
    await openApp(page, "/integrations");

    await page
      .locator(
        '[data-testid="credentials-section"] [data-testid="credential-override-JIRA_TOKEN"]'
      )
      .click();
    await expect(page.locator('[data-testid="credential-key-input"]')).toHaveValue(
      "JIRA_TOKEN"
    );
    await expect(
      page.locator('[data-testid="credential-secretref-input"]')
    ).toHaveValue("secretRef:WS_JIRA");
    expect(
      await page
        .locator('[data-testid="credential-key-input"]')
        .evaluate((element) => (element as HTMLInputElement).readOnly)
    ).toBe(true);
  });

  test("adds an integration binding with a selected credential at project scope", async ({
    page,
  }) => {
    const api = await installScopingApi(page);
    await page.route("**/harness-api/projects/*/integrations", (route) => {
      api.record(route);
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return json(route, 201, {
          ...body,
          id: "int-created",
          scopeType: "project",
          scopeId: "p1",
          organizationId: "org-1",
          config: {},
          createdAt: NOW,
          updatedAt: NOW,
        });
      }
      return json(route, 200, []);
    });

    await openApp(page, "/integrations");
    await page
      .locator('[data-testid="integrations-bindings-section"] [data-testid="integration-binding-add"]')
      .click();
    await page.locator('[data-testid="integration-binding-provider"]').fill("slack");
    await page
      .locator('[data-testid="integration-binding-credential"]')
      .selectOption("cred-ws");
    await page.locator('[data-testid="integration-binding-save"]').click();

    await expect(
      page.locator('[data-testid="integration-binding-error"]')
    ).toHaveCount(0);
    const created = api.calls.find(
      (call) =>
        call.method === "POST" && call.path === "/projects/p1/integrations"
    );
    expect(created?.body).toMatchObject({
      provider: "slack",
      credentialBindingId: "cred-ws",
      enabled: true,
    });
  });

  test("adds a project credential override and shows the effective source", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const api = await installScopingApi(page);
    await page.route("**/harness-api/projects/*/credentials", (route) => {
      api.record(route);
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return json(route, 201, {
          ...body,
          id: "cred-created",
          scopeType: "project",
          scopeId: "p1",
          organizationId: "org-1",
          createdAt: NOW,
          updatedAt: NOW,
        });
      }
      return json(route, 200, []);
    });

    await openApp(page, "/integrations");
    await page
      .locator('[data-testid="credentials-section"] [data-testid="credential-add"]')
      .click();
    await page.locator('[data-testid="credential-key-input"]').fill("JIRA_TOKEN");
    await page
      .locator('[data-testid="credential-secretref-input"]')
      .fill("secretRef:PROJ_JIRA");
    await page.locator('[data-testid="credential-save"]').click();

    await expect(
      page.locator('[data-testid="credential-form-error"]')
    ).toHaveCount(0);
    const created = api.calls.find(
      (call) =>
        call.method === "POST" && call.path === "/projects/p1/credentials"
    );
    expect(created?.body).toMatchObject({
      key: "JIRA_TOKEN",
      secretRef: "secretRef:PROJ_JIRA",
    });
    expect(pageErrors).toEqual([]);
  });
});

test.describe("integrations topbar at mobile width", () => {
  // SAA-3707: at <=600px the topbar wraps (spacer hidden, row-gap) so the
  // test-connection and save controls stay inside the viewport instead of
  // being clipped. The shell bottom rail is separate F3 scope and is excluded
  // by scoping every geometry check to the topbar (`[data-slot="topbar"]`).
  test.use({ viewport: { width: 390, height: 844 } });

  test("keeps the save and test-connection controls fully inside the viewport", async ({
    page,
  }) => {
    await installScopingApi(page);
    await openApp(page, "/integrations");

    const topbar = page.locator('[data-slot="topbar"]');
    await expect(topbar).toBeVisible();

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();

    for (const testId of [
      "integration-test-connection",
      "integration-save",
    ]) {
      const control = page.locator(`[data-testid="${testId}"]`);
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box, `${testId} must have a measurable box`).not.toBeNull();
      expect(box!.x, `${testId} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.y, `${testId} top edge`).toBeGreaterThanOrEqual(0);
      expect(
        box!.x + box!.width,
        `${testId} right edge inside ${viewport!.width}px viewport`
      ).toBeLessThanOrEqual(viewport!.width + 0.5);
      expect(
        box!.y + box!.height,
        `${testId} bottom edge inside ${viewport!.height}px viewport`
      ).toBeLessThanOrEqual(viewport!.height + 0.5);
    }

    // The topbar must not hide its own controls horizontally.
    const metrics = await topbar.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);

    // Every interactive control in the topbar sits inside the topbar box.
    const clipped = await topbar.evaluate((element) => {
      const host = element.getBoundingClientRect();
      const nodes = Array.from(
        element.querySelectorAll<HTMLElement>(
          'button, a, input, select, [data-slot="pill"], [data-slot="chip"]'
        )
      );
      return nodes
        .filter((node) => {
          const rect = node.getBoundingClientRect();
          if (!rect.width || !rect.height) return false;
          return (
            rect.left < host.left - 1 ||
            rect.right > host.right + 1 ||
            rect.top < host.top - 1 ||
            rect.bottom > host.bottom + 1
          );
        })
        .map((node) =>
          (
            node.getAttribute("data-testid") ??
            node.textContent ??
            node.className
          ).trim()
        );
    });
    expect(clipped, "topbar controls must not overflow the topbar box").toEqual(
      []
    );
  });
});
