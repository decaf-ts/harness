import { PHRASES } from "./phrases.js";

const WHISPER_CODES = new Set(
  `af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fr gl
   gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv
   mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl
   sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo zh fo`.split(
    /\s+/
  )
);

const OTHER_CODES = `ab ace ak ast awa az-Arab bal ban bem bho bm brx ckb co cv
 doi dyo dv dz ee eo ff fil fon fy ga gd gom gsw hil hmn ig ilo jv kab kam kg
 ki kok kr ks ku ky lg lu lua luo mai mni mos nd nds new nso ny om or os pcm
 raj rn rw sat sc scn se sg ss st syr ti tn ts ug ve wal wo xh yue za zgh zu
 zh-Hans zh-Hant pt-BR pt-PT sr-Latn pa-Arab nb`.split(/\s+/);

const SUPPORTED = new Set([...WHISPER_CODES, ...OTHER_CODES]);
for (const code of ["tl", "jw", "no"]) SUPPORTED.delete(code);

/**
 * @description Resolves a supported language code.
 * @summary Returns the input when it is in the supported language set, else
 * `auto`.
 * @param {unknown} value - candidate language code.
 * @returns {string} supported language code or `auto`.
 * @function languageCode
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function languageCode(value: unknown): string {
  return typeof value === "string" && SUPPORTED.has(value) ? value : "auto";
}

function phraseId(id: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(PHRASES, id)) return id;
  if (id === "zh-Hans") return "zh";
  if (id === "pt-PT") return "pt";
  return undefined;
}

function shortcutLanguage(id: string): string | undefined {
  return id === "zh-Hant" ? "zh" : phraseId(id);
}

/**
 * @description Strips trailing sentence punctuation across supported scripts.
 * @param {string} text - input text.
 * @returns {string} text without trailing `.`, `!`, `?`, `؟`, `۔`, `।` or `።`.
 * @function withoutTrailingPunctuation
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function withoutTrailingPunctuation(text: string): string {
  return text.replace(/[。.!！?？؟۔।።]+$/u, "");
}

/**
 * @description Removes the spoken OpenSky wake/command prefix.
 * @summary Drops leading `open sky` (with greeting), `can/could you` and
 * `please` phrases.
 * @param {string} input - raw command text.
 * @returns {string} text without a leading command prefix.
 * @function withoutCommandPrefix
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function withoutCommandPrefix(input: string): string {
  return input
    .replace(/^(?:hey,?\s+)?open\s*sky[,.!]?\s+/i, "")
    .replace(/^(?:please,?\s+)?(?:can|could)\s+you\s+/i, "")
    .replace(/^please,?\s+/i, "");
}

/**
 * @description Normalizes spoken input for command matching.
 * @summary Lowercases, strips trailing punctuation and command prefixes,
 * collapses whitespace and removes a trailing `please`.
 * @param {string} input - raw spoken text.
 * @returns {string} normalized phrase.
 * @function spoken
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function spoken(input: string): string {
  const text = withoutTrailingPunctuation(input.trim().toLowerCase())
    .trim()
    .replace(/\s+/g, " ");
  return withoutCommandPrefix(text).replace(/,? please$/, "");
}

/**
 * @description Trims a sentence for display or comparison.
 * @summary Collapses whitespace, trims the end, strips a leading inverted mark
 * and trailing punctuation.
 * @param {string} text - input text.
 * @returns {string} cleaned sentence.
 * @function sentence
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function sentence(text: string): string {
  return withoutTrailingPunctuation(text.replace(/\s+/gu, " ").trimEnd())
    .replace(/^\s*¡/u, "")
    .trim();
}

/**
 * @description Normalizes text for phrasebook lookup.
 * @summary Applies NFC normalization, lowercasing, curly-apostrophe
 * replacement and Arabic diacritic removal, then {@link sentence}.
 * @param {string} text - input text.
 * @returns {string} normalized lookup key.
 * @function normalize
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function normalize(text: string): string {
  return sentence(
    text
      .normalize("NFC")
      .toLowerCase()
      .replaceAll("’", "'")
      .replace(/[\u064B-\u0652\u0640]/gu, "")
  );
}

const stopText = (text: string): string =>
  sentence(text.normalize("NFC").toLowerCase().replaceAll("’", "'"));

const STOPS = new Set(
  Object.values(PHRASES).flatMap((row) =>
    [row.stop]
      .flat()
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => stopText(entry))
  )
);

/**
 * @description Collapses a repeated spoken phrase into a single occurrence.
 * @summary Matches a leading word group repeated to the end of the string and
 * returns the first occurrence.
 * @param {string} text - input text.
 * @returns {string} collapsed text.
 * @function once
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function once(text: string): string {
  return text.replace(/^(\p{L}.*?)(?:[\s\p{P}]*\1)+$/u, "$1");
}

/**
 * @description Checks whether spoken text is a stop phrase in any language.
 * @param {string} text - spoken text.
 * @returns {boolean} `true` when the phrase matches a phrasebook stop entry.
 * @function spokenStop
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function spokenStop(text: string): boolean {
  return STOPS.has(once(stopText(spoken(text))));
}

/**
 * @description Detects a stop phrase spoken while the app is listening.
 * @summary Combines {@link spokenStop} with a listening keyword in English,
 * Korean or Chinese.
 * @param {string} text - spoken text.
 * @returns {boolean} `true` when listening should stop.
 * @function stopsListening
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function stopsListening(text: string): boolean {
  return spokenStop(text) && /listening|듣기|聆[听聽]/iu.test(text);
}

/**
 * @description Detects spoken settings commands across supported languages.
 * @param {string} text - spoken text.
 * @returns {boolean} `true` when the text asks to open or change settings.
 * @function settingsCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function settingsCommand(text: string): boolean {
  return /^(?:hey )?(?:open |show )?open[ -]?s[kp]e?ys? settings?$|^(?:open|show(?: me)?|change) your settings$|^(?:open ?sky|오픈 ?스카이) ?설정(?: ?열어(?: ?줘)?)?$|^(?:打开|打開|開啟)? ?open ?sky ?的? ?(?:设置|設定)$/u.test(
    withoutTrailingPunctuation(
      text.normalize("NFKC").toLowerCase().replace(/[’',]/g, "")
    ).trim()
  );
}

/**
 * @description Checks whether Chinese command phrases apply to a language.
 * @param {string} [language="auto"] - resolved or `auto` language code.
 * @returns {boolean} `true` for `auto`, `zh`, `zh-Hans` and `zh-Hant`.
 * @function chineseCommands
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function chineseCommands(language: string = "auto"): boolean {
  return ["auto", "zh", "zh-Hans", "zh-Hant"].includes(language);
}

const SHORTCUT_MAP = new Map<
  string,
  { command: string; languages: Set<string> }
>();
for (const [code, row] of Object.entries(PHRASES)) {
  for (const command of ["up", "down", "calculator", "browser"] as const) {
    const value = row[command];
    for (const text of [value].flat().filter((entry): entry is string => typeof entry === "string")) {
      const key = normalize(text);
      const prior = SHORTCUT_MAP.get(key);
      if (prior && prior.command !== command) {
        throw new Error("Conflicting shortcut: " + text);
      }
      if (!prior) SHORTCUT_MAP.set(key, { command, languages: new Set() });
      SHORTCUT_MAP.get(key)!.languages.add(shortcutLanguage(code) ?? code);
    }
  }
}

/**
 * @description Local step produced by {@link quickCommand}.
 * @summary Describes the deterministic scroll, open, press, type, label, click,
 * record, copy-region, right-click or double-click action recognized from a
 * phrasebook shortcut.
 * @typedef {object} OpenSkyLocalStep
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyLocalStep =
  | { action: "scroll"; dy: number }
  | { action: "open"; text: string }
  | { action: "press"; text: string }
  | { action: "type"; text: string }
  | { action: "label"; text: string; x: number; y: number }
  | { action: "click" }
  | { action: "record"; seconds: number }
  | { action: "copy_region"; x: number; y: number; w: number; h: number }
  | { action: "right_click" }
  | { action: "double_click" };

/**
 * @description Maps a phrasebook quick command to a local step.
 * @summary Looks up normalized text in the multilingual shortcut map and
 * filters by language when a non-`auto` language is given, falling back to
 * English entries.
 * @param {string} text - spoken command.
 * @param {string} [language="auto"] - language code or `auto`.
 * @returns {OpenSkyLocalStep|undefined} local step, or `undefined` when no
 * phrase matches.
 * @function quickCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function quickCommand(
  text: string,
  language: string = "auto"
): OpenSkyLocalStep | undefined {
  const hit = SHORTCUT_MAP.get(normalize(text));
  if (!hit) return undefined;
  const id = languageCode(language);
  if (
    id !== "auto" &&
    !hit.languages.has(shortcutLanguage(id) ?? id) &&
    !hit.languages.has("en")
  ) {
    return undefined;
  }
  if (hit.command === "up" || hit.command === "down") {
    return { action: "scroll", dy: hit.command === "up" ? -600 : 600 };
  }
  return { action: "open", text: hit.command };
}

/**
 * @description Lists the languages present in the phrasebook.
 * @returns {string[]} unique phrasebook language keys.
 * @function phraseLanguages
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function phraseLanguages(): string[] {
  return [...new Set(Object.keys(PHRASES))];
}

/**
 * @description Resolves the phrasebook row for a language.
 * @summary Falls back from `zh-Hans` to `zh` and `pt-PT` to `pt`.
 * @param {string} language - language code.
 * @returns {unknown} phrasebook row, or `undefined` when unavailable.
 * @function phraseRowFor
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function phraseRowFor(language: string): unknown {
  const id = phraseId(language);
  return id ? PHRASES[id] : undefined;
}
