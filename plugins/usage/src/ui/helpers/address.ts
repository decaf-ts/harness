/**
 * @module harness-usage/ui/helpers/address
 * @description Reads the parts of the usage page address.
 */

/** Tabs of the usage page. */
export type UsageView = "overview" | "sessions" | "agents" | "budgets" | "statement";

/** Parts of a `/usage` address. */
export interface UsageAddressParts {
  /** View shown; an unknown view is `overview`. */
  readonly view: UsageView;
  /** Project whose limits are shown, or `null` for all projects. */
  readonly project: string | null;
}

const VIEWS: readonly UsageView[] = ["overview", "sessions", "agents", "budgets", "statement"];

/**
 * @description Reads the view and the project from an address
 * @summary An unknown or missing view is `overview`; a missing project is `null`.
 * @param {string} url - the address of the page, with or without origin.
 * @return {UsageAddressParts} the view and the project.
 * @function usageAddress
 */
export function usageAddress(url: string): UsageAddressParts {
  const parsed = new URL(url || "/", "http://harness.local");
  const raw = parsed.searchParams.get("view");
  const view: UsageView = VIEWS.includes(raw as UsageView) ? (raw as UsageView) : "overview";
  const project = parsed.searchParams.get("project");
  return { view, project: project && project.trim() ? project : null };
}
