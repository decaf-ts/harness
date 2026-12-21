/**
 * @module harness-ui/open-with/open-with-model
 * @description Pure client model rules of the open-with split button.
 * @summary Resolves the main action target (the discovered default editor, or
 * the discovered file manager when the default editor is unset or no longer
 * discovered), orders the menu rows (file manager, terminals, editors; each
 * sorted by name), maps a kind to its fallback Tabler icon and formats launch
 * failures so they always name the application and reason.
 */
import type {
  OpenWithApp,
  OpenWithKind,
} from "../../../../plugins/open-with/src/shared/contracts";
import { OPEN_WITH_KIND_ORDER } from "../../../../plugins/open-with/src/shared/contracts";

/** Tabler icon name (without the `tabler-` prefix) shown when an app has no icon. */
export const OPEN_WITH_KIND_ICONS: Readonly<Record<OpenWithKind, string>> = {
  "file-manager": "folder-open",
  terminal: "terminal",
  editor: "code",
};

/**
 * @description Fallback Tabler icon name for an application kind
 * @param {OpenWithKind} kind - application kind.
 * @return {string} the icon name accepted by `ngx-decaf-icon`.
 * @function kindFallbackIcon
 */
export function kindFallbackIcon(kind: OpenWithKind): string {
  return OPEN_WITH_KIND_ICONS[kind] ?? "code";
}

/**
 * @description Sort discovered apps into menu order
 * @summary Groups by kind (file manager, terminals, editors) and sorts each
 * kind by display name; an unknown kind goes after editors. Returns a new
 * array, never mutating the input.
 * @param {readonly OpenWithApp[]} apps - discovered applications.
 * @return {OpenWithApp[]} the menu rows.
 * @function orderMenuApps
 */
export function orderMenuApps(
  apps: readonly OpenWithApp[]
): OpenWithApp[] {
  const rank = (kind: OpenWithKind): number => {
    const index = OPEN_WITH_KIND_ORDER.indexOf(kind);
    return index >= 0 ? index : OPEN_WITH_KIND_ORDER.length;
  };
  return [...apps].sort((left, right) => {
    const kindDelta = rank(left.kind) - rank(right.kind);
    if (kindDelta !== 0) return kindDelta;
    const nameDelta = left.name.localeCompare(right.name, "en", {
      sensitivity: "base",
    });
    if (nameDelta !== 0) return nameDelta;
    return left.id.localeCompare(right.id);
  });
}

/**
 * @description Resolve the main action target of the split button
 * @summary The discovered app whose id equals the stored `defaultEditor` when
 * present; otherwise the first discovered file manager. Returns `null` when
 * neither exists (the main button is then disabled).
 * @param {readonly OpenWithApp[]} apps - discovered applications.
 * @param {string | null | undefined} defaultEditor - stored default editor id.
 * @return {OpenWithApp | null} the main target, or `null`.
 * @function resolveMainTarget
 */
export function resolveMainTarget(
  apps: readonly OpenWithApp[],
  defaultEditor: string | null | undefined
): OpenWithApp | null {
  if (defaultEditor) {
    const preferred = apps.find((app) => app.id === defaultEditor);
    if (preferred) return preferred;
  }
  return apps.find((app) => app.kind === "file-manager") ?? null;
}

/**
 * @description Format a launch failure message
 * @summary Keeps the server message when it already names the application;
 * otherwise prefixes `Failed to launch <app>: ` so the alert always carries the
 * application name and the reason.
 * @param {string} appName - display name of the application that failed.
 * @param {string} reason - server or transport failure reason.
 * @return {string} the alert message.
 * @function formatLaunchFailure
 */
export function formatLaunchFailure(
  appName: string,
  reason: string
): string {
  const trimmed = String(reason ?? "").trim();
  if (trimmed.toLowerCase().includes(appName.toLowerCase())) return trimmed;
  return `Failed to launch ${appName}: ${trimmed || "unknown error"}`;
}
