import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { getNgxToast } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsStateService } from "@decaf-ts/harness-core/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DummyNote } from "../../models";
import { DUMMY_NOTES_TRANSPORT } from "../../transport/notes.transport";
import { DcfHarnessDummyNotesComponent } from "./notes.component";

let fixture: ComponentFixture<DcfHarnessDummyNotesComponent>;
const all = <T extends HTMLElement = HTMLElement>(id: string): T[] => [...document.querySelectorAll<T>(`[data-testid="${id}"]`)];
const button = (id: string, index = 0): HTMLButtonElement => all(id)[index].querySelector("button")!;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

function open(...texts: string[]) {
  let rows = texts.map((text, index) => new DummyNote({ id: text, text, order: index }));
  const transport = {
    list: vi.fn(async () => rows),
    add: vi.fn(async (text: string) => (rows = [...rows, new DummyNote({ id: text, text, order: rows.length })])),
    remove: vi.fn(async (id: string) => (rows = rows.filter((note) => note.id !== id))),
  };
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), { provide: DUMMY_NOTES_TRANSPORT, useValue: transport }, DcfHarnessSettingsStateService],
  });
  fixture = TestBed.createComponent(DcfHarnessDummyNotesComponent);
  document.body.appendChild(fixture.nativeElement);
  return transport;
}
const labels = (): string[] =>
  all("dummy-note").map((row) => row.querySelector('[data-testid="settings-item-label"]')!.textContent!.trim());
const input = (): HTMLInputElement => document.querySelector<HTMLInputElement>('input[name="dummy-note"]')!;
function type(text: string): void {
  input().value = text;
  input().dispatchEvent(new Event("input", { bubbles: true }));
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

describe("DcfHarnessDummyNotesComponent", () => {
  it("says there is none yet, and adds the one typed", async () => {
    const { add } = open();
    await until(() => expect(all("dummy-notes-empty")).toHaveLength(1));
    expect(button("dummy-note-add").disabled).toBe(true);
    type(" first ");
    button("dummy-note-add").click();
    await until(() => expect(labels()).toEqual(["first"]));
    expect(add).toHaveBeenCalledExactlyOnceWith("first");
    expect(input().value).toBe("");
    expect(all("dummy-notes-empty")).toHaveLength(0);
  });

  it("deletes only after the question, and gives the focus to the next one", async () => {
    const { remove } = open("one", "two");
    await until(() => expect(labels()).toEqual(["one", "two"]));
    button("dummy-note-delete").click();
    await until(() => expect(all("settings-delete-dialog-name")[0]?.textContent).toBe("one"));
    button("settings-delete-dialog-cancel").click();
    await until(() => expect(all("settings-delete-dialog-name")).toHaveLength(0));
    expect(remove).not.toHaveBeenCalled();
    button("dummy-note-delete").click();
    await until(() => expect(all("settings-delete-dialog-confirm")).toHaveLength(1));
    button("settings-delete-dialog-confirm").click();
    await until(() => expect(labels()).toEqual(["two"]));
    expect(remove).toHaveBeenCalledExactlyOnceWith("one");
    expect(all("settings-delete-dialog-name")).toHaveLength(0);
    await until(() => expect(document.activeElement).toBe(button("dummy-note-delete")));
  });

  it("leaves a change that failed to the page, whose Retry sends it again, and keeps what was typed and the list", async () => {
    const { add, remove } = open("one");
    const { failures } = TestBed.inject(DcfHarnessSettingsStateService);
    await until(() => expect(labels()).toEqual(["one"]));
    add.mockRejectedValueOnce(new Error("too many"));
    type("two");
    button("dummy-note-add").click();
    await until(() => expect(failures()).toMatchObject([{ reason: "too many" }]));
    expect([input().value, labels(), document.querySelector('[role="alert"]')]).toEqual(["two", ["one"], null]);
    failures()[0].retry();
    await until(() => expect(labels()).toEqual(["one", "two"]));
    expect(failures()).toEqual([]);
    remove.mockRejectedValueOnce(new Error("busy disk"));
    button("dummy-note-delete").click();
    await until(() => expect(all("settings-delete-dialog-confirm")).toHaveLength(1));
    button("settings-delete-dialog-confirm").click();
    await until(() => expect(failures()).toMatchObject([{ reason: "busy disk" }]));
    expect(labels()).toEqual(["one", "two"]);
  });

  it("shows the wait, then a failed read with Retry", async () => {
    const { list } = open("one");
    list.mockRejectedValueOnce(new Error("no disk"));
    fixture.detectChanges();
    expect(document.querySelector("ngx-decaf-spinner")).not.toBeNull();
    await until(() => expect(all("settings-card-error")[0]?.textContent).toContain("no disk"));
    expect(input()).toBeNull();
    button("settings-card-retry").click();
    await until(() => expect(labels()).toEqual(["one"]));
  });

  it("shows the empty list disabled while the plugin is off, asks nothing, and reads it once it is on", async () => {
    const { list, add } = open("one");
    const { on } = TestBed.inject(DcfHarnessSettingsStateService);
    on.set(false);
    await until(() => expect(all("dummy-notes-empty")).toHaveLength(1));
    expect([input().disabled, button("dummy-note-add").disabled]).toEqual([true, true]);
    type("two");
    document.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    expect([list.mock.calls, add.mock.calls]).toEqual([[], []]);
    on.set(true);
    await until(() => expect(labels()).toEqual(["one"]));
  });
});
