/**
 * @module harness-files/ui/helpers/document-frame
 * @description Document viewers in a sandboxed frame and their message protocol.
 * @summary Word, PowerPoint, spreadsheets and the rich PDF viewer run in a frame
 * with `sandbox="allow-scripts"` alone: the page hands the frame its code and
 * the document bytes by message once the frame says it is ready, and accepts
 * messages of that frame only. Each frame page carries a value of its own that
 * every one of its messages repeats, and a content policy without any network,
 * form, base or link navigation. Without the extra of a file the view names the
 * extra and links to the settings. Pure: no Angular type.
 */
import { FILES_EXTRAS } from "../../shared/extras";
import type { FilesExtraId } from "../../shared/extras";

/** The only permission token a document frame carries. */
export const DOCUMENT_FRAME_SANDBOX = "allow-scripts";

/** Longest wait for a document to render before the view reports failure. */
export const DOCUMENT_FRAME_TIMEOUT_MS = 30000;

/** Most cells a spreadsheet view draws; the rest is named in a line. */
export const SHEETS_MAX_CELLS = 250000;

/** Document viewer kinds of the frame. */
export type DocumentViewer = "word" | "powerpoint" | "sheets" | "pdf";

/** One viewer: its extra, extensions and the extra files it needs. */
export interface DocumentViewerSpec {
  readonly viewer: DocumentViewer;
  readonly extra: FilesExtraId;
  readonly extensions: readonly string[];
}

/** The four viewers and the files they claim. */
export const DOCUMENT_VIEWERS: readonly DocumentViewerSpec[] = [
  { viewer: "word", extra: "word", extensions: ["docx"] },
  { viewer: "powerpoint", extra: "powerpoint", extensions: ["pptx"] },
  {
    viewer: "sheets",
    extra: "sheets",
    extensions: ["xlsx", "xls", "ods", "csv", "tsv"],
  },
  { viewer: "pdf", extra: "pdf", extensions: ["pdf"] },
];

/** One code file handed to the frame. */
export interface DocumentCodeFile {
  readonly name: string;
  readonly source: string;
}

/** Message the page sends to start rendering. */
export interface DocumentInitMessage {
  readonly type: "dcf-document:init";
  readonly viewer: DocumentViewer;
  readonly files: readonly DocumentCodeFile[];
  readonly data: ArrayBuffer;
  readonly filename: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly zoom: number;
  readonly fit: boolean;
}

/** Message the page sends to change the PDF zoom or fit. */
export interface DocumentZoomMessage {
  readonly type: "dcf-document:zoom" | "dcf-document:fit";
  readonly zoom?: number;
}

/** Viewer of a file path, or `null` when no document viewer claims it. */
export function documentViewerForPath(path: string): DocumentViewerSpec | null {
  const name = path.split(/[\\/]/).pop() ?? "";
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot > 0 ? lower.slice(dot + 1) : "";
  return DOCUMENT_VIEWERS.find((spec) => spec.extensions.includes(ext)) ?? null;
}

/**
 * @description Text of the notice for a document whose extra cannot be used
 * @param {string | undefined} state - state of the extra, as the server lists it.
 * @returns {string} translation key taking `extra`: absent, damaged or installing.
 */
export function missingExtraKey(state: string | undefined): string {
  if (state === "damaged") return "harness.workspaces.files.editor.extraDamaged";
  if (state === "installing") return "harness.workspaces.files.editor.extraInstalling";
  return "harness.workspaces.files.editor.needsExtra";
}

/** Flat file names the extra keeps, as the frame receives them. */
export function documentExtraFiles(extra: FilesExtraId): string[] {
  const entry = FILES_EXTRAS.find((candidate) => candidate.id === extra);
  return entry
    ? entry.packages.flatMap((archive) => archive.files.map((file) => file.name))
    : [];
}

/** Messages of the frame the page accepts. */
export interface FrameMessage {
  readonly type: string;
  readonly message?: string;
  /** Value of the frame page the message comes from. */
  readonly nonce?: string;
  /** Address of the link the user activated in the document. */
  readonly href?: string;
}

/** A new unguessable value for one frame page. */
export function documentFrameNonce(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

/**
 * @description Content policy of a frame page
 * @summary No network at all. Only what the viewers need: the page's own script
 * and blob modules, inline and blob styles, data and blob images, fonts and
 * media, and a blob worker.
 * @param {string} nonce - value of the frame page, which its inline scripts carry.
 * @returns {string} the policy.
 */
export function documentFrameCsp(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' blob:`,
    "style-src 'unsafe-inline' blob:",
    "img-src data: blob:",
    "font-src data: blob:",
    "media-src data: blob:",
    "worker-src blob:",
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}

/**
 * @description Tell whether a message event belongs to the page's frame
 * @param {MessageEvent} event - window message event.
 * @param {Window | null | undefined} frame - `contentWindow` of the frame.
 * @returns {FrameMessage | null} the message when it came from that frame.
 */
export function frameMessageOf(
  event: MessageEvent,
  frame: Window | null | undefined
): FrameMessage | null {
  if (!frame || event.source !== frame) return null;
  const data = event.data as { type?: unknown } | null;
  if (!data || typeof data !== "object" || typeof data.type !== "string") return null;
  return data as FrameMessage;
}

/**
 * @description HTML page of one frame
 * @summary Holds no document data, only the script of the protocol and its policy.
 * The script sends `ready` once, draws one document per `init` (a later one
 * replaces the content) and never follows a link: an address goes to the parent.
 * It draws also while the frame is hidden, draws again when a frame born without
 * a size gets one and when the width a PDF or a slide was fitted to changes,
 * names embedded HTML of a Word document that is left out, and shows the failure
 * of a later PDF page in the place of that page.
 * @param {string} nonce - value only this page knows, repeated in its messages.
 * @returns {string} the `srcdoc` of the frame.
 */
export function documentFrameHtml(nonce: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${documentFrameCsp(nonce)}">
<meta http-equiv="x-dns-prefetch-control" content="off">
<style>
  html, body { margin: 0; padding: 0; background: Canvas; color: CanvasText; font: 13px/1.5 system-ui, sans-serif; }
  #root { min-height: 100vh; box-sizing: border-box; }
  #sheets { display: flex; flex-direction: column; gap: 8px; padding: 8px; }
  #sheet-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
  #sheet-tabs button { font: inherit; padding: 2px 8px; cursor: pointer; }
  #sheet-tabs button[aria-pressed="true"] { font-weight: 600; }
  table.sheet { border-collapse: collapse; font-size: 12px; }
  table.sheet td, table.sheet th { border: 1px solid GrayText; padding: 2px 6px; white-space: pre-wrap; }
  .pdf-pages { display: flex; flex-direction: column; align-items: safe center; gap: 8px; padding: 8px; }
  .pdf-page { position: relative; background: Canvas; }
  .note { margin: 0; padding: 8px; }
  .textLayer { position: absolute; text-align: initial; inset: 0; overflow: clip; opacity: 1; line-height: 1; letter-spacing: normal; word-spacing: normal; transform-origin: 0 0; --min-font-size: 1; --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size)); --min-font-size-inv: calc(1 / var(--min-font-size)); }
  .textLayer :is(span, br) { color: transparent; position: absolute; white-space: pre; cursor: text; transform-origin: 0% 0%; user-select: text; }
  .textLayer > :not(.markedContent) { z-index: 1; --font-height: 0; font-size: calc(var(--text-scale-factor) * var(--font-height)); --scale-x: 1; --rotate: 0deg; transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv)); }
  .textLayer .markedContent { display: contents; }
</style>
</head>
<body><div id="root"></div>
<script nonce="${nonce}">
(function () {
  "use strict";
  var NONCE = ${JSON.stringify(nonce)};
  var root = document.getElementById("root");
  var state = { zoom: 100, fit: false, rerender: null, run: 0, message: null, width: 0, timer: 0 };
  // A hidden frame gets no animation frames, and a PDF page would never finish.
  window.requestAnimationFrame = function (callback) {
    return setTimeout(function () { callback(performance.now()); }, 16);
  };
  window.cancelAnimationFrame = function (id) { clearTimeout(id); };
  function note(text) {
    var line = document.createElement("p");
    line.className = "note";
    line.setAttribute("role", "note");
    line.textContent = text;
    return line;
  }
  function send(message) { message.nonce = NONCE; window.parent.postMessage(message, "*"); }
  function report(error) { send({ type: "dcf-document:error", message: (error && error.message) || String(error) }); }
  function follow(href) { if (href) send({ type: "dcf-document:link", href: String(href) }); }
  window.open = function (url) { follow(url); return null; };
  function onClick(event) {
    var path = event.composedPath();
    for (var i = 0; i < path.length; i += 1) {
      var element = path[i];
      if (!element.localName || !/^(a|area)$/i.test(element.localName)) continue;
      event.preventDefault();
      var href = element.getAttribute("href") || element.getAttributeNS("http://www.w3.org/1999/xlink", "href") || "";
      if (href.charAt(0) !== "#") { follow(href); return; }
      var name = href.slice(1);
      var target = document.getElementById(name) || document.getElementsByName(name)[0];
      if (target) target.scrollIntoView();
      return;
    }
  }
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
  function blobUrl(source, type) {
    return URL.createObjectURL(new Blob([source], { type: type || "text/javascript" }));
  }
  function byName(files) {
    var map = {};
    for (var i = 0; i < files.length; i += 1) map[files[i].name] = files[i].source;
    return map;
  }
  function classic(source) {
    return new Promise(function (resolve, reject) {
      try {
        var script = document.createElement("script");
        script.nonce = NONCE;
        script.textContent = source;
        script.onerror = function () { reject(new Error("A script file failed")); };
        document.head.appendChild(script);
        resolve();
      } catch (error) { reject(error); }
    });
  }
  async function renderWord(msg, files, stage) {
    await classic(files["jszip.min.js"]);
    await classic(files["docx-preview.min.js"]);
    var style = document.createElement("div");
    style.id = "docx-style";
    var body = document.createElement("div");
    stage.appendChild(style);
    stage.appendChild(body);
    await globalThis.docx.renderAsync(new Uint8Array(msg.data), body, style, { useBase64URL: true, renderAltChunks: false });
    var zip = await globalThis.JSZip.loadAsync(new Uint8Array(msg.data));
    var parts = zip.file(/^word\\/[^/]+\\.xml$/);
    for (var i = 0; i < parts.length; i += 1) {
      if (!/<([\\w-]+:)?altChunk[\\s/>]/.test(await parts[i].async("string"))) continue;
      stage.insertBefore(note((msg.labels && msg.labels.htmlLeftOut) || ""), stage.firstChild);
      break;
    }
  }
  async function renderPowerpoint(msg, files, stage) {
    var url = blobUrl(files["pptx-renderer.browser.es.js"]);
    var mod = await import(url);
    var container = document.createElement("div");
    stage.appendChild(container);
    await mod.PptxViewer.open(msg.data, container, { zipLimits: mod.RECOMMENDED_ZIP_LIMITS });
  }
  async function renderSheets(msg, files, stage) {
    await classic(files["xlsx.full.min.js"]);
    var name = (msg.filename || "").toLowerCase();
    var workbook = /\\.(csv|tsv)$/.test(name)
      ? globalThis.XLSX.read(new TextDecoder().decode(new Uint8Array(msg.data)), { type: "string" })
      : globalThis.XLSX.read(new Uint8Array(msg.data), { type: "array" });
    var wrap = document.createElement("div");
    wrap.id = "sheets";
    var tabs = document.createElement("div");
    tabs.id = "sheet-tabs";
    var tableHost = document.createElement("div");
    wrap.appendChild(tabs);
    wrap.appendChild(tableHost);
    stage.appendChild(wrap);
    function draw(index) {
      tabs.innerHTML = "";
      tableHost.innerHTML = "";
      for (var t = 0; t < workbook.SheetNames.length; t += 1) {
        (function (sheetIndex) {
          var button = document.createElement("button");
          button.type = "button";
          button.textContent = workbook.SheetNames[sheetIndex];
          button.setAttribute("aria-pressed", sheetIndex === index ? "true" : "false");
          button.addEventListener("click", function () { draw(sheetIndex); });
          tabs.appendChild(button);
        })(t);
      }
      var sheet = workbook.Sheets[workbook.SheetNames[index]];
      var table = document.createElement("table");
      table.className = "sheet";
      var count = 0;
      var truncated = false;
      if (sheet && sheet["!ref"]) {
        var range = globalThis.XLSX.utils.decode_range(sheet["!ref"]);
        for (var r = range.s.r; r <= range.e.r && !truncated; r += 1) {
          var row = document.createElement("tr");
          var filled = false;
          for (var c = range.s.c; c <= range.e.c; c += 1) {
            if (count >= ${SHEETS_MAX_CELLS}) { truncated = true; break; }
            var address = globalThis.XLSX.utils.encode_cell({ r: r, c: c });
            var cell = sheet[address];
            var td = document.createElement("td");
            if (cell) {
              filled = true;
              td.textContent = cell.w !== undefined ? String(cell.w) : cell.v !== undefined ? String(cell.v) : "";
            }
            row.appendChild(td);
            count += 1;
          }
          if (filled) table.appendChild(row);
        }
      }
      tableHost.appendChild(table);
      if (truncated) {
        var note = document.createElement("p");
        note.textContent = (msg.labels && msg.labels.cellsTruncated) || "";
        tableHost.appendChild(note);
      }
    }
    draw(0);
  }
  async function renderPdf(msg, files, stage, live) {
    var moduleUrl = blobUrl(files["pdf.min.mjs"]);
    var workerUrl = blobUrl(files["pdf.worker.min.mjs"]);
    var pdfjs = await import(moduleUrl);
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    var doc = await pdfjs.getDocument({ data: new Uint8Array(msg.data) }).promise;
    if (!live()) return;
    var pages = document.createElement("div");
    pages.className = "pdf-pages";
    stage.appendChild(pages);
    var generation = 0;
    var observer = null;
    var boxes = [];
    function viewportOf(page) {
      var base = page.getViewport({ scale: 1 });
      var scale = state.fit
        ? Math.max(0.25, Math.min(4, (pages.clientWidth - 16) / base.width))
        : state.zoom / 100;
      return page.getViewport({ scale: scale });
    }
    function size(element, viewport) {
      element.style.width = Math.floor(viewport.width) + "px";
      element.style.height = Math.floor(viewport.height) + "px";
    }
    function release(box) {
      if (!box.dcfDrawn) return;
      box.dcfDrawn = false;
      box.dcfTurn += 1;
      if (box.dcfTask) box.dcfTask.cancel();
      var canvas = box.querySelector("canvas");
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      box.replaceChildren();
    }
    async function draw(box) {
      if (box.dcfDrawn) return;
      box.dcfDrawn = true;
      var turn = (box.dcfTurn += 1);
      var mine = generation;
      function stale() { return mine !== generation || box.dcfTurn !== turn || !live(); }
      try {
        var page = await doc.getPage(box.dcfNumber);
        if (stale()) return;
        var viewport = viewportOf(page);
        size(box, viewport);
        var canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        size(canvas, viewport);
        var text = document.createElement("div");
        text.className = "textLayer";
        text.style.setProperty("--total-scale-factor", String(viewport.scale));
        box.dcfTask = page.render({ canvas: canvas, viewport: viewport });
        await box.dcfTask.promise;
        if (stale()) return;
        var layer = new pdfjs.TextLayer({
          textContentSource: page.streamTextContent(),
          container: text,
          viewport: viewport
        });
        await layer.render();
        if (stale()) return;
        box.replaceChildren(canvas, text);
      } catch (error) {
        if (!stale()) throw error;
      }
    }
    async function rerender() {
      var mine = (generation += 1);
      state.width = window.innerWidth;
      if (observer) observer.disconnect();
      boxes.forEach(release);
      pages.replaceChildren();
      var first = await doc.getPage(1);
      if (mine !== generation || !live()) return;
      var estimate = viewportOf(first);
      boxes = [];
      for (var number = 1; number <= doc.numPages; number += 1) {
        var box = document.createElement("div");
        box.className = "pdf-page";
        box.dcfNumber = number;
        box.dcfTurn = 0;
        size(box, estimate);
        boxes.push(box);
        pages.appendChild(box);
      }
      await draw(boxes[0]);
      if (mine !== generation || !live()) return;
      // An explicit root: with the implicit one a cross-origin frame ignores the margin.
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var box = entry.target;
          if (entry.isIntersecting) draw(box).catch(function (error) {
            var label = (msg.labels && msg.labels.pageFailed) || "";
            box.replaceChildren(note(label + ": " + ((error && error.message) || String(error))));
          });
          else release(box);
        });
      }, { root: document, rootMargin: "1000px 0px" });
      boxes.forEach(function (box) { observer.observe(box); });
    }
    state.rerender = rerender;
    state.dispose = function () { generation += 1; if (observer) observer.disconnect(); };
    await rerender();
  }
  async function render(msg, stage, live) {
    var files = byName(msg.files || []);
    if (msg.viewer === "word") await renderWord(msg, files, stage);
    else if (msg.viewer === "powerpoint") await renderPowerpoint(msg, files, stage);
    else if (msg.viewer === "sheets") await renderSheets(msg, files, stage);
    else if (msg.viewer === "pdf") await renderPdf(msg, files, stage, live);
    else throw new Error("Unknown document viewer");
  }
  async function init(msg) {
    var run = (state.run += 1);
    function live() { return run === state.run; }
    if (state.dispose) state.dispose();
    state.dispose = null;
    state.rerender = null;
    state.message = msg;
    state.width = window.innerWidth;
    state.zoom = msg.zoom || 100;
    state.fit = !!msg.fit;
    var stage = document.createElement("div");
    root.replaceChildren(stage);
    try {
      // A copy: a viewer may hand the bytes to its worker, and they are drawn again on a new size.
      await render(Object.assign({}, msg, { data: msg.data.slice(0) }), stage, live);
      if (live()) send({ type: "dcf-document:done" });
    } catch (error) {
      if (live()) report(error);
    }
  }
  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    var msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "dcf-document:init") {
      init(msg);
      return;
    }
    if (msg.type === "dcf-document:zoom") {
      state.zoom = msg.zoom;
      state.fit = false;
    } else if (msg.type === "dcf-document:fit") {
      state.fit = true;
    } else {
      return;
    }
    if (state.rerender) state.rerender().catch(report);
  });
  function resized() {
    var width = window.innerWidth;
    if (!state.message || !width || width === state.width) return;
    if (state.message.viewer === "pdf") {
      if (state.fit && state.rerender) state.rerender().catch(report);
      else state.width = width;
    } else if (!state.width || state.message.viewer === "powerpoint") {
      init(state.message);
    }
  }
  window.addEventListener("resize", function () {
    clearTimeout(state.timer);
    state.timer = setTimeout(resized, 150);
  });
  send({ type: "dcf-document:ready" });
})();
</script>
</body>
</html>`;
}
