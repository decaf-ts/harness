import {
  normalizeShortcut,
  isValidShortcut,
  type OpenSkyStep,
} from "./actions.js";
import { appName, DESKTOP_FOLDERS, DESKTOP_WINDOWS_APPS, DESKTOP_PROGRAMS } from "./allowlists.js";
import {
  chineseCommands,
  quickCommand,
  spoken,
  withoutCommandPrefix,
} from "./language.js";
import { shortcut } from "./shortcuts.js";

const ARROWS: Record<string, string> = {
  左: "left",
  右: "right",
  上: "up",
  下: "down",
};

/**
 * @description Cleans a raw voice transcript before command matching.
 * @summary Trims input and strips trailing sentence punctuation, preserving
 * text when a `press ... .` shortcut or a `run workflow ... with` phrase would
 * be corrupted by trimming.
 * @param {string} input - raw transcript text.
 * @param {string} [language="auto"] - language code used when detecting
 * shortcuts.
 * @returns {string} cleaned transcript.
 * @function cleanTranscript
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function cleanTranscript(input: string, language = "auto"): string {
  const line = input.trim();
  if (/[+\s]\.$/.test(line)) {
    const step = local(line, language);
    if (step?.action === "press" && typeof step.text === "string" && step.text.endsWith(".")) {
      return line;
    }
  }
  const cleaned = line.replace(/[.!?。]+$/u, "").trimEnd();
  if (
    /\swith$/i.test(cleaned) &&
    /^run\s+workflow\s+/i.test(withoutCommandPrefix(cleaned))
  ) {
    return line;
  }
  return cleaned;
}

/**
 * @description Parses a local spoken command into a desktop step.
 * @summary Recognizes type/label/click/record commands, allowlisted app and
 * folder opens, Chinese open/arrow phrases, media/navigation shortcuts and
 * phrasebook quick commands without invoking a model.
 * @param {string} input - raw command text.
 * @param {string} [language="auto"] - language code or `auto`.
 * @param {string} [platform=process.platform] - platform identifier for
 * platform-specific shortcuts and app allowlists.
 * @returns {OpenSkyStep|undefined} parsed step, or `undefined` when the input
 * is not a local command.
 * @function local
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function local(
  input: string,
  language: string = "auto",
  platform: string = process.platform
): OpenSkyStep | undefined {
  const typed = /^type ([\s\S]+)$/i.exec(input.trimStart());
  if (typed && typed[1].trim()) return { action: "type", text: typed[1] };
  const label = /^label ([\s\S]+)$/i.exec(input.trim());
  if (label) return { action: "label", text: label[1], x: 500, y: 400 };
  if (chineseCommands(language)) {
    if (
      /^(?:打开|打開|开启|開啟) *(?:Google +)?Chrome[。！.!]?$/i.test(input.trim())
    ) {
      return { action: "open", text: "chrome" };
    }
    const arrow = /^按下?向([左右上下])[键鍵][。！.!]?$/.exec(input.trim());
    if (arrow) return { action: "press", text: ARROWS[arrow[1]] };
  }
  const text = spoken(input);
  const open =
    /^open (?:up )?(?:(?:my|the) )?([a-z ]+?)(?: (app|folder))?$/.exec(text);
  if (open) {
    const kind = open[2];
    const name =
      kind === "folder" && open[1] === "download" ? "downloads" : appName(open[1]);
    if (
      (kind !== "app" && (DESKTOP_FOLDERS as readonly string[]).includes(name)) ||
      (kind !== "folder" &&
        (Object.prototype.hasOwnProperty.call(DESKTOP_PROGRAMS, name) ||
          (platform === "win32" &&
            (DESKTOP_WINDOWS_APPS as readonly string[]).includes(name))))
    ) {
      return { action: "open", text: name };
    }
  }
  const step = shortcut(text, platform);
  if (step) return step;
  const key = /^press ([\s\S]+)$/i;
  const spaced = input.trim().replace(/\s+/g, " ");
  for (const candidate of [input.trim(), withoutCommandPrefix(spaced), text]) {
    const chord = key.exec(candidate);
    if (!chord) continue;
    let press = normalizeShortcut(
      chord[1].replace(/([a-z])-(?=[a-z0-9])/gi, "$1 ")
    );
    if (press.includes(" ")) {
      press = press
        .split("+")
        .map((part) => {
          const words = part.split(" ");
          const modifiers: string[] = [];
          while (modifiers.length < 4 && words.length > 1) {
            const modifier = normalizeShortcut(words[0]);
            if (!/^(primary|ctrl|alt|shift|meta)$/.test(modifier)) break;
            modifiers.push(modifier);
            words.shift();
          }
          const name = words
            .join(" ")
            .replace(/^(left|right|up|down) arrow(?: key)?$/, "$1");
          return [...modifiers, normalizeShortcut(name)].join("+");
        })
        .join("+");
    }
    if (isValidShortcut(press)) return { action: "press", text: press };
  }
  if (text === "click") return { action: "click" };
  const record = /^record (\d+)(?: seconds?)?$/.exec(text);
  if (record) return { action: "record", seconds: Number(record[1]) };
  return quickCommand(input, language);
}

/**
 * @description Checks whether a step is a pure navigation action.
 * @summary Scroll, open, and navigation key presses are considered navigation
 * and do not by themselves require a screen review.
 * @param {OpenSkyStep|undefined} step - step to classify.
 * @returns {boolean} `true` when the step is navigation.
 * @function navigation
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function navigation(step: OpenSkyStep | undefined): boolean {
  return (
    step?.action === "scroll" ||
    step?.action === "open" ||
    (step?.action === "press" &&
      /^(?:primary\+[0-9tfl=-]|ctrl\+(?:shift\+)?tab|pageup|pagedown|left|right|up|down)$/.test(
        step.text ?? ""
      ))
  );
}

/**
 * @description Stateful local-command matcher with scroll follow-up.
 * @summary Tracks the most recent completed scroll so a follow-up phrase such
 * as `a little more` repeats the scroll direction for up to 15 seconds.
 * @class LocalCommands
 * @example
 * import { LocalCommands } from "@decaf-ts/harness-opensky";
 *
 * const commands = new LocalCommands();
 * const step = commands.peek("scroll down");
 * if (step) commands.completed(step);
 * @category OpenSky
 */
export class LocalCommands {
  private previous: { at: number; direction: number } | null = null;
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  /**
   * @description Clears the remembered scroll state.
   * @returns {void}
   */
  reset(): void {
    this.previous = null;
  }

  /**
   * @description Matches a command and clears the remembered scroll state.
   * @summary Uses {@link peek} to resolve the step, then resets the follow-up
   * scroll memory.
   * @param {string} input - raw command text.
   * @param {string} [language="auto"] - language code or `auto`.
   * @param {string} [platform=process.platform] - platform identifier.
   * @returns {OpenSkyStep|undefined} matched step, or `undefined`.
   */
  match(
    input: string,
    language: string = "auto",
    platform: string = process.platform
  ): OpenSkyStep | undefined {
    const step = this.peek(input, language, platform);
    this.reset();
    return step;
  }

  /**
   * @description Matches a command without clearing scroll follow-up state.
   * @summary Resolves a recent scroll follow-up phrase or defers to
   * {@link local}.
   * @param {string} input - raw command text.
   * @param {string} [language="auto"] - language code or `auto`.
   * @param {string} [platform=process.platform] - platform identifier.
   * @returns {OpenSkyStep|undefined} matched step, or `undefined`.
   */
  peek(
    input: string,
    language: string = "auto",
    platform: string = process.platform
  ): OpenSkyStep | undefined {
    const { previous } = this;
    if (
      previous &&
      this.now() - previous.at < 15000 &&
      (/^(?:a little more|a bit more|scroll a little more)$/.test(
        spoken(input)
      ) ||
        (chineseCommands(language) &&
          /^(?:再滚动一点|再滾動一點|再捲動一點)[。！？.!?]?$/.test(input.trim())))
    ) {
      return { action: "scroll", dy: previous.direction * 200 };
    }
    if (/^press (?:next|prior)$/.test(spoken(input))) return undefined;
    return local(input, language, platform);
  }

  /**
   * @description Records a completed scroll step for follow-up matching.
   * @param {OpenSkyStep} step - executed step; only scroll steps with a
   * non-zero `dy` update the remembered direction.
   * @returns {void}
   */
  completed(step: OpenSkyStep): void {
    if (step.action === "scroll" && typeof step.dy === "number" && step.dy) {
      this.previous = { at: this.now(), direction: Math.sign(step.dy) };
    }
  }
}
