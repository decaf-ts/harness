import { cleanName } from "./controls.js";
import { local } from "./commands.js";
import { spoken, withoutCommandPrefix } from "./language.js";

/**
 * @description Parsed browser command produced by {@link browserCommand}.
 * @summary Discriminated union over URL open, close, invalid, click and
 * type/select actions, with `undefined` meaning the input is not a browser
 * command.
 * @typedef {object} OpenSkyBrowserCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyBrowserCommand =
  | { action: "open"; url: string }
  | { action: "close" }
  | { action: "invalid" }
  | {
      action: "click";
      name: string;
      scope?: string;
    }
  | {
      action: "type" | "select";
      name: string;
      text: string;
      scope?: string;
    }
  | undefined;

/**
 * @description Validates and normalizes an HTTPS browser URL.
 * @summary Rejects non-strings, values over 4096 characters, whitespace or
 * control characters, embedded credentials and any scheme other than HTTPS.
 * Ported from OpenSky's browser URL policy.
 * @param {unknown} raw - candidate URL.
 * @returns {string|null} normalized `href`, or `null` when rejected.
 * @function browserURL
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function browserURL(raw: unknown): string | null {
  if (
    typeof raw !== "string" ||
    raw.length > 4096 ||
    /[\s\\\p{Cc}\p{Cf}]/u.test(raw) ||
    !/^https:\/\/[^/?#]+/i.test(raw) ||
    /^https:\/\/[^/?#]*@/i.test(raw)
  ) {
    return null;
  }
  try {
    const url = new URL(raw);
    if (
      url.protocol === "https:" &&
      url.hostname &&
      !url.username &&
      !url.password
    ) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * @description Checks whether a URL matches an expected origin.
 * @param {unknown} raw - candidate URL.
 * @param {string} origin - expected origin such as `https://example.com`.
 * @returns {boolean} `true` when the URL is valid and has the same origin.
 * @function sameOrigin
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function sameOrigin(raw: unknown, origin: string): boolean {
  const url = browserURL(raw);
  return Boolean(url) && new URL(url as string).origin === origin;
}

/**
 * @description Parses a spoken or typed browser command.
 * @summary Recognizes `open browser <url>`, `close browser`, scoped
 * `browser in <scope>> ...` commands, and click/type/select targets. Returns
 * `undefined` when the input is not a browser command, and `{ action: "invalid" }`
 * for malformed browser commands.
 * @param {string} input - raw command text.
 * @returns {OpenSkyBrowserCommand} parsed command, `undefined` when not
 * browser-related.
 * @function browserCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function browserCommand(input: string): OpenSkyBrowserCommand {
  const raw = withoutCommandPrefix(input.trimStart());
  const value = raw.trimEnd();
  if (!/^(?:(?:open|close)\s+)?browser\b/i.test(value)) return undefined;
  if (value.length <= 100) {
    const step = local(value);
    if (step?.action === "open" && step.text === "browser") return undefined;
    if (spoken(value) === "close browser") return { action: "close" };
  }
  const invalid = { action: "invalid" } as const;
  const open = /^open\s+browser\s+(.+)$/iu.exec(value);
  if (open) {
    const polite = /^(\S+?),?\s+please[.!]?$/i.exec(open[1]);
    const url = browserURL(polite?.[1] ?? open[1]);
    return url ? { action: "open", url } : invalid;
  }
  const scoped = /^browser\s+in\s+([^>]+)>\s*(.+)$/isu.exec(raw);
  const scope = scoped ? cleanName(scoped[1]) : undefined;
  if (scoped && !scope) return invalid;
  const command = scoped ? scoped[2] : raw.replace(/^browser\s+/i, "");
  const click = /^click\s+(.+)$/iu.exec(command.trimEnd());
  if (click) {
    const name = cleanName(click[1]);
    return name
      ? { action: "click", name, ...(scope ? { scope } : {}) }
      : invalid;
  }
  const field = /^(type|select)\s+([^=]+)=(?: )?([\s\S]+)$/iu.exec(command);
  if (field) {
    const name = cleanName(field[2]);
    const action = field[1].toLowerCase() as "type" | "select";
    const text = action === "select" ? cleanName(field[3]) : field[3];
    if (name && text.trim() && text.length <= 5000 && !/[\0\r]/.test(text)) {
      return { action, name, text, ...(scope ? { scope } : {}) };
    }
  }
  return invalid;
}

/**
 * @description User-facing browser result messages keyed by outcome code.
 * @summary Covers missing, ambiguous, changed, unconfirmed, refused, load and
 * cancelled browser outcomes.
 * @constant
 * @type {Readonly<Record<string, string>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_BROWSER_MESSAGES: Readonly<Record<string, string>> = {
  missing:
    "Open a site first. Type “open browser” followed by its https:// address.",
  ambiguous: "Keep one matching control in view and check its name.",
  changed: "The page changed. Check the control and try again.",
  unconfirmed:
    "Opensky couldn’t confirm the change. Check the page before continuing.",
  refused: "Check the browser command. Use one site and one visible control.",
  load: "Couldn’t open this page. Check the site’s final https:// address.",
  cancelled: "Cancelled",
};

/**
 * @description Resolves the message for a browser outcome code.
 * @param {string} code - outcome code.
 * @returns {string} matching message, or the `refused` message when unknown.
 * @function browserMessage
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function browserMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(OPEN_SKY_BROWSER_MESSAGES, code)
    ? OPEN_SKY_BROWSER_MESSAGES[code]
    : OPEN_SKY_BROWSER_MESSAGES.refused;
}
