import { StringDecoder } from "node:string_decoder";

/** Mark that takes the place of a secret in the output of a command. */
export const SECRET_MASK = "***";

/** Shortest secret that is kept: a shorter one shows up by chance in any output. */
export const SECRET_MIN_CHARS = 4;

const SECRET_VARIABLE = /^HARNESS_SECRET_\d+$/;

/** Longest secret whose {@link cutForms} are looked for. */
const CUT_FORMS_MAX_BYTES = 256;

/**
 * What is left of a value when a chunk boundary falls inside one of its characters and each chunk
 * was decoded alone, as the packaged job runner does.
 */
function cutForms(value: string): string[] {
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length === value.length || bytes.length > CUT_FORMS_MAX_BYTES) return [];
  const forms: string[] = [];
  for (let at = 1; at < bytes.length; at += 1) {
    if ((bytes[at] & 0xc0) === 0x80) {
      forms.push(bytes.subarray(0, at).toString("utf8") + bytes.subarray(at).toString("utf8"));
    }
  }
  return forms;
}

/** The forms of one secret that a command prints by accident. */
function formsOf(secret: string): string[] {
  const forms: string[] = [];
  for (const value of new Set([secret, secret.trim()])) {
    forms.push(
      value,
      value.replace(/\r?\n/g, "\r\n"),
      JSON.stringify(value).slice(1, -1),
      // `export -p` and `set -x`.
      value.replace(/[\\"$`]/g, "\\$&"),
      value.replace(/'/g, "'\\''")
    );
    try {
      const url = encodeURIComponent(value);
      forms.push(url, url.replace(/%20/g, "+"));
    } catch {
      // A lone surrogate has no URL form.
    }
    forms.push(...cutForms(value));
    // With the newline that `echo` adds. Without padding, so both forms match.
    for (const text of [value, `${value}\n`]) {
      const base64 = Buffer.from(text, "utf8").toString("base64").replace(/=+$/, "");
      forms.push(
        base64,
        base64.replace(/\+/g, "-").replace(/\//g, "_"),
        // The `base64` command wraps its lines.
        base64.replace(/.{76}(?=.)/g, "$&\n"),
        base64.replace(/.{76}(?=.)/g, "$&\r\n")
      );
    }
  }
  return forms;
}

/**
 * @description Replaces secrets in text that arrives in pieces
 * @summary Holds back the end of a piece while it can still be the start of a secret, so a value cut
 * by a chunk boundary is found. Protects against accidents: a command that transforms the value in
 * any other way defeats it.
 * @class SecretScrubber
 * @category Interaction
 */
export class SecretScrubber {
  private readonly needles: string[];
  private readonly starts: Set<string>;
  private readonly longest: number;
  private held = "";

  /** @param {Iterable<string>} secrets - the values to hide. */
  constructor(secrets: Iterable<string>) {
    this.needles = [...new Set([...secrets].flatMap(formsOf))]
      .filter((needle) => needle.length >= SECRET_MIN_CHARS)
      .sort((left, right) => right.length - left.length);
    this.starts = new Set(this.needles.map((needle) => needle[0]));
    this.longest = this.needles[0]?.length ?? 0;
  }

  /**
   * @description Scrub the next piece
   * @param {string} text - the piece.
   * @returns {string} what can be shown now.
   */
  push(text: string): string {
    return this.scan(text, false);
  }

  /**
   * @description Release what was held back, at the end of the output
   * @returns {string} the rest.
   */
  flush(): string {
    return this.scan("", true);
  }

  private scan(text: string, last: boolean): string {
    const input = this.held + text;
    this.held = "";
    let output = "";
    let from = 0;
    let at = 0;
    while (at < input.length) {
      if (!this.starts.has(input[at])) {
        at += 1;
        continue;
      }
      if (!last && input.length - at < this.longest) {
        const rest = input.slice(at);
        if (this.needles.some((item) => item.length > rest.length && item.startsWith(rest))) {
          this.held = rest;
          return output + input.slice(from, at);
        }
      }
      const needle = this.needles.find((item) => input.startsWith(item, at));
      if (needle === undefined) {
        at += 1;
        continue;
      }
      output += input.slice(from, at) + SECRET_MASK;
      at += needle.length;
      from = at;
    }
    return output + input.slice(from);
  }
}

/**
 * @description The scrubber for the output of a process, from the environment it starts with
 * @summary The values stay with the process, so its output is still scrubbed after the store let them go.
 * @param {NodeJS.ProcessEnv} [environment] - environment of the process.
 * @returns {SecretScrubber | undefined} `undefined` when it carries no session secret.
 * @function scrubberFor
 * @category Interaction
 */
export function scrubberFor(environment?: NodeJS.ProcessEnv): SecretScrubber | undefined {
  const secrets = Object.entries(environment ?? {}).flatMap(([name, value]) =>
    value !== undefined && SECRET_VARIABLE.test(name) ? [value] : []
  );
  return secrets.length > 0 ? new SecretScrubber(secrets) : undefined;
}

/**
 * @description Scrub an output stream in place, before any of its listeners reads it
 * @param {NodeJS.ReadableStream | null} stream - standard output or error of a process.
 * @param {SecretScrubber} [scrubber] - from {@link scrubberFor}; without one nothing changes.
 * @returns {void}
 * @function scrubStream
 * @category Interaction
 */
export function scrubStream(
  stream: NodeJS.ReadableStream | null,
  scrubber: SecretScrubber | undefined
): void {
  if (!stream || !scrubber) return;
  const decoder = new StringDecoder("utf8");
  const emit = stream.emit.bind(stream);
  const send = (text: string): void => {
    if (text.length > 0) emit("data", Buffer.from(text, "utf8"));
  };
  // Not a pipe: its data could arrive after the process reported its end.
  stream.emit = (event: string | symbol, ...args: any[]): boolean => {
    if (event === "data") {
      send(scrubber.push(typeof args[0] === "string" ? args[0] : decoder.write(args[0])));
      return true;
    }
    if (event === "end") send(scrubber.push(decoder.end()) + scrubber.flush());
    return emit(event, ...args);
  };
}
