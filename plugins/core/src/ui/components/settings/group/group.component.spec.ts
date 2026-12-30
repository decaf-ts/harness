import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { NgxRenderingEngine, getNgxToast } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { Model, max, model, required, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../api/harness-api.service";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessSettingsHandler } from "../../../handlers/settings.handler";
import { DcfHarnessSettingsStateService } from "../../../services/settings-state.service";
import { DcfHarnessSettingsGroupComponent } from "./group.component";

const DEFAULTS = { id: "x", reply: "hello", repeat: 1, letters: "asTyped", lines: false };

@uimodel("ngx-decaf-crud-form")
@model()
class GroupSpecSettings extends Model {
  constructor(data?: ModelArg<GroupSpecSettings>) {
    super(data);
    Object.assign(this, DEFAULTS);
  }
  @required()
  @uielement("ngx-decaf-harness-settings-item", { label: "reply", type: "text" })
  reply!: string;
  @required()
  @max(10)
  @uielement("ngx-decaf-harness-settings-item", { label: "repeat", type: "number" })
  repeat!: number;
  @uielement("ngx-decaf-harness-settings-item", { label: "letters", type: "select", startEmpty: false, options: [{ value: "asTyped", text: "As typed" }, { value: "upper", text: "Upper" }] })
  letters!: string;
  @uielement("ngx-decaf-harness-settings-item", { label: "lines", switcher: true })
  lines!: boolean;
}

const API = { baseUrl: "http://x", token: "t" };
let fixture: ComponentFixture<DcfHarnessSettingsGroupComponent>;
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

function open(fields = ["reply", "repeat", "letters", "lines"], stored = { ...DEFAULTS }) {
  const transport = {
    load: vi.fn<(api: object) => Promise<Record<string, unknown>>>(async () => ({ ...stored })),
    save: vi.fn<(api: object, values: object) => Promise<Record<string, unknown>>>(async (_api, values) => ({ ...Object.assign(stored, values) })),
  };
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), { provide: HARNESS_UI_API_BASE, useValue: API.baseUrl }, { provide: HARNESS_UI_API_TOKEN, useValue: () => API.token }, DcfHarnessSettingsStateService],
  });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfHarnessSettingsGroupComponent);
  fixture.componentRef.setInput("title", "Answer");
  class GroupSpecHandler extends HarnessSettingsHandler {
    load = transport.load;
    save = transport.save;
  }
  for (const [name, value] of Object.entries({ settings: GroupSpecSettings, fields, handler: GroupSpecHandler })) fixture.componentRef.setInput(name, value);
  document.body.appendChild(fixture.nativeElement);
  return transport;
}
const input = (name: string): HTMLInputElement => find<HTMLInputElement>(`input[name="${name}"]`)!;
function type(name: string, value: string): void {
  input(name).value = value;
  for (const event of ["input", "change"]) input(name).dispatchEvent(new Event(event, { bubbles: true }));
  fixture.detectChanges();
}

// The toast is one for the whole page: it would outlive the test.
beforeEach(() => {
  for (const kind of ["success", "error"] as const) vi.spyOn(getNgxToast(), kind).mockResolvedValue(undefined as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  fixture.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessSettingsGroupComponent", () => {
  it("draws the title over a card of the core, and only its fields", async () => {
    open(["reply"]);
    await until(() => expect(input("reply")?.value).toBe(DEFAULTS.reply));
    expect(find('[data-testid="settings-card-title"]')!.textContent!.trim()).toBe("Answer");
    expect(input("reply").closest('[data-testid="settings-card-body"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid="settings-item"]')).toHaveLength(1);
    expect(find('[data-testid="submit-btn"]')).toBeNull();
  });

  it("saves each change on its own, only what changed: a text, a number, a switch and a select", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenLastCalledWith(API, { reply: "hi" }));
    type("repeat", "3");
    await until(() => expect(String((save.mock.lastCall![1] as { repeat: unknown }).repeat)).toBe("3"));
    find('[role="switch"]')!.click();
    await until(() => expect(save).toHaveBeenLastCalledWith(API, { lines: true }));
    find('[role="combobox"]')!.click();
    await until(() => expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(1));
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].at(-1)!.click();
    await until(() => expect(save).toHaveBeenLastCalledWith(API, { letters: "upper" }));
    expect(save).toHaveBeenCalledTimes(4);
  });

  it("holds a value that is not valid, and sends the others", async () => {
    const { save } = open();
    await until(() => expect(input("repeat")).not.toBeNull());
    type("repeat", "11");
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenCalledExactlyOnceWith(API, { reply: "hi" }));
    expect(input("repeat").value).toBe("11");
  });

  it("leaves a save that failed to the page, keeps what was typed and draws no box in the card", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    save.mockRejectedValueOnce(new Error("no space"));
    type("reply", "hi");
    await until(() => expect(TestBed.inject(DcfHarnessSettingsStateService).failures()).toHaveLength(1));
    expect(find('[role="alert"]')).toBeNull();
    expect(input("reply").value).toBe("hi");
  });

  it("shows a refusal under the field the server names", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    save.mockRejectedValueOnce(new Error("reply must be shorter"));
    type("reply", "hi");
    await until(() => expect(input("reply").closest('[data-testid="settings-item"]')!.textContent).toContain("reply must be shorter"));
    expect(TestBed.inject(DcfHarnessSettingsStateService).failures()).toEqual([]);
  });

  it("draws the defaults disabled while the plugin is off, asks nothing, and reads them once it is on", async () => {
    const { load, save } = open(undefined, { ...DEFAULTS, reply: "stored" });
    const { on } = TestBed.inject(DcfHarnessSettingsStateService);
    on.set(false);
    await until(() => expect(input("reply")?.disabled).toBe(true));
    expect(input("reply").value).toBe(DEFAULTS.reply);
    expect([input("repeat").disabled, find<HTMLInputElement>('[role="switch"]')!.disabled]).toEqual([true, true]);
    expect(find('[role="combobox"]')!.getAttribute("aria-disabled")).toBe("true");
    type("reply", "hi");
    expect([load.mock.calls, save.mock.calls]).toEqual([[], []]);
    on.set(true);
    await until(() => expect(input("reply")?.value).toBe("stored"));
    await until(() => expect(input("reply").disabled).toBe(false));
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenCalledExactlyOnceWith(API, { reply: "hi" }));
    // Turned off again, the form stays where it is, with what was typed.
    const kept = input("reply");
    on.set(false);
    await until(() => expect(kept.disabled).toBe(true));
    expect([input("reply") === kept, kept.value]).toEqual([true, "hi"]);
  });

  it("shows the wait, then a failed load with Retry", async () => {
    const { load } = open();
    load.mockRejectedValueOnce(new Error("no disk"));
    fixture.detectChanges();
    expect(find("ngx-decaf-spinner")).not.toBeNull();
    await until(() => expect(find('[data-testid="settings-card-error"]')?.textContent).toContain("no disk"));
    expect(find("form")).toBeNull();
    find('[data-testid="settings-card-retry"] button')!.click();
    await until(() => expect(input("reply")).not.toBeNull());
  });
});
