/**
 * @module harness-browser/backend/browser/browser-access
 * @description Detects access challenges and stops the retries of a blocked origin.
 */

/** Why a site did not serve the page. */
export type AccessProblem = "access_denied" | "captcha" | "network";

/** Deliberately narrow signatures; the word 'captcha' in an ordinary page is not a block. */
export function detectAccessProblem(text: string): AccessProblem | null {
  if (/If you are a reader experiencing an access issue/i.test(text) && /support@people\.inc/i.test(text))
    return "access_denied";
  if (/make sure you(?:'|’)?re not a robot/i.test(text) && /(?:characters you see|captcha)/i.test(text))
    return "captcha";
  if (/Our systems have detected unusual traffic from your computer network/i.test(text)) return "captcha";
  if (/You don't have permission to access/i.test(text) && /(?:Access Denied|Reference #)/i.test(text))
    return "access_denied";
  return null;
}

/** Origins that refused access during one agent turn. */
export class BrowserAccessGuard {
  private readonly failures = new Map<string, { count: number; reason: AccessProblem }>();
  private origin(url?: string): string | undefined {
    try {
      const parsed = new URL(url!);
      return ["http:", "https:"].includes(parsed.protocol) ? parsed.origin : undefined;
    } catch {
      return undefined;
    }
  }
  check(url?: string): void {
    const origin = this.origin(url);
    const failure = origin ? this.failures.get(origin) : undefined;
    if (failure && (failure.reason !== "network" || failure.count >= 2))
      throw new Error(
        `BROWSER_ACCESS_BLOCKED: ${failure.reason} at ${origin}. Stop retrying this origin in this turn. Use an authorized alternative source or report the access limitation; do not bypass access controls.`
      );
  }
  failed(url: string | undefined, reason: AccessProblem): void {
    const origin = this.origin(url);
    if (origin) this.failures.set(origin, { reason, count: (this.failures.get(origin)?.count ?? 0) + 1 });
  }
  succeeded(url?: string): void {
    const origin = this.origin(url);
    if (origin) this.failures.delete(origin);
  }
}
