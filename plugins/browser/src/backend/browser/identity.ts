/**
 * @module harness-browser/backend/browser/identity
 * @description What a headless browser tells pages about itself.
 * @summary Only the "HeadlessChrome" token and the default language give a headless browser away:
 * its brands and versions are already the headed ones. The driver applies the identity to every
 * page before its first request, popups and frames included.
 */
import type { IPresentedIdentity } from "./driver.js";

/** Language used when the host has none. */
export const DEFAULT_LANGUAGE = "en-US";

/** The headed user agent: only the `HeadlessChrome/` token becomes `Chrome/`. */
export function headedUserAgent(userAgent: string): string {
  return userAgent.replace("HeadlessChrome/", "Chrome/");
}

/** `pt_BR.UTF-8` -> `pt-BR`; no locale, C/POSIX or an invalid tag -> `en-US`. */
export function hostLocale(env: Record<string, string | undefined> = process.env): string {
  const raw = [env["LC_ALL"], env["LC_MESSAGES"], env["LANG"]].find((value) => value !== undefined && value !== "");
  const tag = raw?.split(".")[0]?.split("@")[0]?.replace(/_/g, "-") ?? "";
  if (tag === "" || /^(c|posix)$/i.test(tag)) return DEFAULT_LANGUAGE;
  try {
    // The browser refuses to open a page with a language tag it cannot parse.
    return Intl.getCanonicalLocales(tag)[0] ?? DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/** Identity for every page of a headless browser whose own user agent is `reported`. */
export function headedIdentity(reported: string, locale: string = hostLocale()): IPresentedIdentity {
  return { userAgent: headedUserAgent(reported), locale };
}
