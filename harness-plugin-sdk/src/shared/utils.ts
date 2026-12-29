/**
 * @module harness-plugin-sdk/shared/utils
 * @description Small pure helpers shared by the plugins.
 * @summary Usable by the server and by the browser, so nothing here imports `node:*`, Angular, Nest
 * or decaf. A new helper goes in this file, with no subpath of its own. Imported as
 * `@decaf-ts/harness-plugin-sdk/utils`.
 */

/**
 * @description Tells whether a value is an object with fields, neither `null` nor a list
 * @param {unknown} value - the candidate.
 * @return {boolean} true for an object with fields.
 * @function isPlainObject
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * @description The value when it has the type of its default, or the default
 * @param {unknown} value - stored or submitted value.
 * @param {boolean | number | string} fallback - the default.
 * @return {boolean | number | string} a value of the type of the default.
 * @function valueOrDefault
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function valueOrDefault<T extends boolean | number | string>(value: unknown, fallback: T): T {
  return typeof value === typeof fallback ? (value as T) : fallback;
}

/**
 * @description Reads a value of a closed list
 * @param {unknown} value - submitted value; an absent or empty one gives the default.
 * @param {readonly string[]} allowed - accepted values.
 * @param {string} field - name of the field, which starts the message.
 * @param {string} fallback - the default.
 * @param {Function} refusal - builds the error of the plugin from the message.
 * @return {string} the accepted value.
 * @throws what `refusal` builds, for a value out of the list.
 * @function oneOf
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  fallback: T,
  refusal: (message: string) => Error
): T {
  if (value === undefined || value === null || value === "") return fallback;
  if ((allowed as readonly unknown[]).includes(value)) return value as T;
  throw refusal(`${field} must be one of ${allowed.filter(Boolean).join(", ")}`);
}

/**
 * @description The reason the server gives in the body of a refused request
 * @param {unknown} body - parsed body.
 * @return {string | undefined} its `message`, or its `error` without one; nothing when it is not a text.
 * @function failureReason
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function failureReason(body: unknown): string | undefined {
  const answer = body as { message?: unknown; error?: unknown } | null | undefined;
  const reason = answer?.message ?? answer?.error;
  return typeof reason === "string" && reason ? reason : undefined;
}

/** Value of a select option that stands for the default. */
export const SELECT_DEFAULT_VALUE = "default";

/** One option of a select. */
export interface SelectOption<V extends string | number = string | number> {
  value: V;
  /** Readable text, or a translation key. */
  text: string;
}

/** What a list of options is made of: a plain value, or an option that may lack its text. */
export type SelectOptionSource =
  | string
  | number
  | null
  | undefined
  | { readonly value?: string | number | null; readonly text?: string };

/** Settings of {@link parseSelectOptions}. */
export interface ParseSelectOptions {
  /** Text of the plain values: a function, or the prefix of a translation key (`<prefix>.<value>`). */
  label?: string | ((value: string | number) => string);
  /** Text of the default entry, which comes first; without it none is added. */
  defaultText?: string;
  /** Stored value: kept at the end when it left the list. */
  stored?: SelectOptionSource;
}

const isBlank = (value: unknown): boolean => String(value ?? "").trim() === "";

/**
 * @description Builds the options of a select, each with a value and a text
 * @summary An option without a text shows its value. A blank value becomes
 * {@link SELECT_DEFAULT_VALUE} and is dropped when it has no text. The first of two equal values
 * wins. Other fields of an option (`disabled`, `icon`, ...) are kept.
 * @param {readonly SelectOptionSource[]} items - plain values or options.
 * @param {ParseSelectOptions} [settings] - texts, default entry and stored value.
 * @return {SelectOption[]} the options to draw.
 * @function parseSelectOptions
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function parseSelectOptions(
  items: readonly SelectOptionSource[],
  { label, defaultText, stored }: ParseSelectOptions = {}
): SelectOption[] {
  const options = new Map<string, SelectOption>();
  const add = (item: SelectOptionSource, textOf?: ParseSelectOptions["label"]): void => {
    const plain = item === null || typeof item !== "object";
    const option = plain ? { value: item } : item;
    const blank = isBlank(option.value);
    const value = blank ? SELECT_DEFAULT_VALUE : option.value!;
    let text = plain ? undefined : item.text;
    if (plain && textOf) text = typeof textOf === "function" ? textOf(value) : `${textOf}.${value}`;
    if (isBlank(text)) {
      if (blank) return;
      text = String(value);
    }
    const key = String(value);
    if (!options.has(key)) options.set(key, { ...option, value, text: text! });
  };
  if (!isBlank(defaultText)) add({ value: SELECT_DEFAULT_VALUE, text: defaultText });
  for (const item of items) add(item, label);
  // A translation key made from a value that left the list would not exist: only a function labels it.
  if (!isBlank(stored && typeof stored === "object" ? stored.value : stored))
    add(stored, typeof label === "function" ? label : undefined);
  return [...options.values()];
}

/**
 * @description Builds the select options of the models of each provider
 * @param {unknown} providers - answer of `GET /ai/providers`; anything but a list has no model.
 * @param {Function} encode - builds the stored value from the provider id and the model.
 * @param {ParseSelectOptions} [settings] - default entry and stored value, as in {@link parseSelectOptions}.
 * @return {SelectOption[]} one option per model, with the text `<provider> / <model>`.
 * @function providerModelOptions
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function providerModelOptions(
  providers: unknown,
  encode: (provider: string, model: string) => string,
  settings?: Omit<ParseSelectOptions, "label">
): SelectOption<string>[] {
  const rows: readonly { id: string; label?: string; models?: readonly string[] }[] = Array.isArray(providers)
    ? providers
    : [];
  return parseSelectOptions(
    rows.flatMap(({ id, label, models }) =>
      (models ?? []).map((model) => ({ value: encode(id, model), text: `${label ?? id} / ${model}` }))
    ),
    settings
  ) as SelectOption<string>[];
}

/**
 * @description What may carry the updates of a page
 * @summary A third type is one more name here, one dispatcher in the page and its entry in the server.
 * The harness gives it out as `CONNECTION_TYPE` of `@decaf-ts/harness/shared`; it lives here because
 * the settings model of a plugin reads it and a plugin build does not resolve the harness.
 * @const CONNECTION_TYPE
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export const CONNECTION_TYPE = {
  SSE: "sse",
  WEBSOCKET: "websocket",
} as const;

/** One of {@link CONNECTION_TYPE}. */
export type ConnectionType = (typeof CONNECTION_TYPE)[keyof typeof CONNECTION_TYPE];

/** Every {@link ConnectionType}, in the order of {@link CONNECTION_TYPE}. */
export const CONNECTION_TYPES: readonly ConnectionType[] = Object.values(CONNECTION_TYPE);

/** Families of systems the installers know, from `/etc/os-release`. */
export type InstallSystemFamily = "debian" | "fedora" | "rhel" | "arch" | "other";

/** The facts of a system that choose its commands and scripts, read from `/etc/os-release`. */
export interface InstallSystemFacts {
  /** System family; RHEL and its derivatives keep their own family. */
  readonly family: InstallSystemFamily;
  /** Repository name of the Tailscale apt repository: `ubuntu`, `debian`, or empty. */
  readonly distro: "ubuntu" | "debian" | "";
  /** Lower case codename of the release (`[a-z]+`), or empty when absent or invalid. */
  readonly codename: string;
}

/** A codename a repository address may carry: lower case letters only. */
export const INSTALL_CODENAME = /^[a-z]+$/;

/** A login name a root script may carry: lower case letters, digits and the usual marks. */
export const INSTALL_USER = /^[a-z_][a-z0-9_-]*$/;

function osReleaseField(osRelease: string, name: string): string {
  return (
    new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease)?.[1]?.toLowerCase().trim() ?? ""
  );
}

/**
 * @description Read the family, distribution and codename of a system from `/etc/os-release`
 * @summary The one owner of that decision: `packageCommand` of the core, the root scripts and the
 * shown commands of the plugins ask it. `UBUNTU_CODENAME`, then `DEBIAN_CODENAME`, wins over
 * `VERSION_CODENAME` (as the official Tailscale script reads it), so Mint and Pop find the Ubuntu
 * repository they are built on and LMDE the Debian one. Lives here because a plugin build does not
 * resolve the harness package.
 * @param {string} osRelease - contents of `/etc/os-release`.
 * @return {InstallSystemFacts} family, Tailscale repository distribution and codename.
 * @function installSystemFacts
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function installSystemFacts(osRelease: string): InstallSystemFacts {
  const id = osReleaseField(osRelease, "ID");
  const families = `${id} ${osReleaseField(osRelease, "ID_LIKE")}`.split(/\s+/).filter(Boolean);
  const has = (...names: string[]): boolean => names.some((name) => families.includes(name));
  let family: InstallSystemFamily = "other";
  if (has("debian", "ubuntu")) family = "debian";
  else if (id === "rhel" || id === "centos" || families.includes("rhel") || families.includes("centos")) {
    family = "rhel";
  } else if (has("fedora")) family = "fedora";
  else if (has("arch")) family = "arch";
  const distro: InstallSystemFacts["distro"] =
    family === "debian"
      ? id === "ubuntu" || id === "debian"
        ? id
        : ((families.find((name) => name === "ubuntu" || name === "debian") as "ubuntu" | "debian" | undefined) ?? "")
      : "";
  const rawCodename =
    osReleaseField(osRelease, "UBUNTU_CODENAME") ||
    osReleaseField(osRelease, "DEBIAN_CODENAME") ||
    osReleaseField(osRelease, "VERSION_CODENAME");
  const codename = INSTALL_CODENAME.test(rawCodename) ? rawCodename : "";
  return { family, distro, codename };
}
