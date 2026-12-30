import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import { DcfHarnessGitFindBarComponent } from "./find-bar.component";

describe("DcfHarnessGitFindBarComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitFindBarComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const one = (testid: string) => root().querySelector<HTMLElement>(`[data-testid="${testid}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitFindBarComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  it("shows the query, count, opened-only note and emits step and close", async () => {
    const steps: Array<1 | -1> = [];
    let closed = 0;
    fixture = TestBed.createComponent(DcfHarnessGitFindBarComponent);
    fixture.componentInstance.step.subscribe((step) => steps.push(step));
    fixture.componentInstance.closeEvent.subscribe(() => (closed += 1));
    fixture.componentRef.setInput("query", "needle");
    fixture.componentRef.setInput("current", 1);
    fixture.componentRef.setInput("total", 3);
    fixture.componentRef.setInput("openedOnly", true);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = one("git-find-input")!.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("needle");
    expect(input.placeholder).toBe("Find in changes");
    expect(one("git-find-count")?.textContent?.trim()).toBe("2 of 3");
    expect(one("git-find-opened")?.textContent).toContain("Only opened files were searched");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    fixture.detectChanges();
    expect(steps).toEqual([1]);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }));
    fixture.detectChanges();
    expect(steps).toEqual([1, -1]);
    input.value = "other";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe("other");
    one("git-find-next")!.click();
    one("git-find-prev")!.click();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    expect(steps).toEqual([1, -1, 1, -1]);
    expect(closed).toBe(1);
  });

  it("disables the steps while there is no match", () => {
    fixture = TestBed.createComponent(DcfHarnessGitFindBarComponent);
    fixture.detectChanges();
    expect(one("git-find-next")!.querySelector("button")!.hasAttribute("disabled")).toBe(true);
    expect(one("git-find-count")?.textContent?.trim()).toBe("0 of 0");
  });

  it("[GP-F1] draws its field and buttons with the kit controls", () => {
    fixture = TestBed.createComponent(DcfHarnessGitFindBarComponent);
    fixture.detectChanges();
    expect(one("git-find-input")?.tagName.toLowerCase()).toBe("ngx-decaf-input");
    expect(one("git-find-input")?.querySelector("input")).toBeTruthy();
    for (const id of ["git-find-prev", "git-find-next", "git-find-close"]) {
      expect(one(id)?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(one(id)?.querySelector("button")).toBeTruthy();
      for (const name of ["inline-flex", "size-6", "shrink-0"]) {
        expect(one(id)!.classList.contains(name)).toBe(true);
      }
    }
    expect(one("git-find-input")?.classList.contains("min-w-0")).toBe(true);
    expect(one("git-find-input")?.classList.contains("flex-1")).toBe(true);
  });
});
