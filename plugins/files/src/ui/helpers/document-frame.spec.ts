/**
 * @module harness-files/ui/helpers/document-frame.spec
 * @description Coverage of the document viewer map and the frame message filter.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import pt from "../i18n/pt.json";
import {
  DOCUMENT_FRAME_SANDBOX,
  documentExtraFiles,
  documentFrameCsp,
  documentFrameHtml,
  documentFrameNonce,
  documentViewerForPath,
  frameMessageOf,
  missingExtraKey,
} from "./document-frame";

describe("document frame", () => {
  it("maps documents to their extra and keeps the frame sandboxed", () => {
    expect(DOCUMENT_FRAME_SANDBOX).toBe("allow-scripts");
    expect(documentFrameHtml("n1")).not.toContain("allow-same-origin");
    expect(documentViewerForPath("docs/a.docx")).toMatchObject({ viewer: "word", extra: "word" });
    expect(documentViewerForPath("slides/a.pptx")).toMatchObject({ viewer: "powerpoint", extra: "powerpoint" });
    for (const name of ["a.xlsx", "a.xls", "a.ods", "a.csv", "a.tsv"]) {
      expect(documentViewerForPath(name), name).toMatchObject({ viewer: "sheets", extra: "sheets" });
    }
    expect(documentViewerForPath("a.pdf")).toMatchObject({ viewer: "pdf", extra: "pdf" });
    expect(documentViewerForPath("a.txt")).toBeNull();
    expect(documentExtraFiles("sheets")).toEqual(["xlsx.full.min.js"]);
    expect(documentExtraFiles("pdf")).toContain("pdf.worker.min.mjs");
  });

  it("words an absent, a damaged and an installing extra differently, in both languages", () => {
    const keys = ["absent", "damaged", "installing"].map(missingExtraKey);
    expect(missingExtraKey(undefined)).toBe(keys[0]);
    for (const bundle of [en, pt]) {
      const texts = keys.map((key) =>
        key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], bundle)
      );
      expect(new Set(texts).size).toBe(3);
      for (const text of texts) expect(text).toContain("{extra}");
    }
  });

  it("accepts messages of the frame only", () => {
    const frame = {} as Window;
    const event = (source: unknown, data: unknown): MessageEvent =>
      new MessageEvent("message", { data, source: source as Window });
    expect(frameMessageOf(event(frame, { type: "dcf-document:ready" }), frame)).toEqual({
      type: "dcf-document:ready",
    });
    expect(frameMessageOf(event({}, { type: "dcf-document:ready" }), frame)).toBeNull();
    expect(frameMessageOf(event(frame, { nope: true }), frame)).toBeNull();
  });

  it("gives the page a policy without network, form, base or navigation", () => {
    expect(documentFrameCsp("n1")).toBe(
      "default-src 'none'; script-src 'nonce-n1' blob:; style-src 'unsafe-inline' blob:; " +
        "img-src data: blob:; font-src data: blob:; media-src data: blob:; worker-src blob:; " +
        "connect-src 'none'; form-action 'none'; base-uri 'none'"
    );
    const page = documentFrameHtml("n1");
    expect(page.indexOf(`content="${documentFrameCsp("n1")}"`)).toBeGreaterThan(0);
    expect(page.indexOf("Content-Security-Policy")).toBeLessThan(page.indexOf("<style>"));
    expect(page).toContain('<script nonce="n1">');
    expect(page).toContain("renderAltChunks: false");
    expect(documentFrameNonce()).not.toBe(documentFrameNonce());
  });
});

/**
 * Listeners the frame scripts added to this document, removed after each test: the script runs against the jsdom
 * document, and with the shared modules of a worker its capture-phase link handler would take the clicks of later specs.
 */
const attached: Array<() => void> = [];

afterEach(() => {
  for (const remove of attached.splice(0)) remove();
});

/** Runs the script of the frame page against this document, with a fake parent. */
function runFrame(globals: Record<string, unknown> = {}) {
  document.body.innerHTML = '<div id="root"></div>';
  const script = /<script nonce="n1">([\s\S]*?)<\/script>/
    .exec(documentFrameHtml("n1"))![1]!
    .replace("await import(moduleUrl)", "await load(moduleUrl)");
  const parent = { postMessage: vi.fn() };
  const listeners: Record<string, (event?: unknown) => void> = {};
  const frame = {
    parent,
    open: null as unknown,
    innerWidth: 320,
    // As in a hidden frame: a browser never calls what is asked of it.
    requestAnimationFrame: vi.fn() as (callback: (time: number) => void) => unknown,
    addEventListener: (type: string, listener: (event?: unknown) => void) => (listeners[type] = listener),
  };
  const observed: Element[] = [];
  let intersect!: (entries: unknown[]) => void;
  class Observer {
    constructor(callback: (entries: unknown[]) => void) {
      intersect = callback;
    }
    observe(element: Element): void {
      observed.push(element);
    }
    disconnect(): void {
      observed.length = 0;
    }
  }
  const load = globals["load"];
  const added: Array<[string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined]> = [];
  const add = document.addEventListener.bind(document);
  const spy = vi.spyOn(document, "addEventListener").mockImplementation(((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ) => {
    added.push([type, listener, options]);
    add(type, listener, options);
  }) as typeof document.addEventListener);
  try {
    new Function("window", "IntersectionObserver", "load", "URL", script)(frame, Observer, load, {
      createObjectURL: () => "blob:x",
    });
  } finally {
    spy.mockRestore();
  }
  attached.push(() => {
    for (const [type, listener, options] of added) document.removeEventListener(type, listener, options);
  });
  return {
    frame,
    resize: (width: number): void => {
      frame.innerWidth = width;
      listeners["resize"]?.();
    },
    sent: () => parent.postMessage.mock.calls.map(([message]) => message as Record<string, unknown>),
    receive: (data: unknown) => listeners["message"]!({ source: parent, data }),
    observed,
    intersect: (entries: unknown[]) => intersect(entries),
  };
}

describe("document frame script", () => {
  it("names its page in every message and never follows a link", () => {
    const run = runFrame();
    expect(run.sent()).toEqual([{ type: "dcf-document:ready", nonce: "n1" }]);
    document.getElementById("root")!.innerHTML =
      '<a href="https://example.org/x"><b>out</b></a><a href="#there">in</a><p id="there"></p>';
    const jump = (document.getElementById("there")!.scrollIntoView = vi.fn());
    const [out, inside] = [...document.querySelectorAll("a")];
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true });
    out!.querySelector("b")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(run.sent().at(-1)).toEqual({ type: "dcf-document:link", href: "https://example.org/x", nonce: "n1" });
    inside!.click();
    expect(jump).toHaveBeenCalled();
    expect(run.sent()).toHaveLength(2);
    expect((run.frame.open as (url: string) => unknown)("https://example.org/y")).toBeNull();
    expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:link", href: "https://example.org/y" });
  });

  it("replaces the content on a second init", async () => {
    const workbook = { SheetNames: ["One"], Sheets: { One: {} } };
    vi.stubGlobal("XLSX", { read: () => workbook });
    const run = runFrame();
    const init = { type: "dcf-document:init", viewer: "sheets", files: [], data: new ArrayBuffer(0), filename: "a.csv" };
    run.receive(init);
    run.receive(init);
    await vi.waitFor(() => expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:done" }));
    expect(document.querySelectorAll("table.sheet")).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("draws PDF pages once, as they come into view, however fast the zoom changes", async () => {
    const rendered: number[] = [];
    const page = (number: number) => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 200 * scale, scale }),
      render: () => {
        rendered.push(number);
        return { promise: Promise.resolve(), cancel: vi.fn() };
      },
      streamTextContent: () => null,
    });
    const run = runFrame({
      load: async () => ({
        GlobalWorkerOptions: {},
        getDocument: () => ({ promise: Promise.resolve({ numPages: 40, getPage: async (n: number) => page(n) }) }),
        TextLayer: class {
          render = async (): Promise<void> => undefined;
        },
      }),
    });
    run.receive({ type: "dcf-document:init", viewer: "pdf", files: [], data: new ArrayBuffer(1), zoom: 100 });
    await vi.waitFor(() => expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:done" }));
    expect(rendered).toEqual([1]);
    run.receive({ type: "dcf-document:zoom", zoom: 125 });
    run.receive({ type: "dcf-document:zoom", zoom: 150 });
    await vi.waitFor(() => expect(run.observed).toHaveLength(40));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelectorAll(".pdf-page")).toHaveLength(40);
    expect(document.querySelectorAll("canvas")).toHaveLength(1);

    run.intersect([{ target: run.observed[5], isIntersecting: true }]);
    await vi.waitFor(() => expect(document.querySelectorAll("canvas")).toHaveLength(2));
    run.intersect([{ target: run.observed[5], isIntersecting: false }]);
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
  });

  it("draws while hidden, and again when the frame gets or changes its size", async () => {
    const read = vi.fn(() => ({ SheetNames: ["One"], Sheets: { One: {} } }));
    vi.stubGlobal("XLSX", { read });
    const run = runFrame();
    const painted = vi.fn();
    run.frame.requestAnimationFrame(painted);
    await vi.waitFor(() => expect(painted).toHaveBeenCalled());

    run.frame.innerWidth = 0;
    run.receive({ type: "dcf-document:init", viewer: "sheets", files: [], data: new ArrayBuffer(1), filename: "a.csv" });
    await vi.waitFor(() => expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:done" }));
    run.resize(320);
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    run.resize(500);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(read).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("fits a PDF again when its width changes", async () => {
    const run = runFrame({ load: async () => pdfLibrary() });
    run.receive({ type: "dcf-document:init", viewer: "pdf", files: [], data: new ArrayBuffer(1), fit: true });
    await vi.waitFor(() => expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:done" }));
    const first = run.observed[0];
    run.resize(160);
    await vi.waitFor(() => expect(run.observed[0]).not.toBe(first));
  });

  it("shows the failure of one bad page in its place and keeps the others", async () => {
    const run = runFrame({ load: async () => pdfLibrary([6]) });
    run.receive({
      type: "dcf-document:init",
      viewer: "pdf",
      files: [],
      data: new ArrayBuffer(1),
      labels: { pageFailed: "Page not shown" },
    });
    await vi.waitFor(() => expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:done" }));
    run.intersect([{ target: run.observed[5], isIntersecting: true }]);
    await vi.waitFor(() => expect(run.observed[5]!.textContent).toBe("Page not shown: bad page"));
    run.intersect([{ target: run.observed[6], isIntersecting: true }]);
    await vi.waitFor(() => expect(run.observed[6]!.querySelector("canvas")).not.toBeNull());
    expect(run.sent().map((message) => message["type"])).not.toContain("dcf-document:error");
  });

  it("says above a Word document that its embedded HTML was left out", async () => {
    let xml = "<w:body><w:altChunk r:id='x'/></w:body>";
    vi.stubGlobal("docx", { renderAsync: async () => undefined });
    vi.stubGlobal("JSZip", { loadAsync: async () => ({ file: () => [{ async: async () => xml }] }) });
    const run = runFrame();
    const init = {
      type: "dcf-document:init",
      viewer: "word",
      files: [],
      data: new ArrayBuffer(1),
      labels: { htmlLeftOut: "HTML left out" },
    };
    run.receive(init);
    await vi.waitFor(() => expect(run.sent().at(-1)).toMatchObject({ type: "dcf-document:done" }));
    expect(document.querySelector('#root [role="note"]')?.textContent).toBe("HTML left out");
    xml = "<w:body><w:p/></w:body>";
    run.receive(init);
    await vi.waitFor(() => expect(document.querySelector('#root [role="note"]')).toBeNull());
    vi.unstubAllGlobals();
  });
});

/** A PDF library of 40 pages; the numbers in `bad` cannot be rendered. */
function pdfLibrary(bad: readonly number[] = []) {
  const page = (number: number) => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 200 * scale, scale }),
    render: () => ({
      promise: bad.includes(number) ? Promise.reject(new Error("bad page")) : Promise.resolve(),
      cancel: vi.fn(),
    }),
    streamTextContent: () => null,
  });
  return {
    GlobalWorkerOptions: {},
    getDocument: () => ({ promise: Promise.resolve({ numPages: 40, getPage: async (n: number) => page(n) }) }),
    TextLayer: class {
      render = async (): Promise<void> => undefined;
    },
  };
}
