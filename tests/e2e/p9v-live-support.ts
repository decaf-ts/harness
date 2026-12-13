// SAA-3803 P9-V live UI e2e support.
//
// Shared helpers for the real-backend Playwright suite: point the built client
// at the compiled harness API, navigate, capture a distinct screenshot per
// feature-matrix `UI-*` row, and append row evidence to a single manifest that
// the completion report renders as a table. Seeding uses the REAL backend over
// HTTP (`fetch`), never a fixture host.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";

const API_PORT = Number(process.env.HARNESS_P9V_API_PORT ?? 3195);

/** Base URL of the real compiled harness server booted by the config. */
export const API_BASE = `http://127.0.0.1:${API_PORT}`;

/**
 * Loopback-only control surface exposed by `harness-p9v-server.mjs`.
 *
 * It invokes the real `present` tool through the real `ToolRegistry`, so a
 * deliverable is produced by the production path even when the live model does
 * not choose to call `present` in time.
 */
export const CONTROL_BASE = `http://127.0.0.1:${Number(
  process.env.P9V_CONTROL_PORT ?? API_PORT + 1,
)}`;

/** Where per-row screenshots and the manifest are written. */
export const EVIDENCE_DIR = resolve(
  process.cwd(),
  "workdocs/screenshots/saa-3803",
);
const MANIFEST_PATH = resolve(EVIDENCE_DIR, "ui-live-coverage.json");

export interface RowEvidence {
  rowId: string;
  spec: string;
  route: string;
  screenshot: string;
  detail: string;
  status:
    | "driven"
    | "pass"
    | "defect"
    | "missing"
    | "out-of-scope"
    | "residual";
  at: string;
}

interface Manifest {
  generatedAt: string;
  apiBase: string;
  rows: RowEvidence[];
}

function readManifest(): Manifest {
  if (!existsSync(MANIFEST_PATH)) {
    return { generatedAt: new Date().toISOString(), apiBase: API_BASE, rows: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
    if (Array.isArray(parsed.rows)) return parsed;
  } catch {
    // fall through to a fresh manifest
  }
  return { generatedAt: new Date().toISOString(), apiBase: API_BASE, rows: [] };
}

/** Record (or replace) one `UI-*` row's live evidence. */
export function recordRow(evidence: RowEvidence): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const manifest = readManifest();
  const index = manifest.rows.findIndex((row) => row.rowId === evidence.rowId);
  if (index >= 0) manifest.rows[index] = evidence;
  else manifest.rows.push(evidence);
  manifest.generatedAt = new Date().toISOString();
  manifest.apiBase = API_BASE;
  manifest.rows.sort((a, b) => a.rowId.localeCompare(b.rowId));
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

/** Point the built Angular client at the real harness API before bootstrap. */
export async function pointClientAtApi(page: Page): Promise<void> {
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] =
      base;
  }, API_BASE);
}

/** Navigate to an app route and wait for the shell. */
export async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 60_000 });
}

/**
 * Capture a distinct screenshot for one row and record its evidence.
 *
 * @returns the workspace-relative screenshot path.
 */
export async function capture(
  page: Page,
  row: {
    rowId: string;
    spec: string;
    route: string;
    detail: string;
    status?: RowEvidence["status"];
  },
  slug: string,
): Promise<string> {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = resolve(EVIDENCE_DIR, `${row.rowId}-${slug}.png`);
  await page.screenshot({ path: file, animations: "disabled" });
  const relative = `saa-3803/${row.rowId}-${slug}.png`;
  recordRow({
    rowId: row.rowId,
    spec: row.spec,
    route: row.route,
    detail: row.detail,
    status: row.status ?? "driven",
    screenshot: relative,
    at: new Date().toISOString(),
  });
  return relative;
}

/** Minimal typed JSON fetch against the real backend. */
export async function apiJson<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: T }> {
  const init: RequestInit = { method, headers: {} };
  if (body !== undefined) {
    (init.headers as Record<string, string>)["content-type"] =
      "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${API_BASE}${path}`, init);
  const text = await response.text();
  let json: unknown;
  try {
    json = text.length ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: response.status, json: json as T };
}

export interface DeliverableToolResult {
  callId: string;
  name: string;
  content: string;
  isError?: boolean;
  meta?: { deliverable?: Record<string, any> };
}

/**
 * Console messages that are known-benign for the live runner and must not fail
 * a row. The theme service logs the cross-origin plugin stylesheet warning for
 * the static-hosted client; it is pre-existing and does not affect the UI.
 */
const NON_BLOCKING_CONSOLE_FRAGMENTS = [
  'Plugin theme "creator" stylesheet rules are unreadable',
];

/**
 * Filter captured browser console messages down to the blocking ones.
 *
 * @param errors - console `error`/pageerror messages captured from the page.
 * @returns the subset that is not a known-benign signature.
 */
export function blockingConsoleErrors(
  errors: readonly string[],
): string[] {
  return errors.filter(
    (entry) =>
      !NON_BLOCKING_CONSOLE_FRAGMENTS.some((fragment) =>
        entry.includes(fragment),
      ),
  );
}

/**
 * Produce a real deliverable for a session via the real `present` tool.
 *
 * Calls the `harness-p9v-server.mjs` control endpoint, which runs
 * `ToolRegistry.execute(sessionId, [{ name: "present", args }])` on the live
 * compiled backend. That persists the deliverable row and appends the durable
 * `tool/result` event the UI projects into its list — no fixture event.
 *
 * @param sessionId - the session whose log receives the deliverable.
 * @param options - the workspace-relative `path` and optional `title`.
 * @returns the real tool result, including `meta.deliverable`.
 * @throws when the control endpoint rejects the call.
 */
export async function presentDeliverable(
  sessionId: string,
  options: { path: string; title?: string },
): Promise<DeliverableToolResult> {
  const response = await fetch(`${CONTROL_BASE}/present`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, ...options }),
  });
  const text = await response.text();
  const json = text.length
    ? (JSON.parse(text) as DeliverableToolResult)
    : undefined;
  if (!response.ok || !json || json.isError) {
    throw new Error(
      `present control call failed (status=${response.status}): ${text}`,
    );
  }
  return json;
}

/** Seed a chat session and return its id. */
export async function createSession(title: string): Promise<string> {
  const { json } = await apiJson<Record<string, any>>("POST", "/sessions", {
    title,
  });
  const id = json?.sessionId ?? json?.id;
  if (!id) throw new Error(`session create returned no id: ${JSON.stringify(json)}`);
  return String(id);
}

/** Seed a workspace pointing at a real existing directory. */
export async function createWorkspace(
  path: string,
  title: string,
): Promise<string> {
  const { json } = await apiJson<Record<string, any>>("POST", "/workspaces", {
    path,
    title,
  });
  const workspace = json?.workspace ?? json;
  const id = workspace?.workspaceId ?? workspace?.id;
  if (!id) throw new Error(`workspace create returned no id: ${JSON.stringify(json)}`);
  return String(id);
}
