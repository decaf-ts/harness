/**
 * @module harness-commands/ui/layout/CommandsLayoutModel.spec
 * @summary The commands screen drawn for real from its layout model, driven as a user does.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CustomCommandRow } from "../../shared/types.js";
import en from "../i18n/en.json";
import { DcfHarnessCommandsFormComponent } from "../components/form/form.component";
import { CommandsPlugin } from "../plugin";
import { CustomCommandsRequestError } from "../transport/client";
import { COMMANDS_TRANSPORT } from "../transport/token";

const row = (name: string, extra: Partial<CustomCommandRow> = {}): CustomCommandRow => ({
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
    source: vi.fn().mockResolvedValue({ id: "global:beta", path: "/c/beta.md", content: "beta SOURCE" }),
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
    import: vi.fn().mockResolvedValue([{ path: "/x/one.md", name: "one", status: "imported" }]),
  };
}

let fixture: ComponentFixture<DcfRendererComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const click = async (target: HTMLElement | null | undefined): Promise<void> => {
  (target!.querySelector<HTMLElement>("button, input") ?? target!).click();
  await settle();
};
/** A button of the layout, found by its text or its accessible name. */
const press = (name: string): Promise<void> =>
  click(all("button").find((button) => (button.textContent!.trim() || button.getAttribute("aria-label")) === name));
const type = async (field: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
};
const field = (name: string): HTMLInputElement =>
  find<HTMLInputElement>(`[data-testid="commands-form"] [name="${name}"]`)!;
const search = (): HTMLInputElement => find<HTMLInputElement>('input[type="search"]')!;
const texts = (): string[] => all("ngx-decaf-card-description").map((text) => text.textContent!.trim());
/** Picks an option of a library select by its text. */
const pick = async (select: HTMLElement, text: string): Promise<void> => {
  select.querySelector<HTMLElement>('[role="combobox"]')!.click();
  await settle();
  all('[role="option"]').find((option) => option.textContent!.trim() === text)!.click();
  await settle();
};

async function open(transport = makeTransport()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: COMMANDS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  const Layout = await new CommandsPlugin().layout();
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(find("ngx-decaf-harness-commands-list")).not.toBeNull());
  await settle();
  return transport;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("commands section of the settings", () => {
  it("draws title, buttons, filter and count over one card, and only the rows inside it", async () => {
    await open();
    const Layout = await new CommandsPlugin().layout();
    expect((Layout as unknown as { ownCard: boolean }).ownCard).toBe(true);
    const frames = all(".dcf-card:not(.bg-transparent)").filter((card) => !card.closest("ngx-decaf-harness-modal"));
    expect(frames).toHaveLength(1);
    expect(frames[0].closest("ngx-decaf-harness-settings-card")).not.toBeNull();
    expect(all("section.border")).toHaveLength(0);
    expect(frames[0].querySelectorAll('ion-list [role="listitem"][data-testid="commands-row"]')).toHaveLength(2);
    const over = [
      find('[role="heading"][aria-level="1"]'),
      ...["Import", "Refresh commands", "New"].map((name) =>
        all("button").find((button) => (button.textContent!.trim() || button.getAttribute("aria-label")) === name)
      ),
      find('[role="combobox"][aria-label="Scope"]'),
      search(),
    ];
    for (const part of over) {
      expect(part).toBeTruthy();
      expect(frames[0].contains(part!)).toBe(false);
    }
    expect(over[0]!.textContent).toContain("Commands");
    expect(texts()).toEqual(["Commands 2", "Installed 2"]);
    expect(search().getAttribute("placeholder")).toBe("Search commands");
    expect(search().getAttribute("aria-label")).toBe("Search commands");
    // One row: the title takes what the three buttons leave.
    const widths = [...over[0]!.closest("ngx-decaf-grid")!.children].map((column) => /dcf-width-(\S+)@m/.exec(column.className)?.[1]);
    expect(widths).toEqual(["expand", "auto", "auto", "auto"]);
    expect(document.body.textContent).not.toContain("settings.");
  });

  it("lists rows with hint, origin, switch or overridden note, and searches", async () => {
    await open();
    const [alpha, beta] = all('[data-testid="commands-row"]');
    expect(alpha.textContent).toContain("/alpha");
    expect(alpha.textContent).toContain("<path>");
    expect(alpha.textContent).toContain("Global");
    expect(alpha.querySelector('[data-testid="commands-toggle"]')).not.toBeNull();
    for (const text of ["Overridden by", "Built-in", "Imported ·", "Codex"]) expect(beta.textContent).toContain(text);
    expect(beta.querySelector('[data-testid="commands-toggle"]')).toBeNull();
    // only what the harness created is edited; the rest is switched
    expect(alpha.querySelector('[data-testid="commands-edit"]')).not.toBeNull();
    expect(beta.querySelector('[data-testid="commands-edit"]')).toBeNull();

    search().value = "PATH";
    search().dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(all('[data-testid="commands-row"]')).toHaveLength(1);
    expect(texts()).toEqual(["Commands 2", "Installed 1"]);
  });

  it("lists another scope when it is picked, and starts over on the next visit", async () => {
    const transport = await open();
    expect(transport.list).toHaveBeenLastCalledWith("global", undefined);
    transport.list.mockResolvedValue({ commands: [], diagnostics: [] });
    const select = (): HTMLElement => find("ngx-decaf-select")!;
    expect(select().textContent!.trim()).toBe("User");
    select().querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    // What the width rule of `global.scss` reaches: the open list, beside the field it opens from.
    expect(all('ngx-decaf-select [role="combobox"] ~ div:has(> [role="listbox"])')).toHaveLength(1);
    select().querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    await pick(select(), "Repo");
    expect(transport.list).toHaveBeenLastCalledWith("project", "w1");
    expect(texts()).toEqual(["Commands 0", "Installed 0"]);
    expect(select().textContent!.trim()).toBe("Repo");

    const Layout = await new CommandsPlugin().layout();
    fixture.destroy();
    fixture = TestBed.createComponent(DcfRendererComponent);
    fixture.componentRef.setInput("model", new Layout());
    document.body.appendChild(fixture.nativeElement);
    await until(() => expect(find("ngx-decaf-harness-commands-list")).not.toBeNull());
    await settle();
    expect(transport.list).toHaveBeenLastCalledWith("global", undefined);
    expect(select().textContent!.trim()).toBe("User");
  });

  it("shows loading, empty and error with retry, and reads again on refresh", async () => {
    const pending = makeTransport();
    pending.list.mockReturnValue(new Promise(() => undefined));
    await open(pending);
    expect(byId("settings-card-loading")).not.toBeNull();
    fixture.destroy();
    document.body.replaceChildren();

    await open(makeTransport([]));
    expect(byId("commands-empty")!.textContent).toContain("No commands yet.");
    fixture.destroy();
    document.body.replaceChildren();

    const failing = makeTransport();
    failing.list.mockRejectedValueOnce(new Error("boom"));
    await open(failing);
    expect(byId("settings-card-error")).not.toBeNull();
    await click(byId("settings-card-retry"));
    expect(all('[data-testid="commands-row"]')).toHaveLength(2);
    await press("Refresh commands");
    expect(failing.list).toHaveBeenCalledTimes(3);
  });

  it("draws refresh as the library icon button, which reads again", async () => {
    const transport = await open();
    const refresh = find<HTMLButtonElement>("ngx-decaf-icon button:has(use[href$='#tabler-refresh'])")!;
    refresh.click();
    await settle();
    expect(transport.list).toHaveBeenCalledTimes(2);
  });

  it("previews any row, deletes once the user accepts, and keeps the focus in the list", async () => {
    const rows = [row("alpha"), row("beta", { reserved: true, origin: "copy" }), row("gamma", { origin: "symlink" })];
    const transport = await open(makeTransport(rows));
    const trash = (): HTMLButtonElement[] =>
      all('[data-testid="commands-row-delete"] button') as HTMLButtonElement[];
    // only a file that is not ours and that a built-in command overrides has no delete
    expect(trash().map((button) => button.disabled)).toEqual([false, true, false]);
    expect(all('[data-testid="commands-row"]')[1].textContent).toContain("A built-in command owns this name");

    await click(all('[data-testid="commands-preview"]')[1]);
    expect(transport.source).toHaveBeenCalledWith("global:beta");
    expect(byId("commands-source")!.textContent).toContain("beta SOURCE");
    await click(byId("commands-source-close"));
    expect(byId("commands-source")).toBeNull();

    // The library window of the confirmation is stood in for.
    const component = fixture.debugElement.query(By.css("ngx-decaf-harness-commands-list"))
      .componentInstance as unknown as { confirmDelete: (linked?: boolean) => Promise<boolean> };
    component.confirmDelete = vi.fn(async () => false);
    await click(all('[data-testid="commands-row-delete"]')[2]);
    expect(component.confirmDelete).toHaveBeenCalledWith(true);
    expect(transport.delete).not.toHaveBeenCalled();
    await until(() => expect(document.activeElement).toBe(trash()[2]));

    component.confirmDelete = async () => true;
    // Slow, as over a network: the list stays on screen while it is read again.
    transport.list.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ commands: rows.slice(1), diagnostics: [] }), 20))
    );
    await click(all('[data-testid="commands-row-delete"]')[0]);
    expect(transport.delete).toHaveBeenCalledWith("global:alpha");
    // the next row cannot be deleted, so the one after it takes the focus
    await until(() => expect(document.activeElement).toBe(trash()[1]));

    transport.list.mockResolvedValue({ commands: [], diagnostics: [] });
    await click(all('[data-testid="commands-row-delete"]')[1]);
    await until(() => expect(document.activeElement).toBe(search()));
  });

  it("switches a command and re-reads the rows", async () => {
    const transport = await open();
    await click(byId("commands-toggle"));
    expect(transport.toggle).toHaveBeenCalledWith({ id: "global:alpha", enabled: false });
    expect(transport.list).toHaveBeenCalledTimes(2);
  });

  it("creates a command after validating name and prompt", async () => {
    const transport = await open();
    await press("New");
    await until(() => expect(field("prompt")).not.toBeNull());
    expect(field("name").placeholder).toBe("my-command");
    await click(byId("commands-save"));
    const form = byId("commands-form")!;
    expect(form.textContent).toContain(en.settings.commands.errors.invalidName);
    expect(form.textContent).toContain(en.settings.commands.errors.emptyPrompt);
    expect(transport.create).not.toHaveBeenCalled();

    await type(field("name"), "Do It");
    await type(field("prompt"), "Go $1");
    const scope = form.querySelector<HTMLElement>("ngx-decaf-select")!;
    expect(scope.textContent).toContain("User");
    await pick(scope, "Repo");
    expect(form.textContent).not.toContain(en.settings.commands.errors.emptyPrompt);
    await click(byId("commands-save"));
    expect(transport.create).toHaveBeenCalledWith({
      scope: "project",
      project: "w1",
      name: "Do It",
      description: "",
      argumentHint: "",
      prompt: "Go $1",
    });
    expect(byId("commands-form")).toBeNull();
    expect(document.body.textContent).not.toContain("settings.commands");
  });

  it("edits, shows the server error and deletes after a confirmation", async () => {
    const transport = await open();
    transport.update.mockRejectedValueOnce(new CustomCommandsRequestError({ code: "readOnly", params: {} }));
    await click(byId("commands-edit"));
    await until(() => expect(field("prompt")).not.toBeNull());
    expect(field("name")).toBeNull();
    expect(byId("commands-form")!.textContent).toContain("/alpha");
    expect(byId("commands-form")!.textContent).toContain("User");
    expect([field("description").value, field("argumentHint").value, field("prompt").value]).toEqual([
      "Does alpha.",
      "<path>",
      "Body",
    ]);
    await type(field("prompt"), "Body two");
    await click(byId("commands-save"));
    expect(transport.update).toHaveBeenCalledWith({
      id: "global:alpha",
      description: "Does alpha.",
      argumentHint: "<path>",
      prompt: "Body two",
    });
    expect(byId("commands-form-error")!.textContent).toContain("read-only");
    // What was typed stays after a refused save.
    expect(field("prompt").value).toBe("Body two");

    // the library dialog asks; the command goes only on confirm, and the form stays open behind it
    const component = fixture.debugElement.query(By.directive(DcfHarnessCommandsFormComponent))
      .componentInstance as unknown as { confirmDelete: () => Promise<boolean> };
    let formBehindDialog: HTMLElement | null = null;
    component.confirmDelete = async () => {
      formBehindDialog = byId("commands-form");
      return false;
    };
    await settle();
    await click(byId("commands-delete"));
    expect(formBehindDialog).not.toBeNull();
    expect(byId("commands-form")).not.toBeNull();
    expect(transport.delete).not.toHaveBeenCalled();
    component.confirmDelete = async () => true;
    await click(byId("commands-delete"));
    expect(transport.delete).toHaveBeenCalledWith("global:alpha");
    expect(byId("commands-form")).toBeNull();
  });

  it("saves on Enter, once", async () => {
    const transport = await open();
    await click(byId("commands-edit"));
    await until(() => expect(field("prompt")).not.toBeNull());
    find('[data-testid="commands-form"] form')!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    expect(transport.update).toHaveBeenCalledTimes(1);
    expect(byId("commands-form")).toBeNull();
  });

  it("imports the selected candidates from closed groups", async () => {
    const transport = await open();
    await press("Import");
    expect(all('[data-testid="commands-candidate"]')).toHaveLength(0);
    expect(byId("commands-group-codex")!.textContent).toContain("Not installed");
    await click(byId("commands-group-claude-code"));
    expect(all('[data-testid="commands-candidate"]')[1].textContent).toContain(
      "A hand-made command with this name already exists."
    );
    await click(byId("commands-select-all"));
    await click(byId("commands-import-run"));
    expect(transport.import).toHaveBeenCalledWith({ paths: ["/x/one.md"], mode: "copy" });
    expect(byId("commands-import-results")!.textContent).toContain("Imported: 1");
  });
});
