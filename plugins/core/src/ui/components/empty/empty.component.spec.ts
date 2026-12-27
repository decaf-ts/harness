import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { describe, expect, it } from "vitest";
import { DcfHarnessSettingsEmptyComponent } from "./empty.component";
import { harnessSettingsEmptyTheme } from "./theme";

describe("DcfHarnessSettingsEmptyComponent", () => {
  it("draws the library empty state on a card with no border, fill or shadow", async () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessSettingsEmptyComponent],
      providers: [provideTranslateService()],
    });
    const fixture = TestBed.createComponent(DcfHarnessSettingsEmptyComponent);
    fixture.componentRef.setInput("title", "Nothing here");
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain("Nothing here");
    const card = root.querySelector(".dcf-card")!;
    for (const name of harnessSettingsEmptyTheme.card.split(" ")) expect(card.classList).toContain(name);
    fixture.destroy();
  });
});
