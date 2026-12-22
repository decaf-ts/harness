/**
 * @module harness-browser/backend/screencast/design-runtime
 * @description Element selection injected into the page while inspection is on.
 * @summary Installs `window.__dcfDesign`. The page never pushes anything: events queue here and the
 * view drains them. `designRuntime` is turned into source text, so it must stay self-contained:
 * no imports and no references outside it.
 */
function designRuntime(): void {
  const w = window as unknown as { __dcfDesign?: unknown };
  if (w.__dcfDesign !== undefined) return;

  type Item = {
    selector: string;
    tag: string;
    text: string;
    html: string;
    rect: { x: number; y: number; width: number; height: number };
    styles: Record<string, string>;
  };

  let mode: "off" | "select" = "off";
  let selection: { el: Element; item: Item }[] = [];
  let queue: unknown[] = [];
  let host: HTMLElement | undefined;
  let shadow: ShadowRoot | undefined;
  let hoverBox: HTMLElement | undefined;
  let layer: HTMLElement | undefined;
  let previousCursor = "";

  const inOverlay = (target: EventTarget | null): boolean =>
    host !== undefined && target instanceof Node && (target === host || host.contains(target));

  const selectorOf = (el: Element): string => {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node !== null && node !== document.documentElement) {
      if (node.id !== "") {
        parts.unshift(`#${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(node.id) : node.id}`);
        break;
      }
      const parent: Element | null = node.parentElement;
      const tag = node.tagName.toLowerCase();
      if (parent === null) {
        parts.unshift(tag);
        break;
      }
      const same = Array.from(parent.children).filter((child) => child.tagName === node!.tagName);
      parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
      node = parent;
    }
    return parts.join(" > ");
  };

  const itemOf = (el: Element): Item => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      selector: selectorOf(el),
      tag: el.tagName.toLowerCase(),
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
      html: el.outerHTML.slice(0, 1000),
      rect: { x: box.x, y: box.y, width: box.width, height: box.height },
      styles: {
        color: style.color,
        background: style.backgroundColor,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        fontFamily: style.fontFamily,
        opacity: style.opacity,
        borderRadius: style.borderRadius,
      },
    };
  };

  const box = (el: Element, color: string): HTMLElement => {
    const r = el.getBoundingClientRect();
    const div = document.createElement("div");
    div.style.cssText =
      `position:fixed;pointer-events:none;box-sizing:border-box;border:2px solid ${color};` +
      `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;`;
    return div;
  };

  const paint = (hover?: Element): void => {
    if (layer === undefined || hoverBox === undefined) return;
    layer.replaceChildren(...selection.map((entry) => box(entry.el, "#2f6feb")));
    hoverBox.replaceChildren(...(hover === undefined ? [] : [box(hover, "#8bb4ff")]));
  };

  const ensureOverlay = (): void => {
    if (host !== undefined) return;
    host = document.createElement("div");
    host.setAttribute("data-dcf-design-runtime", "");
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
    shadow = host.attachShadow({ mode: "closed" });
    layer = document.createElement("div");
    hoverBox = document.createElement("div");
    shadow.append(layer, hoverBox);
    document.documentElement.appendChild(host);
  };

  const setMode = (next: "off" | "select"): void => {
    if (next === mode) return;
    mode = next;
    if (next === "select") {
      ensureOverlay();
      previousCursor = document.documentElement.style.cursor;
      document.documentElement.style.cursor = "crosshair";
    } else {
      document.documentElement.style.cursor = previousCursor;
      paint();
    }
  };

  const onClick = (event: MouseEvent): void => {
    // A page script can fabricate events; only real user input selects.
    if (!event.isTrusted || mode !== "select" || inOverlay(event.target)) return;
    const el = event.target;
    if (!(el instanceof Element)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const entry = { el, item: itemOf(el) };
    if (event.shiftKey) {
      if (!selection.some((existing) => existing.el === el)) selection = [...selection, entry];
    } else {
      selection = [entry];
    }
    queue.push({ type: "selection", items: selection.map((e) => e.item) });
    paint();
  };

  const onMove = (event: MouseEvent): void => {
    if (mode !== "select" || inOverlay(event.target)) return;
    paint(event.target instanceof Element ? event.target : undefined);
  };

  const onKey = (event: KeyboardEvent): void => {
    if (!event.isTrusted || mode !== "select" || event.key !== "Escape") return;
    setMode("off");
    queue.push({ type: "mode", mode: "off" });
  };

  window.addEventListener("click", onClick, true);
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener(
    "scroll",
    () => {
      paint();
    },
    true
  );
  window.addEventListener("resize", () => {
    paint();
  });

  Object.defineProperty(window, "__dcfDesign", {
    writable: false,
    configurable: false,
    value: {
      setMode,
      clearSelection(): void {
        selection = [];
        paint();
      },
      drain(): string {
        const out = JSON.stringify(queue);
        queue = [];
        return out;
      },
    },
  });
}

/** The init script: the runtime function as a self-invoking source string. */
export function designRuntimeSource(): string {
  // `__name` shim: a minifier with keepNames may wrap inner functions in it.
  return `;(function(){var __name=function(t){return t};(${designRuntime.toString()})()})();`;
}
