import type { LlmRequest } from "../llm/LlmService";
import type { LlmMessage } from "../../../shared/session/models";
import {
  sessionEventTypes,
  type SessionEventTypeRegistry,
} from "../../../shared/session/models";
import type { SessionLogService } from "../session/SessionLogService";
import { resolveTimeZone } from "./time-context";

/**
 * @description Durable session event type carrying one latest-reminder line
 * @summary Appended once per user message and projected back into the model
 * request as a user-role message; the payload keeps the attribution record and
 * the rendered message side by side.
 * @type {string}
 * @category Context
 */
export const LATEST_REMINDER_EVENT_TYPE = "context/latest-reminder";
/**
 * @description Message source tag identifying a synthesized reminder
 * @summary Set on every reminder {@link LlmMessage} and the durable record so
 * consumers can tell a reminder apart from genuine user input.
 * @type {string}
 * @category Context
 */
export const LATEST_REMINDER_SOURCE = "latest-reminder";
/**
 * @description Id prefix applied to synthesized reminder messages
 * @summary The reminder message id is this prefix followed by the user message
 * id it describes, which keeps the pairing stable across replays.
 * @type {string}
 * @category Context
 */
export const LATEST_REMINDER_MESSAGE_PREFIX = "latest-reminder-";
/**
 * @description Event channel carrying the latest-reminder request rewrite
 * @summary Dispatched by the agent loop after `agent/request` so the reminder
 * composes with (rather than binds) the `agent/request` channel mode. Kept
 * distinct so waterfall consumers of `agent/request` are never forced onto
 * `serial`.
 * @type {string}
 * @category Context
 */
export const LATEST_REMINDER_REQUEST_CHANNEL = "agent/request-context";

/**
 * @description Languages the reminder renders natively
 * @summary Each entry has a fixed weekday and language-name vocabulary, so the
 * rendered line never depends on the host runtime's ICU data. A locale outside
 * this list falls back to `en` (or, for explicit unknown locales, to the
 * runtime `Intl` formatting).
 * @type {string[]}
 * @category Context
 */
export const LATEST_REMINDER_LANGUAGES = [
  "zh",
  "en",
  "ja",
  "es",
  "fr",
  "de",
  "ru",
  "pt",
] as const;

/**
 * @description Language identifier accepted by the latest-reminder renderer
 * @summary One of the {@link LATEST_REMINDER_LANGUAGES} primary subtags.
 * @typedef {string} LatestReminderLanguage
 * @category Context
 */
export type LatestReminderLanguage =
  (typeof LATEST_REMINDER_LANGUAGES)[number];

const LANGUAGE_NAMES: Record<LatestReminderLanguage, string> = {
  zh: "中文",
  en: "English",
  ja: "日本語",
  es: "español",
  fr: "français",
  de: "Deutsch",
  ru: "русский",
  pt: "português",
};

const WEEKDAYS: Record<LatestReminderLanguage, readonly string[]> = {
  zh: ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  ja: ["月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日", "日曜日"],
  es: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
  fr: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"],
  de: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"],
  ru: ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"],
  pt: ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"],
};

const MONDAY_FIRST: readonly string[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/**
 * @description Inputs used to render one latest-reminder line
 * @summary Captures the user message timestamp plus the zone, language and
 * platform segments of the line.
 * @interface LatestReminderContext
 * @category Context
 */
export interface LatestReminderContext {
  /** Epoch milliseconds of the user message being described. */
  timestamp: number;
  /** IANA time zone used to derive the calendar date and weekday. */
  timeZone: string;
  /** Language sub-tag controlling the weekday and language-name segments. */
  language: string;
  /** Host platform label recorded in the line (for example `linux`). */
  platform: string;
}

/**
 * @description Durable attribution record for one reminder line
 * @summary Extends {@link LatestReminderContext} with the identity of the user
 * message it describes, the rendered line, its split date/weekday segments and
 * the source tag. Persisted as the `context/latest-reminder` event payload.
 * @interface LatestReminderRecord
 * @extends LatestReminderContext
 * @category Context
 */
export interface LatestReminderRecord extends LatestReminderContext {
  /** Id of the user message the reminder was generated for. */
  messageId: string;
  /** Comma-separated rendered reminder line. */
  line: string;
  /** Calendar date (`YYYY-MM-DD`) in the configured time zone. */
  date: string;
  /** Localized weekday name. */
  weekday: string;
  /** Source tag, normally {@link LATEST_REMINDER_SOURCE}. */
  source: string;
}

/**
 * @description Construction options for {@link LatestReminderService}
 * @summary Only `sessions` is required. Omitted `language` reads
 * `HARNESS__LATEST_REMINDER__LANGUAGE`; omitted `timeZone` falls back to the
 * resolved process zone; `enabled: false` disables the service without
 * unregistering it.
 * @interface LatestReminderOptions
 * @category Context
 */
export interface LatestReminderOptions {
  /** Session log used to read prior reminders and append new ones. */
  sessions: Pick<SessionLogService, "history" | "append">;
  /** Locale or language for the weekday/language segments. */
  language?: string;
  /** IANA time zone for the calendar date and weekday. */
  timeZone?: string;
  /** Platform label to record; defaults to the current `process.platform`. */
  platform?: string;
  /** Clock seam; defaults to `Date.now`. */
  now?: () => number;
  /** Whether the service appends reminders; defaults to `true`. */
  enabled?: boolean;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function isKnownLanguage(value: string): value is LatestReminderLanguage {
  return (LATEST_REMINDER_LANGUAGES as readonly string[]).includes(value);
}

/**
 * @description Resolve a locale to a supported reminder language
 * @summary Parses `locale` with `Intl.Locale` (falling back to the primary
 * subtag for malformed values) and returns the matching
 * {@link LatestReminderLanguage}. Unsupported or missing locales resolve to
 * `en`.
 * @param {string} [locale] - locale or language tag to resolve.
 * @return {LatestReminderLanguage} the supported language to render with.
 * @category Context
 */
export function resolveReminderLanguage(locale?: string): LatestReminderLanguage {
  const candidate = nonEmpty(locale);
  if (candidate) {
    try {
      const language = new Intl.Locale(candidate).language.toLowerCase();
      if (isKnownLanguage(language)) return language;
    } catch {
      const primary = candidate.split(/[-_]/u)[0].toLowerCase();
      if (isKnownLanguage(primary)) return primary;
    }
  }
  return "en";
}

/**
 * @description Resolve the platform label for a reminder line
 * @summary Prefers a non-empty explicit label and otherwise records the
 * current `process.platform`.
 * @param {string} [platform] - explicit platform label.
 * @return {string} the trimmed label, or the current process platform.
 * @category Context
 */
export function resolveReminderPlatform(platform?: string): string {
  return nonEmpty(platform) ?? process.platform;
}

function calendarDate(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string): string =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function weekdayIndex(date: Date, timeZone: string): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
  }).format(date);
  return Math.max(0, MONDAY_FIRST.indexOf(name));
}

function languageName(language: string): string {
  if (isKnownLanguage(language)) return LANGUAGE_NAMES[language];
  try {
    const display = new Intl.DisplayNames([language], { type: "language" });
    return display.of(language) ?? language;
  } catch {
    return language;
  }
}

function weekdayName(language: string, index: number): string {
  if (isKnownLanguage(language)) return WEEKDAYS[language][index];
  try {
    const reference = new Date(Date.UTC(2024, 0, 1 + index));
    return new Intl.DateTimeFormat(language, {
      weekday: "long",
      timeZone: "UTC",
    }).format(reference);
  } catch {
    return MONDAY_FIRST[index];
  }
}

/**
 * @description Render the latest-reminder line for a context
 * @summary Produces the comma-separated `date, weekday, platform, language`
 * line; the empty slot after the weekday mirrors the upstream reminder format.
 * @param {LatestReminderContext} context - timestamp, zone, language and platform.
 * @return {string} the rendered reminder line.
 * @category Context
 */
export function formatLatestReminder(context: LatestReminderContext): string {
  const timeZone = resolveTimeZone(context.timeZone);
  const date = new Date(context.timestamp);
  const weekday = weekdayName(
    context.language,
    weekdayIndex(date, timeZone)
  );
  return [
    calendarDate(date, timeZone),
    weekday,
    "",
    context.platform,
    languageName(context.language),
  ].join(",");
}

/**
 * @description Build the user-role message for a reminder record
 * @summary Wraps the rendered line in a `<system-reminder>` frame, tags it with
 * {@link LATEST_REMINDER_SOURCE}, and derives the id from
 * {@link LATEST_REMINDER_MESSAGE_PREFIX} plus the described message id.
 * @param {LatestReminderRecord} record - the durable attribution record.
 * @return {LlmMessage} the synthesized user message.
 * @category Context
 */
export function latestReminderMessage(record: LatestReminderRecord): LlmMessage {
  return {
    id: `${LATEST_REMINDER_MESSAGE_PREFIX}${record.messageId}`,
    role: "system",
    content: `<system-reminder>\n${record.line}\n</system-reminder>`,
    source: LATEST_REMINDER_SOURCE,
    messageId: record.messageId,
  };
}

/**
 * @description Whether a value is a synthesized latest-reminder message
 * @summary Detects the source tag or the generated id prefix, so a replay can
 * exclude reminders when locating the latest genuine user message.
 * @param {unknown} message - the value to inspect.
 * @return {boolean} `true` when the value is a latest-reminder message.
 * @category Context
 */
export function isLatestReminderMessage(message: unknown): boolean {
  if (!message || typeof message !== "object") return false;
  const record = message as Record<string, any>;
  return (
    record.source === LATEST_REMINDER_SOURCE ||
    (typeof record.id === "string" &&
      record.id.startsWith(LATEST_REMINDER_MESSAGE_PREFIX))
  );
}

/**
 * @description Register the latest-reminder session event type
 * @summary Marks `context/latest-reminder` as a user-role message-producing
 * event so `deriveMessages` projects the stored reminder back into the
 * transcript. Reversible; the returned disposer removes only this registration.
 * @param {SessionEventTypeRegistry} [registry] - registry to register with;
 * defaults to the shared {@link sessionEventTypes}.
 * @return {Function} idempotent disposer that unregisters the type.
 * @category Context
 */
export function registerLatestReminderEventType(
  registry: SessionEventTypeRegistry = sessionEventTypes
): () => void {
  return registry.register({
    type: LATEST_REMINDER_EVENT_TYPE,
    description:
      "One durable, source-attributed latest-reminder line for a user message",
    messageRole: "system",
    messageField: "message",
  });
}

/**
 * @description Appends one durable latest-reminder line per user message
 * @summary Mirrors the upstream `latest-reminder` context: for the newest
 * non-reminder user message in a request it records a `context/latest-reminder`
 * event carrying the date, weekday, platform and language, then returns the
 * matching user-role message for the request. Recording is idempotent per
 * `(session, message)`; the recorded-id set is hydrated lazily from session
 * history so a restart never duplicates a reminder.
 * @class LatestReminderService
 * @category Context
 */
export class LatestReminderService {
  private readonly sessions: Pick<SessionLogService, "history" | "append">;
  private readonly language: LatestReminderLanguage;
  private readonly timeZone: string;
  private readonly platform: string;
  private readonly now: () => number;
  private readonly enabled: boolean;
  private readonly recorded = new Map<string, Set<string>>();

  constructor(options: LatestReminderOptions) {
    this.sessions = options.sessions;
    this.language = resolveReminderLanguage(
      options.language ?? process.env.HARNESS__LATEST_REMINDER__LANGUAGE
    );
    this.timeZone = resolveTimeZone(options.timeZone);
    this.platform = resolveReminderPlatform(options.platform);
    this.now = options.now ?? Date.now;
    this.enabled = options.enabled !== false;
  }

  /** Whether the service is configured to append reminders. */
  get isEnabled(): boolean {
    return this.enabled;
  }

  /** The resolved language used by this service. */
  get reminderLanguage(): LatestReminderLanguage {
    return this.language;
  }

  /** The resolved IANA time zone used by this service. */
  get reminderTimeZone(): string {
    return this.timeZone;
  }

  /**
   * @description Build the attribution record for one user message
   * @summary Renders the line and its split date/weekday segments for the given
   * message id and timestamp.
   * @param {string} messageId - id of the user message being described.
   * @param {number} [timestamp] - epoch milliseconds; defaults to the clock seam.
   * @return {LatestReminderRecord} the durable attribution record.
   * @category Context
   */
  buildRecord(messageId: string, timestamp: number = this.now()): LatestReminderRecord {
    const context: LatestReminderContext = {
      timestamp,
      timeZone: this.timeZone,
      language: this.language,
      platform: this.platform,
    };
    const date = new Date(timestamp);
    return {
      ...context,
      messageId,
      line: formatLatestReminder(context),
      date: calendarDate(date, this.timeZone),
      weekday: weekdayName(
        this.language,
        weekdayIndex(date, this.timeZone)
      ),
      source: LATEST_REMINDER_SOURCE,
    };
  }

  /**
   * @description Prepare the reminder for an outgoing LLM request
   * @summary Finds the newest genuine user message in `request.messages`,
   * returns `undefined` when the service is disabled, the session id is empty,
   * no user message exists, or that message was already reminded. Otherwise it
   * appends one `context/latest-reminder` event and returns the synthesized
   * user-role reminder message to append to the request.
   * @param {string} sessionId - session owning the request.
   * @param {LlmRequest} request - the outgoing LLM request.
   * @return {Promise<LlmMessage | undefined>} the reminder message, or
   * `undefined` when nothing should be added.
   * @category Context
   */
  async prepare(
    sessionId: string,
    request: LlmRequest
  ): Promise<LlmMessage | undefined> {
    if (!this.enabled) return undefined;
    if (!sessionId || !Array.isArray(request?.messages)) return undefined;
    const latestUser = [...request.messages]
      .reverse()
      .find(
        (message) =>
          message?.role === "user" &&
          typeof message.id === "string" &&
          message.id.length > 0 &&
          !isLatestReminderMessage(message)
      );
    if (!latestUser) return undefined;
    if (await this.isRecorded(sessionId, latestUser.id)) return undefined;
    const record = this.buildRecord(latestUser.id);
    const message = latestReminderMessage(record);
    await this.sessions.append(
      sessionId,
      LATEST_REMINDER_EVENT_TYPE,
      { ...record, message }
    );
    this.markRecorded(sessionId, latestUser.id);
    return message;
  }

  private async isRecorded(
    sessionId: string,
    messageId: string
  ): Promise<boolean> {
    const recorded = await this.hydrate(sessionId);
    return recorded.has(messageId);
  }

  private async hydrate(sessionId: string): Promise<Set<string>> {
    const cached = this.recorded.get(sessionId);
    if (cached) return cached;
    const known = new Set<string>();
    try {
      const history = await this.sessions.history(sessionId);
      for (const event of history) {
        if (event.type !== LATEST_REMINDER_EVENT_TYPE) continue;
        const payload = event.payload as Record<string, any> | undefined;
        const id = nonEmpty(payload?.messageId);
        if (id) known.add(id);
      }
    } catch {
      // A missing or unreadable session simply records nothing yet.
    }
    this.recorded.set(sessionId, known);
    return known;
  }

  private markRecorded(sessionId: string, messageId: string): void {
    let known = this.recorded.get(sessionId);
    if (!known) {
      known = new Set<string>();
      this.recorded.set(sessionId, known);
    }
    known.add(messageId);
  }

  /**
   * @description Drop the in-process recorded-id cache
   * @summary Forces the next `prepare` call to re-hydrate from session history;
   * used by tests and long-lived hosts that reset session visibility.
   * @category Context
   */
  clear(): void {
    this.recorded.clear();
  }
}
