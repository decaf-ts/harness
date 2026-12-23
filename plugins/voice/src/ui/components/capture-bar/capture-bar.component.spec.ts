import { TestBed } from "@angular/core/testing";
import { TranslateModule } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessVoiceCaptureBarComponent } from "./capture-bar.component";

describe("the capture row", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), DcfHarnessVoiceCaptureBarComponent],
    }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  it("C2 the bars follow the voice", async () => {
    let level = 0;
    const created = TestBed.createComponent(DcfHarnessVoiceCaptureBarComponent);
    created.componentRef.setInput("level", () => level);
    created.detectChanges();
    const heights = () =>
      Array.from(created.nativeElement.querySelectorAll("line") as NodeListOf<SVGLineElement>, (line) =>
        Math.round(Number(line.getAttribute("y2")) - Number(line.getAttribute("y1")))
      );
    expect(heights()).toHaveLength(80);
    expect(new Set(heights())).toEqual(new Set([2]));
    level = 0.1;
    await vi.advanceTimersByTimeAsync(50);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(50);
    created.detectChanges();
    expect(heights().slice(-3)).toEqual([2, 19, 36]);
  });

  it("a press on the row stops, and a press on cancel does not", () => {
    const created = TestBed.createComponent(DcfHarnessVoiceCaptureBarComponent);
    created.componentRef.setInput("level", () => 0);
    const stopped = vi.fn();
    const cancelled = vi.fn();
    created.componentInstance.stopEvent.subscribe(stopped);
    created.componentInstance.cancelEvent.subscribe(cancelled);
    created.detectChanges();
    const root = created.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-testid="voice-capture-cancel"] button')!.click();
    expect([cancelled.mock.calls.length, stopped.mock.calls.length]).toEqual([1, 0]);
    root.querySelector<HTMLElement>('[data-testid="voice-capture-bar"]')!.click();
    expect(stopped).toHaveBeenCalledTimes(1);
  });
});
