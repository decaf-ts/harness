import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it } from "vitest";
import { DcfHarnessDummyBoardButtonComponent } from "./board-button.component";

afterEach(() => TestBed.resetTestingModule());

it("draws the button of the board with the id of the project in its title", () => {
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(DcfHarnessDummyBoardButtonComponent);
  fixture.componentRef.setInput("projectId", "project-ops");
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const button = root.querySelector<HTMLElement>('[data-testid="dummy-board-button"]');
  expect(button).not.toBeNull();
  expect(button!.tagName).toBe("NGX-DECAF-BUTTON");
  expect(button!.getAttribute("title")).toBe("project-ops");
  expect(button!.textContent).toContain("dummy.boardButton.label");
});
