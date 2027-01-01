/**
 * @module harness-core/ui/components/settings/form/spec
 * @summary The settings form drawn by the renderer, as the settings pages draw it.
 */
import "reflect-metadata";
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessSettingsFormComponent } from "./form.component";
import { controlFormEntries } from "../../../control/control-registry";

@uimodel("ngx-decaf-crud-form")
@model()
class SettingsFormSpecModel extends Model {
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "enabled", switcher: true })
  enabled: boolean = true;

  @prop()
  @uielement("ngx-decaf-crud-field", { label: "title", type: "text" })
  title: string = "a";

  @prop()
  @uielement("ngx-decaf-crud-field", { label: "notes", type: "textarea" })
  notes: string = "b";

  constructor(data?: ModelArg<SettingsFormSpecModel>) {
    super(data);
  }
}

@uimodel("ngx-decaf-crud-form")
@model()
class ProtectedSettingsFormSpecModel extends Model {
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "title", type: "text" })
  title: string = "safe";

  @prop()
  @uielement("ngx-decaf-crud-field", { label: "sessionPermission", type: "text" })
  sessionPermission: string = "server";

  @prop()
  @uielement("ngx-decaf-crud-field", { label: "commandEnvFilter", type: "text" })
  commandEnvFilter: string = "";

  @prop()
  @uielement("ngx-decaf-checkbox", { label: "startWithComputer", switcher: true })
  startWithComputer: boolean = false;

  @prop()
  @uielement("ngx-decaf-checkbox", { label: "closeToTray", switcher: true })
  closeToTray: boolean = false;

  @prop()
  @uielement("ngx-decaf-checkbox", { label: "hostControl", switcher: true })
  hostControl: boolean = false;

  constructor(data?: ModelArg<ProtectedSettingsFormSpecModel>) {
    super(data);
  }
}

@uimodel("ngx-decaf-crud-form")
@model()
class NumberFormSpecModel extends Model {
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "timeout", type: "number" })
  approvalTimeoutMs!: number;

  constructor(data?: ModelArg<NumberFormSpecModel>) {
    super(data);
  }
}

let fixture: ComponentFixture<DcfRendererComponent>;
let committed: number;

const find = <T extends Element = HTMLElement>(selector: string): T | null => fixture.nativeElement.querySelector(selector);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const rows = (): HTMLElement[] => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="settings-item"]')];
/** Rows a user sees: the gate hides a row by its `hidden` attribute. */
const shown = (): number => rows().filter((row) => !row.closest("[hidden]")).length;
const enter = (element: Element): void => void element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

/** Draws the form as the settings pages do: the renderer, the component as tag, and its globals. */
async function open(
  globals: Record<string, unknown>,
  fields = 3,
  model: Model = new SettingsFormSpecModel()
): Promise<void> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) }), provideRouter([])],
  });
  TestBed.inject(TranslateService).use("en");
  // The engine keeps the injector of the first screen it drew, destroyed when another spec file drew it.
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  committed = 0;
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("tag", DcfHarnessSettingsFormComponent);
  fixture.componentRef.setInput("model", model);
  fixture.componentRef.setInput("globals", { operation: "update", ...globals });
  fixture.componentInstance.listenEvent.subscribe((event: unknown) => {
    if ((event as { name?: unknown }).name === "commitEvent") committed += 1;
  });
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(rows()).toHaveLength(fields));
}

/** The settings form component inside the renderer. */
function formComponent(): DcfHarnessSettingsFormComponent {
  return fixture.debugElement.query(By.directive(DcfHarnessSettingsFormComponent))
    .componentInstance as DcfHarnessSettingsFormComponent;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessSettingsFormComponent", () => {
  it("C20 says when a value is ready", async () => {
    await open({ autosave: true });
    expect(find('[data-testid="submit-btn"]')).toBeNull();
    const input = find<HTMLInputElement>('input[name="title"]')!;
    const area = find<HTMLTextAreaElement>('textarea[name="notes"]')!;

    input.value = "typed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(committed).toBe(0);

    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(committed).toBe(1);

    enter(input);
    expect(committed).toBe(2);

    enter(area);
    expect(committed).toBe(2);
  });

  it("C21 keeps its button without autosave", async () => {
    await open({});
    expect(find('[data-testid="submit-btn"]')).not.toBeNull();
    const input = find<HTMLInputElement>('input[name="title"]')!;

    input.value = "typed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    expect(committed).toBe(0);
  });

  it("C22 draws the fields asked for, behind their gate", async () => {
    await open({ autosave: true, fields: ["enabled", "title"], gate: "enabled" }, 2);
    expect(find('textarea[name="notes"]')).toBeNull();
    expect(shown()).toBe(2);

    find<HTMLElement>('input[type="checkbox"]')!.click();

    await until(() => expect(shown()).toBe(1));
    expect(rows()[0].closest("[hidden]")).toBeNull();
  });

  it("C23 clears a blank number the form mounts with", async () => {
    const model = new NumberFormSpecModel();
    (model as unknown as Record<string, unknown>)["approvalTimeoutMs"] = "   ";
    await open({}, 1, model);
    const control = formComponent().resolvedFormGroup.get("approvalTimeoutMs")!;

    expect(control.value).toBeUndefined();
    expect(control.invalid).toBe(true);
  });

  it.each([
    ["a value then cleared", "5", ""],
    ["a dash only", "", "-"],
  ])("C25 shows the required error after input events and a blur without change (%s)", async (_name, typed, cleared) => {
    const model = new NumberFormSpecModel({ approvalTimeoutMs: 30000 });
    await open({}, 1, model);
    const input = find<HTMLInputElement>('input[name="approvalTimeoutMs"]')!;
    const control = formComponent().resolvedFormGroup.get("approvalTimeoutMs")!;
    const row = rows()[0];
    const error = (): string | undefined =>
      row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim();

    if (typed) {
      input.value = typed;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      fixture.detectChanges();
    }
    input.value = cleared;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    fixture.detectChanges();

    expect(control.value).toBeUndefined();
    expect(control.invalid).toBe(true);
    await until(() => expect(error()).toBeTruthy());
  });

  it("C24 clears a blank number written without events before the form submits", async () => {
    await open({}, 1, new NumberFormSpecModel());
    const form = formComponent();
    const control = form.resolvedFormGroup.get("approvalTimeoutMs")!;
    let submitted = 0;
    form.submitEvent.subscribe(() => (submitted += 1));

    control.setValue("   ", { emitEvent: false });
    fixture.detectChanges();
    find<HTMLButtonElement>('[data-testid="submit-btn"]')!.click();
    await until(() => expect(control.invalid).toBe(true));
    await until(() =>
      expect(find('ngx-decaf-field-error')?.textContent?.trim()).toBeTruthy()
    );
    expect(submitted).toBe(0);
  });

  it("registers a control form target with its fields, fill and validation handlers", async () => {
    await open({});
    const entries = controlFormEntries().filter((entry) => entry.pluginId === "core");
    const entry = entries[entries.length - 1];
    expect(entry).toBeDefined();
    expect(entry.id).toMatch(/^settings\.form:/);
    expect(entry.kind).toBe("settings");
    expect(entry.fields().map((field) => field.name).sort()).toEqual([
      "enabled",
      "notes",
      "title",
    ]);
    expect(entry.fill({ title: "typed", missing: "x" })).toEqual({
      filled: ["title"],
      errors: { missing: "field was not found" },
    });
    expect(entry.values?.()).toMatchObject({ title: "typed" });
    expect(entry.validate?.()).toBeUndefined();
    expect(entry.submit).toBeTypeOf("function");
  });

  it("excludes protected settings fields from its control form target and refuses to fill them", async () => {
    await open({}, 6, new ProtectedSettingsFormSpecModel());
    const entries = controlFormEntries().filter((entry) => entry.pluginId === "core");
    const entry = entries[entries.length - 1];
    expect(entry).toBeDefined();
    expect(entry.fields().map((field) => field.name)).toEqual(["title"]);
    const values = entry.values?.() as Record<string, unknown>;
    expect(values).toEqual({ title: "safe" });

    expect(
      entry.fill({
        title: "typed",
        sessionPermission: "full",
        commandEnvFilter: "[]",
        startWithComputer: true,
        closeToTray: true,
        hostControl: true,
      })
    ).toEqual({
      filled: ["title"],
      errors: {
        sessionPermission: "protected setting field",
        commandEnvFilter: "protected setting field",
        startWithComputer: "protected setting field",
        closeToTray: "protected setting field",
        hostControl: "protected setting field",
      },
    });
    const after = entry.values?.() as Record<string, unknown>;
    expect(after).toEqual({ title: "typed" });
    const form = formComponent().resolvedFormGroup;
    expect(form.get("sessionPermission")?.value).toBe("server");
    expect(form.get("commandEnvFilter")?.value).toBe("");
    expect(form.get("startWithComputer")?.value).toBe(false);
    expect(form.get("closeToTray")?.value).toBe(false);
    expect(form.get("hostControl")?.value).toBe(false);
  });
});
