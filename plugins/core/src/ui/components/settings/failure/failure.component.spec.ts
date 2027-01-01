import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { en, pt } from "@harness/testing/catalogs";
import { DcfHarnessSettingsStateService } from "../../../services/settings-state.service";
import { DcfHarnessSettingsFailureComponent } from "./failure.component";
import { harnessSettingsFailureTheme } from "./theme";

let fixture: ComponentFixture<DcfHarnessSettingsFailureComponent>;
let root: HTMLElement;
let state: DcfHarnessSettingsStateService;
const alert = (): HTMLElement | null => root.querySelector('[role="alert"]');
const button = (): HTMLButtonElement => root.querySelector("button")!;

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideTranslateService(), DcfHarnessSettingsStateService] });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.setTranslation("pt", pt);
  translate.use("en");
  state = TestBed.inject(DcfHarnessSettingsStateService);
  fixture = TestBed.createComponent(DcfHarnessSettingsFailureComponent);
  root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  fixture.detectChanges();
});

afterEach(() => {
  fixture.destroy();
  root.remove();
  document.body.removeAttribute("tabindex");
  document.body.blur();
});

it("draws nothing until something fails, then says what in our words, with one Retry, and takes no focus", () => {
  expect(root.childElementCount).toBe(0);
  document.body.tabIndex = -1;
  document.body.focus();
  state.fail({ owner: {}, text: "settings.failure.save", reason: "settings.failure.offline", retry: vi.fn() });
  fixture.detectChanges();
  expect(root.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(alert()!.textContent).toContain("Could not save. The server did not answer.");
  expect(root.querySelectorAll("button")).toHaveLength(1);
  expect(button().textContent!.trim()).toBe("Retry");
  expect(button().tabIndex).toBe(0);
  expect(document.activeElement).toBe(document.body);
  TestBed.inject(TranslateService).use("pt");
  fixture.detectChanges();
  expect(alert()!.textContent).toContain("Não foi possível salvar. O servidor não respondeu.");
  for (const classes of Object.values(harnessSettingsFailureTheme))
    expect([...root.querySelectorAll("*")].some((item) => classes.split(" ").every((name) => item.classList.contains(name)))).toBe(true);
});

it("shows the newest of several, tries all of them again and stays until each one works", async () => {
  const owners = [{}, {}];
  const retries = [vi.fn(), vi.fn()];
  owners.forEach((owner, index) => state.fail({ owner, text: "settings.failure.save", reason: `reason ${index}`, retry: retries[index] }));
  fixture.detectChanges();
  expect(alert()!.textContent).toContain("reason 1");
  button().click();
  await fixture.whenStable();
  fixture.detectChanges();
  for (const retry of retries) expect(retry).toHaveBeenCalledTimes(1);
  expect(alert()).not.toBeNull();
  state.recover(owners[1]);
  fixture.detectChanges();
  expect(alert()!.textContent).toContain("reason 0");
  state.recover(owners[0]);
  fixture.detectChanges();
  expect(alert()).toBeNull();
});
