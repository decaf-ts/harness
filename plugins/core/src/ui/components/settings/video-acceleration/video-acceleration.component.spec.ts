import { FormControl } from "@angular/forms";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generalSettingsValues } from "../../../../shared/settings";
import { HarnessPreferencesService } from "../../../preferences/harness-preferences.service";
import { DcfHarnessSettingsVideoAccelerationComponent } from "./video-acceleration.component";

describe("DcfHarnessSettingsVideoAccelerationComponent", () => {
  let fixture: ComponentFixture<DcfHarnessSettingsVideoAccelerationComponent>;
  let root: HTMLElement;
  let control: FormControl<boolean>;
  const saveGeneral = vi.fn(async (values: Partial<{ videoAcceleration: boolean }>) => ({
    ...generalSettingsValues(),
    ...values,
  }));
  const invoke = vi.fn(async () => undefined);

  beforeEach(() => {
    saveGeneral.mockReset();
    saveGeneral.mockImplementation(async (values) => ({
      ...generalSettingsValues(),
      ...values,
    }));
    invoke.mockClear();
    vi.stubGlobal("__TAURI__", { core: { invoke } });
    TestBed.configureTestingModule({
      imports: [DcfHarnessSettingsVideoAccelerationComponent],
      providers: [
        provideTranslateService(),
        { provide: HarnessPreferencesService, useValue: { saveGeneral } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", {
      settings: {
        cancel: "Cancel",
        desktop: {
          videoAcceleration: {
            confirm: {
              title: "Restart to apply video acceleration?",
              message: "The app will restart. Running work stops.",
              action: "Save and restart",
            },
            restartFailed: "The change was saved, but the app could not restart.",
          },
        },
      },
    });
    translate.use("en");
    control = new FormControl(false, { nonNullable: true });
    fixture = TestBed.createComponent(DcfHarnessSettingsVideoAccelerationComponent);
    fixture.componentRef.setInput("formControl", control);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
  });

  afterEach(() => {
    fixture?.destroy();
    root?.remove();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  const toggle = (): HTMLInputElement => root.querySelector<HTMLInputElement>('input[name="videoAcceleration"]')!;
  const dialog = (): HTMLElement | null => root.querySelector('ngx-decaf-dialog [role="dialog"]');
  const clickIn = (testId: string): void => {
    root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`)!.click();
  };

  it("opens the confirmation on toggle and Cancel puts the switch back without saving", async () => {
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog()?.getAttribute("aria-label")).toBe("Restart to apply video acceleration?");
    expect(root.querySelector('[role="dialog"]')?.textContent).toContain("The app will restart");
    expect(saveGeneral).not.toHaveBeenCalled();

    clickIn("video-acceleration-cancel");
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog()).toBeNull();
    expect(toggle().checked).toBe(false);
    expect(control.value).toBe(false);
    expect(saveGeneral).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("puts the focus on Cancel when the confirmation opens", async () => {
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const cancel = root.querySelector<HTMLButtonElement>('[data-testid="video-acceleration-cancel"] button');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(cancel).not.toBeNull();
      expect(document.activeElement).toBe(cancel);
    });
  });

  it("a close without confirming also puts the switch back and saves nothing", async () => {
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid="dialog-close"] button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog()).toBeNull();
    expect(toggle().checked).toBe(false);
    expect(saveGeneral).not.toHaveBeenCalled();
  });

  it("Confirm saves the field and restarts the desktop app at the current path and query", async () => {
    window.history.replaceState(null, "", "/settings/general?tab=desktop");
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    clickIn("video-acceleration-confirm-save");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(saveGeneral).toHaveBeenCalledWith({ videoAcceleration: true });
      expect(invoke).toHaveBeenCalledWith("restart_app_at", {
        path: "/settings/general?tab=desktop",
      });
    });
    fixture.detectChanges();
    expect(control.value).toBe(true);
    expect(toggle().checked).toBe(true);
    expect(root.querySelector('[data-testid="video-acceleration-error"]')).toBeNull();
  });

  it("ignores close, mask and Escape while the save runs and keeps the confirmation open", async () => {
    let finishSave: (() => void) | undefined;
    saveGeneral.mockImplementationOnce(
      (values) =>
        new Promise((resolve) => {
          finishSave = () => resolve({ ...generalSettingsValues(), ...values });
        })
    );
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    clickIn("video-acceleration-confirm-save");
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-testid="dialog-close"] button')!.click();
    root.querySelector<HTMLElement>('[role="presentation"]')!.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog()).not.toBeNull();
    expect(saveGeneral).toHaveBeenCalledTimes(1);
    expect(invoke).not.toHaveBeenCalled();
    finishSave?.();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(invoke).toHaveBeenCalledWith("restart_app_at", { path: "/" });
    });
  });

  it("a failed save reverts the switch, shows the reason and does not restart", async () => {
    saveGeneral.mockRejectedValueOnce(new Error("videoAcceleration refused"));
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    clickIn("video-acceleration-confirm-save");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="video-acceleration-error"]')?.textContent).toContain(
        "videoAcceleration refused"
      );
    });
    expect(toggle().checked).toBe(false);
    expect(control.value).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("a failed restart keeps the saved value and says so", async () => {
    invoke.mockRejectedValueOnce(new Error("no restart"));
    toggle().click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    clickIn("video-acceleration-confirm-save");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="video-acceleration-error"]')?.textContent).toContain(
        "The change was saved, but the app could not restart."
      );
    });
    expect(control.value).toBe(true);
    expect(toggle().checked).toBe(true);
  });
});
