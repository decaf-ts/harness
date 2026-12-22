/**
 * @module harness-browser/backend/browser/browser-observation
 * @description Versioned page observations stored in the tool results.
 */
import { createHash } from "node:crypto";
import type { AccessProblem } from "./browser-access.js";

/** Versioned, replayable browser observations; never infer ownership from page text. */
export interface BrowserObservation {
  version: 1;
  runtimeId: string;
  tabId: string;
  domId: string;
  mode: "full" | "incremental" | "nochange";
  baseDomId?: string;
  output: string;
  /** Complete same-instant observation used when a delta's baseline is no longer visible. */
  fullOutput: string;
  url?: string;
  title?: string;
  capturedAt?: string;
  /** Host-generated main-frame visit; survives scrolling and DOM checkpoints. */
  visitId?: string;
  /** Bounded, untruncated script return captured before the accompanying DOM. */
  extraction?: unknown;
}

/** Stable id of an observation, derived from the browser, tab and snapshot it came from. */
export function browserObservationId(observation: Pick<BrowserObservation, "runtimeId" | "tabId" | "domId">): string {
  return `obs-${createHash("sha256")
    .update(JSON.stringify([observation.runtimeId, observation.tabId, observation.domId]))
    .digest("hex")
    .slice(0, 20)}`;
}

/** `meta.browserContext` of a browser tool result. */
export interface BrowserContextMeta {
  version: 1;
  observation?: BrowserObservation;
  accessFailure?: AccessProblem;
  imageRuntimeId?: string;
  imageDomId?: string;
  imageTabId?: string;
}
