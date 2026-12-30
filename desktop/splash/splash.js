/**
 * Opening window behaviour: drives the card from the shell events and asks the
 * bridge for the window actions.
 *
 * Bridge contract (see `desktop/splash` docs in the report):
 * - `onEvent(callback)` delivers `start`, `step`, `progress`, `log`, `failed`.
 * - `setExpanded(boolean)`, `copy()`, `retry()`, `close()` ask the shell.
 *
 * The bridge is `window.splashBridge` when present (tests), else the Tauri one
 * built from `window.__TAURI__`. The Tauri bridge invokes `splash_ready` once
 * its listener is registered, so the shell can send the state it already
 * recorded. Unknown events are ignored.
 *
 * The card is always dark: the page carries `.dcf-palette-dark` from the first
 * paint, and a `dark` field in `start` is ignored on purpose (the window has
 * one palette, whatever the system theme).
 */
import { texts } from "./texts.js";

const MAX_LINES = 2000;
const STEPS = ["preparing", "node", "packages", "server", "opening"];

const card = document.getElementById("card");
const nameEl = document.querySelector('[data-testid="name"]');
const statusEl = document.querySelector('[data-testid="status"]');
const spinnerEl = document.querySelector('[data-testid="spinner"]');
const progressEl = document.querySelector('[data-testid="progress"]');
const progressFillEl = document.querySelector('[data-testid="progress-fill"]');
const actionsEl = document.querySelector('[data-testid="actions"]');
const retryEl = document.querySelector('[data-testid="retry"]');
const closeWindowEl = document.querySelector('[data-testid="close-window"]');
const closeAppEl = document.querySelector('[data-testid="close-app"]');
const toggleEl = document.querySelector('[data-testid="details-toggle"]');
const detailsEl = document.querySelector('[data-testid="details"]');
const logHeadingEl = document.querySelector('[data-testid="log-heading"]');
const copyEl = document.querySelector('[data-testid="copy"]');
const logLinesEl = document.querySelector('[data-testid="log-lines"]');

const state = {
  locale: "en",
  expanded: false,
  prepares: false,
  failed: false,
  statusKey: "preparing",
  reason: "",
  progress: 0,
  retrying: false,
  following: true,
};

/** @type {HTMLElement[]} */
const lineEls = [];

/**
 * @param {unknown} locale
 * @returns {"en" | "pt"}
 */
function normalizeLocale(locale) {
  return locale === "pt" ? "pt" : "en";
}

/** @returns {{ name: string, steps: Record<string, string>, showDetails: string, hideDetails: string, copy: string, tryAgain: string, close: string, logHeading: string, errorPrefix: string }} */
function t() {
  return texts[state.locale];
}

function updateTexts() {
  const copy = t();
  document.documentElement.lang = state.locale;
  document.title = copy.name;
  nameEl.textContent = copy.name;
  logHeadingEl.textContent = copy.logHeading;
  logLinesEl.setAttribute("aria-label", copy.logHeading);
  copyEl.textContent = copy.copy;
  retryEl.textContent = copy.tryAgain;
  closeAppEl.textContent = copy.close;
  closeWindowEl.setAttribute("aria-label", copy.close);
  closeWindowEl.setAttribute("title", copy.close);
  updateToggle();
  updateStatus();
}

function updateToggle() {
  const copy = t();
  toggleEl.textContent = state.expanded ? copy.hideDetails : copy.showDetails;
  toggleEl.setAttribute("aria-expanded", state.expanded ? "true" : "false");
}

function updateStatus() {
  statusEl.textContent = state.failed ? state.reason : t().steps[state.statusKey];
}

function renderExpanded() {
  detailsEl.hidden = !state.expanded;
  if (state.expanded && state.following) logLinesEl.scrollTop = logLinesEl.scrollHeight;
  updateToggle();
}

function renderProgress() {
  progressFillEl.style.transform = `scaleX(${state.progress})`;
  progressEl.setAttribute("aria-valuenow", String(Math.round(state.progress * 100)));
}

function renderProgressVisibility() {
  progressEl.hidden = !state.prepares || state.failed;
}

function appendLog(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return;
  const fragment = document.createDocumentFragment();
  const errorPrefix = t().errorPrefix;
  for (const line of lines) {
    if (!line || typeof line.text !== "string") continue;
    const level = line.level === "error" ? "error" : "info";
    const el = document.createElement("p");
    el.className = "dcf-splash-log-line log-line";
    el.dataset.level = level;
    el.textContent = (level === "error" ? errorPrefix : "") + line.text;
    fragment.appendChild(el);
    lineEls.push(el);
  }
  logLinesEl.appendChild(fragment);
  while (lineEls.length > MAX_LINES) {
    const oldest = lineEls.shift();
    if (oldest) oldest.remove();
  }
  if (state.following) logLinesEl.scrollTop = logLinesEl.scrollHeight;
}

function atBottom() {
  return logLinesEl.scrollHeight - logLinesEl.scrollTop - logLinesEl.clientHeight <= 2;
}

logLinesEl.addEventListener(
  "scroll",
  () => {
    state.following = atBottom();
  },
  { passive: true }
);

function expandTo(expanded) {
  if (state.expanded === expanded) return;
  state.expanded = expanded;
  renderExpanded();
  request("setExpanded", expanded);
}

function handleStart(event) {
  state.locale = normalizeLocale(event.locale);
  state.prepares = Boolean(event.prepares);
  state.failed = false;
  state.reason = "";
  state.retrying = false;
  state.statusKey = "preparing";
  state.progress = 0;
  retryEl.disabled = false;
  card.classList.remove("dcf-splash-failed");
  actionsEl.hidden = true;
  spinnerEl.hidden = false;
  renderProgress();
  renderProgressVisibility();
  updateTexts();
}

function handleStep(event) {
  if (state.failed) return;
  if (!STEPS.includes(event.step)) return;
  state.statusKey = event.step;
  updateStatus();
}

function handleProgress(event) {
  if (!state.prepares || state.failed) return;
  const value = Number(event.value);
  if (!Number.isFinite(value)) return;
  const clamped = Math.min(1, Math.max(0, value));
  state.progress = Math.max(state.progress, clamped);
  renderProgress();
}

function handleFailed(event) {
  state.failed = true;
  state.reason = typeof event.reason === "string" ? event.reason : "";
  state.retrying = false;
  retryEl.disabled = false;
  card.classList.add("dcf-splash-failed");
  actionsEl.hidden = false;
  spinnerEl.hidden = true;
  renderProgressVisibility();
  updateStatus();
  expandTo(true);
}

function handleEvent(event) {
  if (!event || typeof event !== "object") return;
  switch (event.type) {
    case "start":
      handleStart(event);
      break;
    case "step":
      handleStep(event);
      break;
    case "progress":
      handleProgress(event);
      break;
    case "log":
      appendLog(event.lines);
      break;
    case "failed":
      handleFailed(event);
      break;
    default:
      break;
  }
}

let bridge = null;

function request(method, ...args) {
  if (!bridge || typeof bridge[method] !== "function") return undefined;
  return bridge[method](...args);
}

/**
 * Builds the bridge: `window.splashBridge` when present (tests), else the Tauri
 * bindings; the Tauri listener invokes `splash_ready` once it is registered.
 */
function createBridge() {
  if (window.splashBridge) return window.splashBridge;
  const tauri = window.__TAURI__;
  if (!tauri) return null;
  const core = tauri.core ?? tauri;
  const event = tauri.event ?? tauri;
  if (typeof core.invoke !== "function" || typeof event.listen !== "function") return null;
  return {
    onEvent(callback) {
      return event
        .listen("splash-event", (message) => callback(message && message.payload))
        .then((unlisten) => core.invoke("splash_ready").then(() => unlisten))
        .catch(() => {});
    },
    setExpanded(expanded) {
      return core.invoke("splash_set_expanded", { expanded });
    },
    copy() {
      return core.invoke("splash_copy");
    },
    retry() {
      return core.invoke("splash_retry");
    },
    close() {
      return core.invoke("splash_close");
    },
  };
}

function bindActions() {
  closeWindowEl.addEventListener("click", () => request("close"));
  closeAppEl.addEventListener("click", () => request("close"));
  toggleEl.addEventListener("click", () => expandTo(!state.expanded));
  retryEl.addEventListener("click", () => {
    if (state.retrying) return;
    state.retrying = true;
    retryEl.disabled = true;
    let pending;
    try {
      pending = request("retry");
    } catch {
      state.retrying = false;
      retryEl.disabled = false;
      return;
    }
    if (pending && typeof pending.catch === "function") {
      pending.catch(() => {
        if (!state.failed) return;
        state.retrying = false;
        retryEl.disabled = false;
      });
    }
  });
  copyEl.addEventListener("click", () => {
    const pending = request("copy");
    if (pending && typeof pending.catch === "function") pending.catch(() => {});
  });
}

function init() {
  bindActions();
  updateTexts();
  renderExpanded();
  renderProgress();
  renderProgressVisibility();
  bridge = createBridge();
  if (bridge && typeof bridge.onEvent === "function") bridge.onEvent(handleEvent);
}

init();
