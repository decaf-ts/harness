/**
 * @module harness-core/ui/directives/harness-in-view.directive
 * @description Says when an element comes into view, for the end of a list that loads its next rows by itself.
 * @summary Works in any scrolling region: the page, a menu, a window. It looks again each time it is turned on, so an
 * answer that did not fill the screen asks for the next one, and one that did waits for the scroll.
 */
import { Directive, ElementRef, effect, inject, input, output } from "@angular/core";

/**
 * @description Emits when the element is on screen (`[harnessInView]`)
 * @class HarnessInViewDirective
 * @category HarnessUI
 * @example
 * ```html
 * <div [harnessInView]="!loading()" (inViewEvent)="more()">...the wait...</div>
 * ```
 */
@Directive({ selector: "[harnessInView]", standalone: true })
export class HarnessInViewDirective {
  /** Whether to look. Turn it off while the rows are on their way. */
  readonly looking = input.required<boolean>({ alias: "harnessInView" });
  /** The element is on screen, or 200px from it when the page is what scrolls. */
  readonly inViewEvent = output<void>();

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    effect((onCleanup) => {
      if (!this.looking()) return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.at(-1)?.isIntersecting) this.inViewEvent.emit();
        },
        { rootMargin: "200px" }
      );
      observer.observe(nativeElement);
      onCleanup(() => observer.disconnect());
    });
  }
}
