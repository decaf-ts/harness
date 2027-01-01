import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { FormControl } from "@angular/forms";
import { of } from "rxjs";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { DcfCheckboxComponent, DcfInputFieldComponent, DcfRendererComponent, DcfSelectComponent, NgxMediaService } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessSettingsItemComponent } from "./item.component";
import { harnessSettingsItemTheme } from "./theme";

@Component({
  imports: [DcfHarnessSettingsItemComponent, DcfCheckboxComponent, DcfInputFieldComponent, DcfSelectComponent],
  template: `
    <ngx-decaf-harness-settings-item label="Name" [helperText]="helper()" [required]="true" [theme]="theme()">
      @switch (kind()) {
        @case ("input") {
          <ngx-decaf-input name="field" value="x" [ariaDescribedBy]="extra()" />
        }
        @case ("select") {
          <ngx-decaf-select name="field" [options]="[{ value: 'a', text: 'A' }]" value="a" />
        }
        @case ("switch") {
          <ngx-decaf-checkbox name="field" [switcher]="true" />
        }
        @case ("hidden") {
          <div data-testid="field" hidden></div>
        }
      }
    </ngx-decaf-harness-settings-item>
  `,
})
class HostComponent {
  readonly kind = signal("input");
  readonly helper = signal<string | undefined>("Shown on the page");
  readonly extra = signal<string | undefined>(undefined);
  readonly theme = signal<Record<string, string> | undefined>(undefined);
}

describe("DcfHarnessSettingsItemComponent", () => {
  let fixture: ComponentFixture<HostComponent>;

  function mount(kind = "input"): HTMLElement {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => fixture?.destroy());

  it("draws label and helper on the left and only the control on the right", () => {
    const root = mount();
    const [left, right] = [...root.querySelector('[data-testid="settings-item"]')!.children];
    expect(left.textContent).toContain("Name");
    expect(left.textContent).toContain("Shown on the page");
    expect(right.querySelector("input")).not.toBeNull();
    expect(right.querySelector("label, p")).toBeNull();
  });

  it.each([
    ["input", "input"],
    ["select", '[role="combobox"]'],
    ["switch", 'input[role="switch"]'],
  ])("names the %s with the visible label and helper", (kind, selector) => {
    const root = mount(kind);
    const control = root.querySelector<HTMLElement>(selector)!;
    const label = root.querySelector<HTMLLabelElement>('[data-testid="settings-item-label"]')!;
    expect(control.getAttribute("aria-labelledby")).toBe(label.id);
    expect(label.htmlFor).toBe(control.id);
    const ids = control.getAttribute("aria-describedby")!.split(" ");
    for (const id of ids) expect(document.getElementById(id) ?? root.querySelector(`[id="${id}"]`), id).not.toBeNull();
    expect(ids).toContain(root.querySelector('[data-testid="settings-item-helper"]')!.id);
  });

  it("keeps the descriptions the control already has", () => {
    const root = mount();
    fixture.componentInstance.extra.set("own-id");
    fixture.detectChanges();
    const described = root.querySelector("input")!.getAttribute("aria-describedby")!;
    expect(described).toContain("own-id");
    expect(described).toContain(root.querySelector('[data-testid="settings-item-helper"]')!.id);
  });

  it.each([
    ["text", "a", "input"],
    ["number", 3, 'input[type="number"]'],
    ["select", "b", '[role="combobox"]'],
    ["checkbox", true, 'input[role="switch"]'],
  ])("declared as a %s field, draws its input bound to the form control", async (type, value, selector) => {
    TestBed.configureTestingModule({
      imports: [DcfRendererComponent, DcfHarnessSettingsItemComponent],
      providers: [provideTranslateService()],
    });
    const control = new FormControl<unknown>(value);
    const renderer = TestBed.createComponent(DcfRendererComponent);
    renderer.componentRef.setInput("definition", {
      tag: "ngx-decaf-harness-settings-item",
      props: {
        name: "field",
        label: "Name",
        helperText: "Shown on the page",
        type,
        value,
        formControl: control,
        ...(type === "select" ? { options: ["a", "b"].map((text) => ({ value: text, text })) } : {}),
        ...(type === "checkbox" ? { switcher: true } : {}),
      },
    });
    const root = renderer.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(root.querySelector(selector)?.getAttribute("aria-labelledby")).toBeTruthy();
    });
    expect(root.querySelectorAll('[data-testid="settings-item"]')).toHaveLength(1);
    expect(root.textContent!.split("Name")).toHaveLength(2);
    expect(root.textContent!.split("Shown on the page")).toHaveLength(2);
    if (type === "checkbox") {
      root.querySelector<HTMLInputElement>(selector)!.click();
      expect(control.value).toBe(false);
    } else if (type !== "select") {
      const input = root.querySelector<HTMLInputElement>(selector)!;
      expect(input.value).toBe(String(value));
      input.value = "7";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      expect(String(control.value)).toBe("7");
    } else expect(root.querySelector(selector)!.textContent).toContain("b");
    renderer.destroy();
  });

  it("gives every option a text, for a list, a function and a promise, and keeps the other fields", async () => {
    TestBed.configureTestingModule({
      imports: [DcfRendererComponent, DcfHarnessSettingsItemComponent],
      providers: [provideTranslateService()],
    });
    let live: unknown[] = [];
    const list = ["a", { value: "", text: "None" }, { value: "" }, { value: "b", text: "B", disabled: true }, "a"];
    for (const options of [list, () => live, async () => live]) {
      const renderer = TestBed.createComponent(DcfRendererComponent);
      // The list of a function is filled after the model is declared.
      live = list;
      renderer.componentRef.setInput("definition", {
        tag: "ngx-decaf-harness-settings-item",
        props: { name: "field", label: "Name", type: "select", required: true, startEmpty: false, value: "b", formControl: new FormControl("b"), options },
      });
      await vi.waitFor(() => {
        renderer.detectChanges();
        const select = renderer.debugElement.query((node) => node.componentInstance instanceof DcfSelectComponent);
        const drawn = (select.componentInstance as DcfSelectComponent).options() as { value: unknown; text: string; disabled?: boolean }[];
        expect(drawn.map(({ value, text, disabled }) => [value, text, !!disabled])).toEqual([
          ["a", "a", false],
          ["default", "None", false],
          ["b", "B", true],
        ]);
      });
      renderer.destroy();
    }
  });

  it("draws folder, file and folders kinds with the folder field", async () => {
    TestBed.configureTestingModule({
      imports: [DcfRendererComponent, DcfHarnessSettingsItemComponent],
      providers: [
        provideTranslateService(),
        { provide: HarnessUiApi, useValue: { hostDirectoryPickAvailable: () => of({ available: false }) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { settings: { item: { addFolder: "Add folder", removeFolder: "Remove folder {path}" } } });
    translate.use("en");

    const folder = new FormControl<unknown>("/start");
    const renderer = TestBed.createComponent(DcfRendererComponent);
    renderer.componentRef.setInput("definition", {
      tag: "ngx-decaf-harness-settings-item",
      props: { name: "outputDir", label: "Output", helperText: "Where", type: "text", kind: "folder", value: "/start", formControl: folder },
    });
    const root = renderer.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(root.querySelector<HTMLInputElement>('[data-testid="settings-folder-field"] [data-folder-text] input')?.value).toBe("/start");
    });
    renderer.destroy();

    const fileRenderer = TestBed.createComponent(DcfRendererComponent);
    fileRenderer.componentRef.setInput("definition", {
      tag: "ngx-decaf-harness-settings-item",
      props: { name: "chromePath", label: "Chrome", type: "text", kind: "file", value: "", formControl: new FormControl("") },
    });
    const fileRoot = fileRenderer.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fileRenderer.detectChanges();
      expect(fileRoot.querySelector('[data-testid="settings-folder-field"]')).not.toBeNull();
    });
    expect(fileRoot.querySelector('[data-folder-toggle]')).toBeNull();
    fileRenderer.destroy();

    const roots = new FormControl<unknown>("/a, /b");
    const listRenderer = TestBed.createComponent(DcfRendererComponent);
    listRenderer.componentRef.setInput("definition", {
      tag: "ngx-decaf-harness-settings-item",
      props: { name: "customRoots", label: "Roots", type: "text", kind: "folders", value: "/a, /b", formControl: roots },
    });
    const listRoot = listRenderer.nativeElement as HTMLElement;
    const rowInputs = () => Array.from(listRoot.querySelectorAll<HTMLInputElement>('[data-testid^="settings-folder-root-"] input'));
    await vi.waitFor(() => {
      listRenderer.detectChanges();
      expect(rowInputs().map((input) => input.value)).toEqual(["/a", "/b"]);
    });
    const addButton = listRoot.querySelector<HTMLElement>('[data-testid="settings-folder-add"]')!;
    expect(addButton.parentElement?.className).toContain("justify-end");
    const folderRows = Array.from(listRoot.querySelectorAll<HTMLElement>('[data-testid="settings-folder-row"]'));
    expect(folderRows).toHaveLength(2);
    for (const row of folderRows) {
      expect(row.children[0].className).toContain("flex-1");
      expect(row.children[1].getAttribute("data-testid")).toBe("settings-folder-remove");
    }
    listRoot.querySelector<HTMLButtonElement>('[data-testid="settings-folder-add"] button')!.click();
    await vi.waitFor(() => {
      listRenderer.detectChanges();
      expect(rowInputs()).toHaveLength(3);
    });
    listRoot.querySelectorAll<HTMLButtonElement>('[data-testid="settings-folder-remove"] button')[1]!.click();
    expect(roots.value).toBe("/a");
    listRenderer.destroy();
  });

  it("draws no helper when there is none", () => {
    const root = mount();
    fixture.componentInstance.helper.set(undefined);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="settings-item-helper"]')).toBeNull();
  });

  it("translates the options with the language and follows a change", async () => {
    TestBed.configureTestingModule({
      imports: [DcfRendererComponent, DcfHarnessSettingsItemComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { settings: { pref: { options: { a: "Alpha", b: "Beta" } } } });
    translate.setTranslation("pt", { settings: { pref: { options: { a: "Alfa", b: "Beta-pt" } } } });
    translate.use("en");
    const renderer = TestBed.createComponent(DcfRendererComponent);
    renderer.componentRef.setInput("definition", {
      tag: "ngx-decaf-harness-settings-item",
      props: {
        name: "field",
        label: "Name",
        type: "select",
        required: true,
        startEmpty: false,
        value: "a",
        formControl: new FormControl("a"),
        options: [
          { value: "a", text: "settings.pref.options.a" },
          { value: "b", text: "settings.pref.options.b" },
        ],
      },
    });
    const root = renderer.nativeElement as HTMLElement;
    const drawn = () => {
      const select = renderer.debugElement.query((node) => node.componentInstance instanceof DcfSelectComponent);
      return ((select?.componentInstance as DcfSelectComponent | undefined)?.options() ?? []) as { value: unknown; text: string }[];
    };
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(drawn().map(({ value, text }) => [value, text])).toEqual([
        ["a", "Alpha"],
        ["b", "Beta"],
      ]);
      expect(root.querySelector('[role="combobox"]')?.textContent).toContain("Alpha");
    });
    translate.use("pt");
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(drawn().map(({ value, text }) => [value, text])).toEqual([
        ["a", "Alfa"],
        ["b", "Beta-pt"],
      ]);
      expect(root.querySelector('[role="combobox"]')?.textContent).toContain("Alfa");
    });
    renderer.destroy();
  });

  it("carries every theme slot, and an override replaces only its slot", () => {
    const root = mount();
    const rendered = (classes: string): boolean =>
      [...root.querySelectorAll("*")].some((element) =>
        classes.split(/\s+/).filter(Boolean).every((name) => element.classList.contains(name))
      );
    // The slots of a plugin that is off are not drawn here.
    for (const [slot, classes] of Object.entries(harnessSettingsItemTheme))
      if (!slot.startsWith("off")) expect(rendered(classes), slot).toBe(true);
    fixture.componentInstance.theme.set({ helper: "text-lg" });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="settings-item-helper"]')!.className).toBe("text-lg");
    expect(rendered(harnessSettingsItemTheme.label)).toBe(true);
  });

  it("hides the row of a hidden field", () => {
    mount("hidden");
    expect(harnessSettingsItemTheme.root).toContain("has-[[data-testid=field][hidden]]:hidden");
  });

  it("follows the dark palette", () => {
    const root = mount();
    const host = root.querySelector("ngx-decaf-harness-settings-item")!;
    const dark = TestBed.inject(NgxMediaService).isDarkModeSignal();
    expect(host.classList.contains("dcf-palette-dark")).toBe(dark);
  });

  it("shows a literal label and helper as typed, never as translation keys", async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", { settings: { menu: "Menu" }, x: "translated" });
    translate.use("en");
    const item = TestBed.createComponent(DcfHarnessSettingsItemComponent);
    item.componentRef.setInput("literal", true);
    item.componentRef.setInput("label", "settings.menu");
    item.componentRef.setInput("helperText", "x {{x}}");
    item.detectChanges();
    const text = (id: string) => (item.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)!.textContent!.trim();
    expect(text("settings-item-label")).toBe("settings.menu");
    expect(text("settings-item-helper")).toBe("x {{x}}");
  });

  async function mountDeclared(
    control: FormControl<unknown>,
    restoreValue?: string
  ): Promise<{ renderer: ComponentFixture<DcfRendererComponent>; root: HTMLElement; button: () => HTMLButtonElement | null }> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfRendererComponent, DcfHarnessSettingsItemComponent],
      providers: [provideTranslateService()],
    });
    const renderer = TestBed.createComponent(DcfRendererComponent);
    renderer.componentRef.setInput("definition", {
      tag: "ngx-decaf-harness-settings-item",
      props: {
        name: "field",
        label: "Name",
        helperText: "Help",
        type: "textarea",
        rows: 4,
        value: control.value,
        formControl: control,
        ...(restoreValue !== undefined ? { restoreValue } : {}),
      },
    });
    const root = renderer.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(root.querySelector("textarea")).not.toBeNull();
    });
    return {
      renderer,
      root,
      button: () => root.querySelector<HTMLButtonElement>('[data-testid="settings-item-restore"] button'),
    };
  }

  it("restores the default and saves it once", async () => {
    const control = new FormControl<unknown>("Changed text");
    const { renderer, root, button } = await mountDeclared(control, "Default text");
    expect(button()).not.toBeNull();
    const field = root.querySelector<HTMLTextAreaElement>("textarea")!;
    const saved = vi.fn();
    field.addEventListener("change", saved);
    button()!.click();
    expect(control.value).toBe("Default text");
    expect(saved).toHaveBeenCalledTimes(1);
    renderer.destroy();
  });

  it("the button is off at the default", async () => {
    const control = new FormControl<unknown>("Default text");
    const { renderer, button } = await mountDeclared(control, "Default text");
    expect(button()!.disabled).toBe(true);
    control.setValue("Other text");
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(button()!.disabled).toBe(false);
    });
    control.setValue("  Default text  ");
    await vi.waitFor(() => {
      renderer.detectChanges();
      expect(button()!.disabled).toBe(true);
    });
    renderer.destroy();
  });

  it("with no default there is no button", async () => {
    const control = new FormControl<unknown>("Any text");
    const { renderer, root, button } = await mountDeclared(control, undefined);
    expect(button()).toBeNull();
    expect(root.querySelector('[data-testid="settings-item-restore"]')).toBeNull();
    renderer.destroy();
  });
});
