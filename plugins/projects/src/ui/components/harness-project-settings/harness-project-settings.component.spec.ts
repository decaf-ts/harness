/**
 * @module harness-ui/projects/harness-project-settings/harness-project-settings.component.spec
 * @summary Settings of one project: the cards in order, saving what changed,
 * folders, defaults, keys, budget, archive, changes, archived state and WCAG A/AA.
 */
import { signal } from "@angular/core";
import type { WritableSignal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { Subject, of, throwError } from "rxjs";
import { vi } from "vitest";


import { HARNESS_PAGE_UPDATES, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import type { HarnessPageUpdates } from "@decaf-ts/harness-core/ui/common";
import type { ChangeRecordView, ProjectDetail, ProjectDefaults } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import {
  createFakeHarnessApi,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
} from "@harness/testing/harness-ui-testing";
import { projectDetail, projectView, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessProjectSettings as SettingsHost } from "./harness-project-settings.component";
import { harnessProjectSettingsTheme } from "./theme";

const NOW = 1700000000000;
const WORKSPACES = [
  workspaceView({ workspaceId: "ws-1", title: "Main workspace", path: "/main" }),
  workspaceView({ workspaceId: "ws-2", title: "Scratch workspace", path: "/scratch" }),
  workspaceView({ workspaceId: "ws-3", title: "Third workspace", path: "/third" }),
];

function detail(overrides: Partial<ProjectDetail> = {}): ProjectDetail {
  return projectDetail({
    id: "p1",
    name: "Alpha",
    key: "ALP",
    description: "First project",
    billingCode: "B100",
    branch: "main",
    folders: 2,
    defaults: { provider: "p", model: "m1", approvalMode: "edits" },
    budget: {
      limit: 100,
      spent: 40,
      left: 60,
      currency: "USD",
      state: "ok",
      alertAt: 80,
    },
    folderList: [
      { id: "ws-1", title: "Main workspace", path: "/main", main: true, missing: false },
      { id: "ws-2", title: "Scratch workspace", path: "/scratch", main: false, missing: false },
    ],
    ...overrides,
  });
}

let mediaDark: WritableSignal<boolean>;
let presentModalConfirm: ReturnType<typeof vi.spyOn>;
let AngularEngineKeys: typeof import("@decaf-ts/for-angular")["AngularEngineKeys"];
let NgxMediaService: typeof import("@decaf-ts/for-angular")["NgxMediaService"];

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: unknown, name: string, enabled: boolean) =>
        [host].flat().forEach((ref) => {
          const entry = ref as { nativeElement?: HTMLElement } | HTMLElement | null;
          const element = (entry && "nativeElement" in entry ? entry.nativeElement : entry) as HTMLElement | null;
          if (element?.classList) element.classList.toggle(name, enabled);
        }),
    },
  };
}

function modal(answer: string) {
  return {
    present: vi.fn(async () => undefined),
    onDidDismiss: vi.fn(async () => ({ role: answer })),
  };
}

describe("HarnessProjectSettings", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let HarnessProjectSettings: typeof SettingsHost;
  let providersApi: {
    aiProviders: ReturnType<typeof vi.fn>;
    providerDefault: ReturnType<typeof vi.fn>;
    setProviderDefault: ReturnType<typeof vi.fn>;
  };
  let current: ProjectDetail;
  let projectChanged: Array<(data?: unknown) => void>;

  beforeEach(async () => {
    const forAngular = await import("@decaf-ts/for-angular");
    ({ AngularEngineKeys, NgxMediaService } = forAngular);
    presentModalConfirm = vi.spyOn(forAngular, "presentModalConfirm").mockResolvedValue(modal("confirm") as never);
    ({ HarnessProjectSettings } = await import("./harness-project-settings.component"));
    setActivePlugins(null);
    current = detail();
    projectChanged = [];
    const updates = {
      observe: vi.fn((name: string, _id: string, changed: (data?: unknown) => void) => {
        if (name === "Project") projectChanged.push(changed);
        return vi.fn();
      }),
    } as unknown as HarnessPageUpdates;
    api = createFakeHarnessApi();
    api.projectDetail.mockImplementation(() => of(current));
    api.workspaces.mockReturnValue(of(WORKSPACES));
    api.changes.mockReturnValue(of({ rows: [], total: 0 }));
    providersApi = {
      aiProviders: vi.fn(async () => [{ id: "p", models: ["m1", "m2"] }]),
      providerDefault: vi.fn(async () => null),
      setProviderDefault: vi.fn(async () => ({ provider: "p" })),
    };
    TestBed.configureTestingModule({
      imports: [HarnessProjectSettings],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        provideRouter([]),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: HARNESS_PROVIDERS_API, useValue: providersApi },
      ],
    });
  });

  afterEach(() => {
    presentModalConfirm?.mockRestore();
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<SettingsHost> {
    return mountHarness(HarnessProjectSettings, { projectId: "p1", ...inputs });
  }

  function byTestId<T extends Element = HTMLElement>(
    fixture: ComponentFixture<SettingsHost>,
    testId: string
  ): T | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  function button(fixture: ComponentFixture<SettingsHost>, testId: string): HTMLButtonElement {
    return byTestId<HTMLElement>(fixture, testId)!.querySelector("button") as HTMLButtonElement;
  }

  function input(fixture: ComponentFixture<SettingsHost>, testId: string): HTMLInputElement {
    return byTestId<HTMLElement>(fixture, testId)!.querySelector("input") as HTMLInputElement;
  }

  function combobox(fixture: ComponentFixture<SettingsHost>, testId: string): HTMLElement {
    const control = byTestId(fixture, testId)?.querySelector<HTMLElement>('[role="combobox"]') ?? null;
    expect(control, `combobox of ${testId}`).not.toBeNull();
    return control as HTMLElement;
  }

  function choose(
    fixture: ComponentFixture<SettingsHost>,
    testId: string,
    text: string
  ): void {
    combobox(fixture, testId).click();
    fixture.detectChanges();
    const option = Array.from(
      byTestId(fixture, testId)?.querySelectorAll<HTMLElement>('[role="option"]') ?? []
    ).find((candidate) => normalizeText(candidate.textContent) === text);
    expect(option, `option ${text} of ${testId}`).toBeTruthy();
    option!.click();
    fixture.detectChanges();
  }

  function type(fixture: ComponentFixture<SettingsHost>, testId: string, value: string): void {
    const field = input(fixture, testId);
    field.value = value;
    field.dispatchEvent(new Event("input"));
    fixture.detectChanges();
  }

  function updateResult(defaults?: ProjectDefaults | null) {
    return projectView({
      id: "p1",
      name: "Alpha",
      key: "ALP",
      description: "First project",
      billingCode: "B100",
      defaultBranch: "main",
      defaults: defaults === null ? undefined : defaults ?? current.defaults,
    });
  }

  it("renders the cards in order", () => {
    const fixture = mount();
    const order = Array.from(
      harnessRoot(fixture).querySelectorAll('[data-testid^="project-settings-"]')
    ).map((element) => element.getAttribute("data-testid"));
    expect(order).toEqual([
      "project-settings-about",
      "project-settings-folders",
      "project-settings-defaults",
      "project-settings-keys",
      "project-settings-integrations",
      "project-settings-budget",
      "project-settings-work",
      "project-settings-changes",
    ]);
    expect(byTestId(fixture, "settings-project-select")).toBeNull();
    expect(input(fixture, "settings-name-input").value).toBe("Alpha");
    expect(input(fixture, "settings-billing-input").value).toBe("B100");
  });

  it("shows loading and failure with Retry on the first card", () => {
    const pending = new Subject<ProjectDetail>();
    api.projectDetail.mockReturnValue(pending.asObservable());
    const fixture = mount();
    expect(fixture.componentInstance.loading()).toBe(true);
    expect(byTestId(fixture, "settings-card-loading")).not.toBeNull();
    expect(byTestId(fixture, "project-settings-folders")).toBeNull();
    expect(byTestId(fixture, "settings-name-input")).toBeNull();

    api.projectDetail.mockReturnValueOnce(throwError(() => ({ status: 500, error: "boom" })));
    const failed = mount();
    expect(byTestId(failed, "settings-card-error")).not.toBeNull();
    expect(normalizeText(byTestId(failed, "settings-card-error")?.textContent)).toContain("boom");
    const calls = api.projectDetail.mock.calls.length;
    button(failed, "settings-card-retry").click();
    expect(api.projectDetail.mock.calls.length).toBe(calls + 1);
  });

  it("saves only what changed and keeps what was typed when refused", () => {
    api.updateProject.mockReturnValueOnce(throwError(() => ({ status: 500, error: "nope" })));
    const fixture = mount();
    const saved = vi.fn();
    fixture.componentInstance.savedEvent.subscribe(saved);
    expect(button(fixture, "settings-save").disabled).toBe(true);

    type(fixture, "settings-name-input", "Changed");
    expect(button(fixture, "settings-save").disabled).toBe(false);
    button(fixture, "settings-save").click();
    fixture.detectChanges();

    expect(api.updateProject).toHaveBeenLastCalledWith("p1", { name: "Changed" });
    expect(normalizeText(byTestId(fixture, "settings-about-error")?.textContent)).toContain("nope");
    expect(input(fixture, "settings-name-input").value).toBe("Changed");
    expect(saved).not.toHaveBeenCalled();

    api.updateProject.mockReturnValueOnce(of(projectView({ ...updateResult(), name: "Changed" })));
    button(fixture, "settings-save").click();
    fixture.detectChanges();
    expect(api.updateProject).toHaveBeenLastCalledWith("p1", { name: "Changed" });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.saved()).toBe(true);
    expect(byTestId(fixture, "settings-about-error")).toBeNull();
  });

  it("keeps the saved status and the text typed when the update of its own save lands", () => {
    api.updateProject.mockReturnValueOnce(of(projectView({ ...updateResult(), name: "Changed" })));
    const fixture = mount();
    type(fixture, "settings-name-input", "Changed");
    button(fixture, "settings-save").click();
    fixture.detectChanges();
    expect(fixture.componentInstance.saved()).toBe(true);

    current = detail({ name: "Changed" });
    projectChanged.forEach((notify) => notify());
    fixture.detectChanges();
    expect(fixture.componentInstance.saved()).toBe(true);
    expect(input(fixture, "settings-name-input").value).toBe("Changed");

    type(fixture, "settings-name-input", "Later");
    projectChanged.forEach((notify) => notify());
    fixture.detectChanges();
    expect(input(fixture, "settings-name-input").value).toBe("Later");
  });

  it("an older detail answer does not replace a newer one", () => {
    const first = new Subject<ProjectDetail>();
    const second = new Subject<ProjectDetail>();
    api.projectDetail.mockReturnValueOnce(first.asObservable()).mockReturnValueOnce(second.asObservable());
    const fixture = mount();
    fixture.componentInstance.retry();
    second.next(detail({ name: "Newer" }));
    second.complete();
    fixture.detectChanges();
    first.next(detail({ name: "Older" }));
    first.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.detail()?.name).toBe("Newer");
    expect(input(fixture, "settings-name-input").value).toBe("Newer");
  });

  it("a key in use shows beside the key", () => {
    api.updateProject.mockReturnValueOnce(
      throwError(() => ({ status: 409, error: 'The key "NEW" is already used by another project' }))
    );
    const fixture = mount();
    type(fixture, "settings-key-input", "NEW");
    button(fixture, "settings-save").click();
    fixture.detectChanges();
    const error = byTestId(fixture, "settings-key-error");
    expect(error?.getAttribute("role")).toBe("alert");
    expect(normalizeText(error?.textContent)).toContain("already used");
    expect(input(fixture, "settings-key-input").value).toBe("NEW");
  });

  it("[C14] adds, takes out and moves a folder with no question and shows it in the project", async () => {
    current = detail({
      folderList: [
        { id: "ws-1", title: "Main workspace", path: "/main", main: true, missing: false },
        { id: "ws-2", title: "Scratch workspace", path: "/scratch", main: false, missing: false },
      ],
    });
    api.removeProjectWorkspace.mockReturnValue(of(projectView({ id: "p1", name: "Alpha", key: "ALP" })));
    api.addProjectWorkspace.mockImplementation(() => {
      current = detail({
        folders: 3,
        folderList: [
          { id: "ws-1", title: "Main workspace", path: "/main", main: true, missing: false },
          { id: "ws-2", title: "Scratch workspace", path: "/scratch", main: false, missing: false },
          { id: "ws-3", title: "Third workspace", path: "/third", main: false, missing: false },
        ],
      });
      return of(projectView({ id: "p1", name: "Alpha", key: "ALP" }));
    });
    const fixture = mount();

    button(fixture, "settings-folder-remove-ws-2").click();
    fixture.detectChanges();
    expect(api.removeProjectWorkspace).toHaveBeenCalledWith("p1", "ws-2");

    combobox(fixture, "settings-folder-picker-select").click();
    fixture.detectChanges();
    const option = Array.from(
      byTestId(fixture, "settings-folder-picker-select")?.querySelectorAll<HTMLElement>('[role="option"]') ?? []
    ).find((candidate) => normalizeText(candidate.textContent) === "Third workspace — /third");
    expect(option).toBeTruthy();
    option!.click();
    fixture.detectChanges();

    await vi.waitFor(() => expect(api.addProjectWorkspace).toHaveBeenLastCalledWith("p1", "ws-3"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "settings-folder-row-ws-3")).not.toBeNull();
    });
    expect(presentModalConfirm).not.toHaveBeenCalled();
    expect(byTestId(fixture, "settings-folders-error")).toBeNull();
  });

  it("saves and clears the defaults", () => {
    api.updateProject.mockImplementation((_id: string, body: { defaults?: ProjectDefaults | null }) =>
      of(updateResult(body.defaults))
    );
    const fixture = mount();

    choose(fixture, "settings-default-model", "p / m2");
    expect(api.updateProject).toHaveBeenLastCalledWith("p1", {
      defaults: { provider: "p", model: "m2", approvalMode: "edits" },
    });

    choose(fixture, "settings-default-mode", "harness.projects.settings.none");
    expect(api.updateProject).toHaveBeenLastCalledWith("p1", {
      defaults: { provider: "p", model: "m2" },
    });

    choose(fixture, "settings-default-model", "harness.projects.settings.none");
    expect(api.updateProject).toHaveBeenLastCalledWith("p1", { defaults: null });
  });

  it("keys and integrations are of this project", () => {
    const fixture = mount();
    expect(api.credentials).toHaveBeenCalledWith({ projectId: "p1" });
    expect(api.credentials).toHaveBeenCalledWith({ workspaceId: "ws-1" });
    expect(api.integrations).toHaveBeenCalledWith({ projectId: "p1" });
    expect(api.integrations).toHaveBeenCalledWith({ workspaceId: "ws-1" });
    expect(byTestId(fixture, "project-settings-keys")?.querySelector("ngx-decaf-harness-scoped-credentials")).not.toBeNull();
    expect(
      byTestId(fixture, "project-settings-integrations")?.querySelector("ngx-decaf-harness-scoped-integrations")
    ).not.toBeNull();
  });

  it("leads to the budget, and says why not while the usage plugin is off", () => {
    const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
    setActivePlugins(["usage"]);
    const fixture = mount();
    expect(button(fixture, "settings-budget-change").disabled).toBe(false);
    button(fixture, "settings-budget-change").click();
    expect(navigate).toHaveBeenCalledWith("/usage?view=budgets&project=p1");

    setActivePlugins([]);
    fixture.detectChanges();
    expect(button(fixture, "settings-budget-change").disabled).toBe(true);
    const helpers = Array.from(
      byTestId(fixture, "project-settings-budget")?.querySelectorAll('[data-testid="settings-item-helper"]') ?? []
    ).map((element) => normalizeText(element.textContent));
    expect(helpers).toContain("harness.projects.settings.budgetOff");
  });

  it("archives after the question and restores", async () => {
    api.archiveProject.mockImplementation(() => {
      current = detail({ archivedAt: NOW });
      return of(projectView({ id: "p1", name: "Alpha", key: "ALP", archivedAt: NOW }));
    });
    api.restoreProject.mockImplementation(() => {
      current = detail();
      return of(projectView({ id: "p1", name: "Alpha", key: "ALP" }));
    });
    const fixture = mount();
    button(fixture, "settings-archive").click();
    await vi.waitFor(() => expect(api.archiveProject).toHaveBeenCalledWith("p1"));
    expect(presentModalConfirm).toHaveBeenCalledTimes(1);
    const options = presentModalConfirm.mock.calls[0][0] as { title: string; message: string };
    expect(options.title).toContain("harness.projects.archive.title");
    expect(options.title).toContain("name=Alpha");
    expect(options.message).toBe("harness.projects.archive.text");

    await vi.waitFor(() => expect(byTestId(fixture, "settings-restore")).not.toBeNull());
    button(fixture, "settings-restore").click();
    await vi.waitFor(() => expect(api.restoreProject).toHaveBeenCalledWith("p1"));
    await vi.waitFor(() => expect(byTestId(fixture, "settings-archive")).not.toBeNull());
  });

  it("the changes come by page", async () => {
    const change = (n: number): ChangeRecordView => ({
      id: `c${n}`,
      at: NOW - n * 1000,
      by: n % 2 ? "person" : "device:laptop",
      subject: "project",
      subjectId: "p1",
      action: n === 1 ? "update" : "pause",
      after: n === 1 ? { name: "Alpha" } : undefined,
    });
    const first = Array.from({ length: 10 }, (_, index) => change(index + 1));
    api.changes
      .mockReturnValueOnce(of({ rows: first, total: 12 }))
      .mockReturnValueOnce(throwError(() => ({ status: 500, error: "boom" })))
      .mockReturnValue(of({ rows: [change(11), change(12)], total: 12 }));
    const fixture = mount();
    expect(api.changes).toHaveBeenCalledWith("project", "p1", 1, 10);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "settings-change-c1")).not.toBeNull();
    });
    expect(byTestId(fixture, "settings-change-c1")?.textContent).toContain(
      "harness.projects.changes.update"
    );
    expect(byTestId(fixture, "settings-change-c2")?.textContent).toContain(
      "harness.projects.changes.device"
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "settings-rows-retry")).not.toBeNull();
    });
    expect(api.changes).toHaveBeenLastCalledWith("project", "p1", 2, 10);

    button(fixture, "settings-rows-retry").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, "settings-change-c12")).not.toBeNull();
    });
    expect(api.changes).toHaveBeenLastCalledWith("project", "p1", 2, 10);
    expect(fixture.componentInstance.changesRows()).toHaveLength(12);
  });

  it("an archived project only restores", () => {
    current = detail({ archivedAt: NOW });
    const fixture = mount();
    expect(input(fixture, "settings-name-input").disabled).toBe(true);
    expect(input(fixture, "settings-billing-input").disabled).toBe(true);
    expect(button(fixture, "settings-folder-add").disabled).toBe(true);
    expect(button(fixture, "settings-budget-change").disabled).toBe(true);
    expect(byTestId(fixture, "settings-archive")).toBeNull();
    expect(byTestId(fixture, "settings-restore")).not.toBeNull();
    expect(normalizeText(harnessRoot(fixture).textContent)).toContain(
      "harness.projects.settings.archivedHint"
    );
  });

  it("has no accessibility violation", async () => {
    api.changes.mockReturnValue(
      of({
        rows: [
          {
            id: "c1",
            at: NOW,
            by: "person",
            subject: "project",
            subjectId: "p1",
            action: "create",
          },
        ],
        total: 1,
      })
    );
    const fixture = mount();
    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it("renders the root slot and follows the dark palette", () => {
    const fixture = mountHarness(HarnessProjectSettings, {
      projectId: "p1",
      className: "caller-class",
    });
    const element = byTestId(fixture, "project-settings");
    expect(element?.classList.contains("caller-class")).toBe(true);
    for (const token of harnessProjectSettingsTheme.root.split(/\s+/).filter(Boolean)) {
      expect(element?.classList.contains(token), `root token ${token}`).toBe(true);
    }
    const host = harnessRoot(fixture);
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
  });
});
