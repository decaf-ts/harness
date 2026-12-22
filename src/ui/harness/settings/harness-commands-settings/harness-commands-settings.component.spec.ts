import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import {
  provideTranslateParser,
  provideTranslateService,
  TranslateService,
} from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import type { CustomCommandRow } from "@decaf-ts/harness/shared";
import EN from "../../../../frontend/src/assets/i18n/en.json";
import { CustomCommandsRequestError } from "./custom-commands.client";
import { DcfHarnessCommandsSettingsComponent } from "./harness-commands-settings.component";

const row = (
  name: string,
  extra: Partial<CustomCommandRow> = {}
): CustomCommandRow => ({
  id: `global:${name}`,
  name,
  scope: "global",
  origin: "created",
  description: `Does ${name}.`,
  argumentHint: "",
  enabled: true,
  ...extra,
});

function makeTransport(
  rows = [
    row("alpha", { argumentHint: "<path>" }),
    row("beta", { reserved: true, origin: "copy", harness: "codex" }),
  ]
) {
  return {
    projects: vi.fn().mockResolvedValue([{ id: "w1", name: "Repo", root: "/r" }]),
    list: vi.fn().mockResolvedValue({ commands: rows, diagnostics: [] }),
    get: vi.fn().mockResolvedValue({
      id: "global:alpha",
      name: "alpha",
      scope: "global",
      description: "Does alpha.",
      argumentHint: "<path>",
      prompt: "Body",
    }),
    create: vi.fn().mockResolvedValue({ id: "global:new" }),
    update: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    toggle: vi.fn().mockResolvedValue(undefined),
    scan: vi.fn().mockResolvedValue([
      {
        id: "claude-code",
        installed: true,
        candidates: [
          { path: "/x/one.md", name: "one", description: "One", argumentHint: "", importable: true },
          { path: "/x/two.md", name: "two", description: "Two", argumentHint: "", importable: false, skipReason: "sameNameExists" },
        ],
      },
      { id: "codex", installed: false, candidates: [] },
    ]),
    import: vi.fn().mockResolvedValue([
      { path: "/x/one.md", name: "one", status: "imported" },
    ]),
  };
}

const fixtures: ComponentFixture<DcfHarnessCommandsSettingsComponent>[] = [];

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
}

async function mount(transport = makeTransport()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessCommandsSettingsComponent);
  fixtures.push(fixture);
  fixture.componentRef.setInput("transport", transport);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const click = async (target: HTMLElement | null) => {
    (target?.querySelector<HTMLElement>("button, input") ?? target)?.click();
    await settle(fixture);
  };
  return { fixture, component: fixture.componentInstance, transport, q, all, click };
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.destroy();
});

describe("DcfHarnessCommandsSettingsComponent", () => {
  it("lists rows with hint, origin, switch or overridden note, and searches", async () => {
    const view = await mount();
    const [alpha, beta] = view.all("commands-row");
    expect(alpha.textContent).toContain("/alpha");
    expect(alpha.textContent).toContain("<path>");
    expect(alpha.textContent).toContain("Global");
    expect(alpha.querySelector('[data-testid="commands-toggle"]')).not.toBeNull();
    expect(beta.textContent).toContain("Overridden by");
    expect(beta.textContent).toContain("Built-in");
    expect(beta.textContent).toContain("Imported ·");
    expect(beta.textContent).toContain("Codex");
    expect(beta.querySelector('[data-testid="commands-toggle"]')).toBeNull();
    // only what the harness created is edited; the rest is switched
    expect(alpha.querySelector('[data-testid="commands-edit"]')).not.toBeNull();
    expect(beta.querySelector('[data-testid="commands-edit"]')).toBeNull();
    expect(view.q("commands-installed")?.textContent?.trim()).toBe("Installed 2");

    view.component.search.set("PATH");
    view.fixture.detectChanges();
    expect(view.all("commands-row")).toHaveLength(1);
    expect(view.q("commands-count")?.textContent?.trim()).toBe("2");
  });

  it("shows loading, empty and error with retry", async () => {
    const pending = makeTransport();
    pending.list.mockReturnValue(new Promise(() => undefined));
    expect((await mount(pending)).q("commands-loading")).not.toBeNull();

    expect((await mount(makeTransport([]))).q("commands-empty")?.textContent).toContain(
      "No commands yet."
    );

    const failing = makeTransport();
    failing.list.mockRejectedValueOnce(new Error("boom"));
    const view = await mount(failing);
    expect(view.q("commands-error")).not.toBeNull();
    await view.click(view.q("commands-retry"));
    expect(view.all("commands-row")).toHaveLength(2);
  });

  it("switches a command and re-reads the rows", async () => {
    const view = await mount();
    await view.click(view.q("commands-toggle"));
    expect(view.transport.toggle).toHaveBeenCalledWith({
      id: "global:alpha",
      enabled: false,
    });
    expect(view.transport.list).toHaveBeenCalledTimes(2);
  });

  it("creates a command after validating name and prompt", async () => {
    const view = await mount();
    await view.click(view.q("commands-new"));
    await view.click(view.q("commands-save"));
    expect(view.q("commands-name-error")).not.toBeNull();
    expect(view.q("commands-prompt-error")).not.toBeNull();
    expect(view.transport.create).not.toHaveBeenCalled();

    view.component.patchForm({ name: "Do It", prompt: "Go $1", scope: "w1" });
    await view.click(view.q("commands-save"));
    expect(view.transport.create).toHaveBeenCalledWith({
      scope: "project",
      project: "w1",
      name: "Do It",
      description: "",
      argumentHint: "",
      prompt: "Go $1",
    });
    expect(view.q("commands-form")).toBeNull();
  });

  it("edits, shows the server error and deletes after a confirmation", async () => {
    const view = await mount();
    view.transport.update.mockRejectedValueOnce(
      new CustomCommandsRequestError({ code: "readOnly", params: {} })
    );
    await view.click(view.q("commands-edit"));
    expect(view.q("commands-name")).toBeNull();
    await view.click(view.q("commands-save"));
    expect(view.q("commands-form-error")?.textContent).toContain("read-only");

    // the library dialog asks; the command goes only on confirm
    const ask = vi.spyOn(view.component, "confirmDelete");
    // the form modal stays open behind the dialog
    let formBehindDialog: HTMLElement | null = null;
    ask.mockImplementationOnce(async () => {
      view.fixture.detectChanges();
      formBehindDialog = view.q("commands-form");
      return false;
    });
    await view.click(view.q("commands-delete"));
    expect(formBehindDialog).not.toBeNull();
    expect(view.q("commands-form")).not.toBeNull();
    expect(view.transport.delete).not.toHaveBeenCalled();
    ask.mockResolvedValueOnce(true);
    await view.click(view.q("commands-delete"));
    expect(view.transport.delete).toHaveBeenCalledWith("global:alpha");
  });

  it("imports the selected candidates from closed groups", async () => {
    const view = await mount();
    await view.click(view.q("commands-import"));
    expect(view.all("commands-candidate")).toHaveLength(0);
    expect(view.q("commands-group-codex")?.textContent).toContain("Not installed");
    await view.click(view.q("commands-group-claude-code"));
    expect(view.all("commands-candidate")[1].textContent).toContain(
      "A hand-made command with this name already exists."
    );
    await view.click(view.q("commands-select-all"));
    await view.click(view.q("commands-import-run"));
    expect(view.transport.import).toHaveBeenCalledWith({
      paths: ["/x/one.md"],
      mode: "copy",
    });
    expect(view.q("commands-import-results")?.textContent).toContain("Imported: 1");
  });
});
