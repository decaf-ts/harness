/**
 * @module harness-git/ui/helpers/open-in-app
 * @description Optional open-in-app calls of the file menu: discovered applications, launch and icons.
 * @summary The open-in-app plugin is an optional peer: a 404 or a failed read leaves the rows that
 * need it out of the menu.
 */
import type { OpenInApp, OpenInAppKind } from "@decaf-ts/harness-open-in-app/shared";
import { kindFallbackIcon, orderMenuApps } from "@decaf-ts/harness-open-in-app/ui/shell";

function headers(token: string | undefined, json = false): Record<string, string> {
  const result: Record<string, string> = {};
  if (json) result["content-type"] = "application/json";
  if (token) result["authorization"] = `Bearer ${token}`;
  return result;
}

/** Applications discovered on the computer, in menu order, or `undefined` when the plugin does not answer. */
export async function loadOpenInApps(
  baseUrl: string,
  token: string | undefined
): Promise<OpenInApp[] | undefined> {
  const base = baseUrl.replace(/\/+$/, "");
  try {
    const response = await (globalThis.fetch ?? fetch)(`${base}/open-in-app/apps`, {
      headers: headers(token),
    });
    if (!response.ok) return undefined;
    const body = (await response.json()) as { apps?: OpenInApp[] } | null;
    return Array.isArray(body?.apps) ? orderMenuApps(body.apps) : [];
  } catch {
    return undefined;
  }
}

/** Icon name of an application row. */
export function openInAppIcon(app: Pick<OpenInApp, "kind">): string {
  return kindFallbackIcon(app.kind as OpenInAppKind);
}

/** Launches an application on a workspace-relative file or folder; rejects with the reason. */
export async function launchOpenInApp(
  baseUrl: string,
  token: string | undefined,
  workspaceId: string,
  appId: string,
  path?: string
): Promise<void> {
  const base = baseUrl.replace(/\/+$/, "");
  const route = path ? "/open-in-app/launch-path" : "/open-in-app/launch";
  const body = path ? { workspaceId, appId, path } : { workspaceId, appId };
  const response = await (globalThis.fetch ?? fetch)(`${base}${route}`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let reason = `HTTP ${response.status}`;
    try {
      const parsed = (await response.json()) as { error?: string; message?: string } | null;
      reason = parsed?.error ?? parsed?.message ?? reason;
    } catch {
      // Not JSON: the status is the reason.
    }
    throw new Error(reason);
  }
}
