import type { OpenSkyStep } from "./actions.js";

const KEYS: Readonly<Record<string, string>> = {
  "new tab": "primary+t",
  "open a new tab": "primary+t",
  "open new tab": "primary+t",
  "next tab": "ctrl+tab",
  "previous tab": "ctrl+shift+tab",
  "last tab": "primary+9",
  "reopen closed tab": "primary+shift+t",
  "reopen the last tab": "primary+shift+t",
  "address bar": "primary+l",
  "select the address bar": "primary+l",
  "focus the address bar": "primary+l",
  "find on page": "primary+f",
  "find on this page": "primary+f",
  "zoom in": "primary+=",
  "zoom out": "primary+-",
  "reset zoom": "primary+0",
  "actual size": "primary+0",
  "page down": "pagedown",
  "page up": "pageup",
  "select all": "primary+a",
  "copy selection": "primary+c",
  "copy the selection": "primary+c",
  "copy selected text": "primary+c",
  "bold the selection": "primary+b",
  "bold selected text": "primary+b",
  "italicize the selection": "primary+i",
  "italicize selected text": "primary+i",
  "underline the selection": "primary+u",
  "underline selected text": "primary+u",
};

const NAVIGATION: Readonly<Record<string, [string, string]>> = {
  "go back": ["primary+[", "alt+left"],
  "go forward": ["primary+]", "alt+right"],
  "switch apps": ["primary+tab", "alt+tab"],
  "scroll to the top": ["primary+up", "ctrl+home"],
  "scroll to the bottom": ["primary+down", "ctrl+end"],
  "start of line": ["primary+left", "home"],
  "end of line": ["primary+right", "end"],
  "select to the start of the line": ["primary+shift+left", "shift+home"],
  "select to the end of the line": ["primary+shift+right", "shift+end"],
  "select previous word": ["alt+shift+left", "ctrl+shift+left"],
  "select next word": ["alt+shift+right", "ctrl+shift+right"],
};

function press(text: string): OpenSkyStep {
  return { action: "press", text };
}

/**
 * @description Maps a spoken shortcut phrase to a desktop step.
 * @summary Recognizes fixed key phrases, platform-specific navigation chords,
 * tab switches, arrow-key presses, scroll amounts, right/double click and
 * screenshot commands.
 * @param {string} text - normalized spoken phrase.
 * @param {string} [platform=process.platform] - platform identifier selecting
 * macOS or non-macOS navigation chords.
 * @returns {OpenSkyStep|undefined} matching step, or `undefined` when the
 * phrase is not a recognized shortcut.
 * @function shortcut
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function shortcut(
  text: string,
  platform: string = process.platform
): OpenSkyStep | undefined {
  if (Object.prototype.hasOwnProperty.call(NAVIGATION, text)) {
    return press(NAVIGATION[text][platform === "darwin" ? 0 : 1]);
  }
  if (Object.prototype.hasOwnProperty.call(KEYS, text)) return press(KEYS[text]);
  const relative =
    /^(?:go|switch) to (?:the )?((?:next|previous|last) tab)$/.exec(text);
  if (relative && Object.prototype.hasOwnProperty.call(KEYS, relative[1])) {
    return press(KEYS[relative[1]]);
  }
  const tab = /^(?:go to |switch to )?tab ([1-9])$/.exec(text);
  if (tab) return press(`primary+${tab[1]}`);
  const arrow = /^press (?:the )?(left|right|up|down) arrow(?: key)?$/.exec(text);
  if (arrow) return press(arrow[1]);
  const scroll =
    /^scroll (up|down)(?: (a (?:little(?: bit)?|bit)(?: more)?|more|again|\d+))?$/.exec(
      text
    );
  if (scroll) {
    const [, direction, amount] = scroll;
    const dy = amount?.startsWith("a ")
      ? 200
      : !amount || amount === "more" || amount === "again"
        ? 600
        : Number(amount);
    return { action: "scroll", dy: direction === "up" ? -dy : dy };
  }
  if (/^(?:right|double)[ -]click$/.test(text)) {
    return {
      action: text.startsWith("right") ? "right_click" : "double_click",
    };
  }
  if (/^(?:take a |copy a )?screenshot$/.test(text)) {
    return { action: "copy_region", x: 0, y: 0, w: 1000, h: 1000 };
  }
  return undefined;
}

/**
 * @description Lists the supported spoken shortcut keys.
 * @returns {string[]} keys of the fixed shortcut phrase map.
 * @function shortcutKeys
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function shortcutKeys(): string[] {
  return Object.keys(KEYS);
}
