import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { NgxRenderingEngine, getNgxToast } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { Model, max, model, required, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessSettingsSaveQueueService } from "../../../services/save-queue.service";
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
    providers: [provideTranslateService(), { provide: HARNESS_UI_API_BASE, useValue: API.baseUrl }, { provide: HARNESS_UI_API_TOKEN, useValue: () => API.token }],
  });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfHarnessSettingsGroupComponent);
  fixture.componentRef.setInput("title", "Answer");
  for (const [name, value] of Object.entries({ settings: GroupSpecSettings, fields, ...transport })) fixture.componentRef.setInput(name, value);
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

  it("says that a save failed, keeps what was typed and sends it again with Retry", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    save.mockRejectedValueOnce(new Error("reply must be shorter"));
    type("reply", "hi");
    await until(() => expect(find('[data-testid="settings-card-error"]')?.textContent).toContain("reply must be shorter"));
    expect(find('[data-testid="settings-card-error"] [role="alert"]')).not.toBeNull();
    expect(input("reply").value).toBe("hi");
    find('[data-testid="settings-card-retry"] button')!.click();
    await until(() => expect(find('[data-testid="settings-card-error"]')).toBeNull());
    expect(save.mock.calls).toEqual([[API, { reply: "hi" }], [API, { reply: "hi" }]]);
  });

  it("sends a value put back while another change waits", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    let answer!: (values: Record<string, unknown>) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenCalledExactlyOnceWith(API, { reply: "hi" }));
    type("repeat", "3");
    type("reply", DEFAULTS.reply);
    answer({ ...DEFAULTS, reply: "hi" });
    await until(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.lastCall![1]).toMatchObject({ reply: DEFAULTS.reply });
  });

  it("reads the settings only after a save still on its way", async () => {
    const { load } = open();
    let sent = (): void => undefined;
    const saving = TestBed.inject(DcfHarnessSettingsSaveQueueService).push(
      `settings.${GroupSpecSettings.name}.reply,repeat,letters,lines`,
      {},
      () => new Promise<void>((resolve) => (sent = resolve))
    );
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(load).not.toHaveBeenCalled();
    sent();
    await saving;
    await until(() => expect(input("reply")).not.toBeNull());
  });

  it("shows the wait, then a failed load with Retry", async () => {
    const { load } = open();
    load.mockRejectedValueOnce(new Error("offline"));
    fixture.detectChanges();
    expect(find("ngx-decaf-spinner")).not.toBeNull();
    await until(() => expect(find('[data-testid="settings-card-error"]')?.textContent).toContain("offline"));
    expect(find("form")).toBeNull();
    find('[data-testid="settings-card-retry"] button')!.click();
    await until(() => expect(input("reply")).not.toBeNull());
  });
});
