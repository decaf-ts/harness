/**
 * @module harness/testing/in-view
 * @description `IntersectionObserver` for a spec: jsdom has no layout, so the spec says what is on screen.
 */
import { vi } from "vitest";

/**
 * @description Replaces `IntersectionObserver` and gives what brings an element into view
 * @summary Until it is called nothing is on screen. Undo it with `vi.unstubAllGlobals()`.
 * @return {function(Element | null): void} tells the ones looking at the element, or at one inside it, that it is on screen.
 * @function stubInView
 */
export function stubInView(): (element: Element | null) => void {
  const looking = new Map<Element, () => void>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private element?: Element;
      constructor(private readonly tell: (entries: { isIntersecting: boolean }[]) => void) {}
      observe(element: Element): void {
        this.element = element;
        looking.set(element, () => this.tell([{ isIntersecting: true }]));
      }
      disconnect(): void {
        if (this.element) looking.delete(this.element);
      }
    }
  );
  return (element) => {
    for (const [seen, tell] of [...looking]) if (element?.contains(seen)) tell();
  };
}
