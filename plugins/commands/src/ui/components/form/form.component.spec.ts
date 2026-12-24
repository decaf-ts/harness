/**
 * @module harness-commands/ui/components/form/spec
 * @summary The create and edit window drawn alone, opened through the real state.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessCommandsService } from "../../services/state.service";
import { COMMANDS_TRANSPORT } from "../../transport/token";
import { DcfHarnessCommandsFormComponent } from "./form.component";

const errors = en.settings.commands.errors;

function makeTransport() {
  return {
    projects: vi.fn().mockResolvedValue([{ id: "w1", name: "Repo", root: "/r" }]),
    list: vi.fn().mockResolvedValue({ commands: [], diagnostics: [] }),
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
  };
}

let fixture: ComponentFixture<DcfHarnessCommandsFormComponent>;

const byId = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const field = (name: string): HTMLInputElement =>
  document.querySelector<HTMLInputElement>(`[data-testid="commands-form"] [name="${name}"]`)!;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const click = (id: string): void => byId(id)!.querySelector<HTMLElement>("button")!.click();
const type = (target: HTMLInputElement, value: string): void => {
  target.value = value;
  target.dispatchEvent(new Event("input", { bubbles: true }));
  target.dispatchEvent(new Event("change", { bubbles: true }));
};

async function mount() {
  const transport = makeTransport();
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
  const state = TestBed.inject(DcfHarnessCommandsService);
  await state.load();
  fixture = TestBed.createComponent(DcfHarnessCommandsFormComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return { transport, state };
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessCommandsFormComponent", () => {
  it("C36 opens empty and cancels", async () => {
    const { transport, state } = await mount();
    state.scope.set("w1");
    state.openNew();
    await until(() => expect(field("prompt")).not.toBeNull());

    for (const name of ["name", "description", "argumentHint", "prompt"]) expect(field(name).value).toBe("");
    expect(byId("commands-form")!.querySelector("ngx-decaf-select")!.textContent).toContain("Repo");
    expect(byId("commands-delete")).toBeNull();

    click("commands-cancel");
    await until(() => expect(byId("commands-form")).toBeNull());
    for (const request of [transport.create, transport.update, transport.delete]) expect(request).not.toHaveBeenCalled();
  });

  it("C37 refuses a field until it changes", async () => {
    const { transport, state } = await mount();
    state.openNew();
    await until(() => expect(field("prompt")).not.toBeNull());
    const text = (): string => byId("commands-form")!.textContent!;

    click("commands-save");
    await until(() => expect(text()).toContain(errors.invalidName));
    expect(text()).toContain(errors.emptyPrompt);

    type(field("name"), "good");
    await until(() => expect(text()).not.toContain(errors.invalidName));
    expect(text()).toContain(errors.emptyPrompt);

    type(field("prompt"), "Go");
    await until(() => expect(text()).not.toContain(errors.emptyPrompt));
    expect(transport.create).not.toHaveBeenCalled();
  });

  it("C38 deletes only what was confirmed", async () => {
    const { transport, state } = await mount();
    await state.openEdit({
      id: "global:alpha",
      name: "alpha",
      scope: "global",
      origin: "created",
      description: "Does alpha.",
      argumentHint: "<path>",
      enabled: true,
    });
    await until(() => expect(field("prompt")).not.toBeNull());
    expect(field("name")).toBeNull();
    expect(field("scope")).toBeNull();
    expect(byId("commands-form")!.querySelector("ngx-decaf-select")).toBeNull();
    expect(byId("commands-delete")).not.toBeNull();

    // The library window of the confirmation is stood in for.
    const component = fixture.componentInstance as unknown as { confirmDelete: () => Promise<boolean> };
    component.confirmDelete = vi.fn(async () => false);
    fixture.detectChanges();
    click("commands-delete");
    await fixture.whenStable();
    expect(component.confirmDelete).toHaveBeenCalledTimes(1);
    expect(transport.delete).not.toHaveBeenCalled();
    expect(byId("commands-form")).not.toBeNull();

    component.confirmDelete = async () => true;
    click("commands-delete");
    await until(() => expect(byId("commands-form")).toBeNull());
    expect(transport.delete).toHaveBeenCalledExactlyOnceWith("global:alpha");
  });
});
