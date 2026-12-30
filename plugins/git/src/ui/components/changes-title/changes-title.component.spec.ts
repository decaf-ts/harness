import { TestBed } from "@angular/core/testing";
import { gitSessionBadge } from "../../helpers/session-count";
import { DcfHarnessGitChangesTitleComponent } from "./changes-title.component";
import { changesTitleTheme } from "./theme";

describe("DcfHarnessGitChangesTitleComponent", () => {
  afterEach(() => gitSessionBadge.set(0));

  it("draws the count, and neither a box nor a gap without one", () => {
    const fixture = TestBed.createComponent(DcfHarnessGitChangesTitleComponent);
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    fixture.detectChanges();
    expect(root.childElementCount).toBe(0);
    expect(getComputedStyle(root).display).toBe("contents");
    gitSessionBadge.set(3);
    fixture.detectChanges();
    expect(root.textContent?.trim()).toBe("3");
    expect([...(root.firstElementChild?.classList ?? [])].sort()).toEqual(changesTitleTheme.badge.split(" ").sort());
    fixture.destroy();
  });
});
