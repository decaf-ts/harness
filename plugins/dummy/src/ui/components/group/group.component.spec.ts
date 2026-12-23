import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { NgxRenderingEngine } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsSaveQueueService } from "@decaf-ts/harness-core/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DUMMY_SETTINGS } from "../../models";
import { DUMMY_SETTINGS_TRANSPORT } from "../../transport/settings.transport";
import { DcfHarnessDummyGroupComponent } from "./group.component";

let fixture: ComponentFixture<DcfHarnessDummyGroupComponent>;
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

function open(fields = ["reply", "repeat", "letters", "lines"], stored = { ...DEFAULT_DUMMY_SETTINGS }) {
  const transport = {
    load: vi.fn<() => Promise<Record<string, unknown>>>(async () => ({ ...stored })),
    save: vi.fn<(values: object) => Promise<Record<string, unknown>>>(async (values) => ({ ...Object.assign(stored, values) })),
  };
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), { provide: DUMMY_SETTINGS_TRANSPORT, useValue: transport }],
  });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfHarnessDummyGroupComponent);
  fixture.componentRef.setInput("title", "dummy.groups.answer");
  fixture.componentRef.setInput("fields", fields);
  document.body.appendChild(fixture.nativeElement);
  return transport;
}
const input = (name: string): HTMLInputElement => find<HTMLInputElement>(`input[name="${name}"]`)!;
function type(name: string, value: string): void {
  input(name).value = value;
  for (const event of ["input", "change"]) input(name).dispatchEvent(new Event(event, { bubbles: true }));
  fixture.detectChanges();
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessDummyGroupComponent", () => {
  it("draws the title over a card of the core, and only its fields", async () => {
    open(["reply"]);
    await until(() => expect(input("reply")?.value).toBe(DEFAULT_DUMMY_SETTINGS.reply));
    expect(find('[data-testid="settings-card-title"]')!.textContent!.trim()).toBe("dummy.groups.answer");
    expect(input("reply").closest('[data-testid="settings-card-body"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid="settings-item"]')).toHaveLength(1);
    expect(find('[data-testid="submit-btn"]')).toBeNull();
  });

  it("saves each change on its own, only what changed: a text, a number, a switch and a select", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenLastCalledWith({ reply: "hi" }));
    type("repeat", "3");
    await until(() => expect(String((save.mock.lastCall![0] as { repeat: unknown }).repeat)).toBe("3"));
    find('[role="switch"]')!.click();
    await until(() => expect(save).toHaveBeenLastCalledWith({ lines: true }));
    find('[role="combobox"]')!.click();
    await until(() => expect(document.querySelectorAll('[role="option"]')).toHaveLength(2));
    document.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
    await until(() => expect(save).toHaveBeenLastCalledWith({ letters: "upper" }));
    expect(save).toHaveBeenCalledTimes(4);
  });

  it("holds a value that is not valid, and sends the others", async () => {
    const { save } = open();
    await until(() => expect(input("repeat")).not.toBeNull());
    type("repeat", "11");
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenCalledExactlyOnceWith({ reply: "hi" }));
    expect(input("repeat").value).toBe("11");
  });

  it("says that a save failed, keeps what was typed and sends it again with Retry", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    save.mockRejectedValueOnce(new Error("reply must be shorter"));
    type("reply", "hi");
    await until(() => expect(find('[data-testid="dummy-group-error"]')?.textContent).toContain("reply must be shorter"));
    expect(find('[data-testid="dummy-group-error"] [role="alert"]')).not.toBeNull();
    expect(input("reply").value).toBe("hi");
    find('[data-testid="dummy-group-retry"] button')!.click();
    await until(() => expect(find('[data-testid="dummy-group-error"]')).toBeNull());
    expect(save.mock.calls).toEqual([[{ reply: "hi" }], [{ reply: "hi" }]]);
  });

  it("sends a value put back while another change waits", async () => {
    const { save } = open();
    await until(() => expect(input("reply")).not.toBeNull());
    let answer!: (values: Record<string, unknown>) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    type("reply", "hi");
    await until(() => expect(save).toHaveBeenCalledExactlyOnceWith({ reply: "hi" }));
    type("repeat", "3");
    type("reply", DEFAULT_DUMMY_SETTINGS.reply);
    answer({ ...DEFAULT_DUMMY_SETTINGS, reply: "hi" });
    await until(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.lastCall![0]).toMatchObject({ reply: DEFAULT_DUMMY_SETTINGS.reply });
  });

  it("reads the settings only after a save still on its way", async () => {
    const { load } = open();
    let sent = (): void => undefined;
    const saving = TestBed.inject(DcfHarnessSettingsSaveQueueService).push(
      "dummy.settings.reply,repeat,letters,lines",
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
    await until(() => expect(find('[data-testid="dummy-group-error"]')?.textContent).toContain("offline"));
    expect(find("form")).toBeNull();
    find('[data-testid="dummy-group-retry"] button')!.click();
    await until(() => expect(input("reply")).not.toBeNull());
  });
});
