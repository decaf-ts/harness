/**
 * @module harness-prompt-studio/backend/services/PromptExportService
 * @description Export and import of Prompt Studio: a prompt in TXT, CSV, XLSX or JSON, the
 * completions of a prompt in CSV, XLSX or JSON, the project file and its import under new ids.
 * @summary Registered as `harness-prompt-studio-export`. Every export builds its file from the
 * same stored rows the list shows, and the controller writes its bytes and headers directly. The import validates the whole file before writing anything
 * (`422` for an invalid file or record, `413` over 20 MB), then writes every dataset, prompt,
 * variable and evaluator into the open project under ids different from every id in the file;
 * an imported external evaluator is stored turned off, completions keep their frozen fields and
 * no cost row is created for them, and a project variable already stored with another value is
 * kept and listed. The XLSX writer is the minimal sheet XML of `shared/spreadsheet.ts` zipped
 * with the optional `fflate` package, loaded on demand (`501` when absent).
 */
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  PromptStudioCompletionsExportQuery,
  PromptStudioImportResult,
  PromptStudioPromptExportFormat,
  PromptStudioTableFormat,
  PromptStudioVariablesMode,
  PromptStudioMessage,
} from "../../shared/contracts.js";
import {
  PromptStudioNotFoundError,
  PromptStudioTooLargeError,
  PromptStudioUnprocessableError,
  PromptStudioValidationError,
} from "../../shared/errors.js";
import {
  PROMPT_STUDIO_COMPLETIONS_EXPORT_MAX,
  PROMPT_STUDIO_FILE_FORMAT,
  PROMPT_STUDIO_FILE_MAX_BYTES,
  PROMPT_STUDIO_FILE_VERSION,
  type PromptStudioFileDataset,
  type PromptStudioFileEvaluator,
  type PromptStudioFilePrompt,
  type PromptStudioFileVersion,
  type PromptStudioProjectFile,
} from "../../shared/project-file.js";
import { readEvaluatorConfig } from "../../shared/evaluators.js";
import { setOwnProperty } from "../../shared/own.js";
import {
  promptStudioCsv,
  promptStudioExportFileName,
  type PromptStudioSpreadsheetRow,
} from "../../shared/spreadsheet.js";
import { composePrompt } from "../../shared/compose.js";
import { PromptStudioCompletion } from "../../shared/models/PromptStudioCompletion.js";
import { PromptStudioDataset } from "../../shared/models/PromptStudioDataset.js";
import { PromptStudioEvaluator } from "../../shared/models/PromptStudioEvaluator.js";
import { PromptStudioItem } from "../../shared/models/PromptStudioItem.js";
import { PromptStudioProject } from "../../shared/models/PromptStudioProject.js";
import { PromptStudioPrompt } from "../../shared/models/PromptStudioPrompt.js";
import { PromptStudioVersion } from "../../shared/models/PromptStudioVersion.js";
import {
  cloneJson,
  isPlainObject,
  messageVariantIds,
  textVariantIds,
} from "../validation.js";
import {
  parseArchived,
  parseRatings,
  parseText,
} from "./completions.js";
import { validateProjectFile } from "./projectFile.js";
import { convertForgeProject, isForgeExport } from "./forgeFile.js";
import {
  buildPromptStudioXlsx,
  loadPromptArchiveWriter,
  type PromptStudioArchiveLoader,
} from "./xlsx.js";
import type { PromptStudioService } from "./PromptStudioService.js";
import { defaultBlockName, defaultVariantName } from "../../shared/compose.js";

/** One exported file ready to send. */
export interface PromptStudioExportFile {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/** Raw query values of `GET /prompt-studio/prompts/:id/completions/export`. */
export interface PromptStudioCompletionsExportInput {
  format?: unknown;
  apply?: unknown;
  info?: unknown;
  ratings?: unknown;
  settings?: unknown;
  prompts?: unknown;
  search?: unknown;
  rating?: unknown;
  ref?: unknown;
  archived?: unknown;
  completionId?: unknown;
}

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const TEXT_TYPE = "text/plain; charset=utf-8";
const CSV_TYPE = "text/csv; charset=utf-8";
const JSON_TYPE = "application/json; charset=utf-8";

/** Query parameter names of a URL that may carry a credential or token. */
const SENSITIVE_URL_PARAM =
  /token|secret|passw|pwd|api[-_]?key|credential|signature|session|bearer|^key$|^auth$|^sig$/i;

/**
 * @description Remove credentials from an external evaluator URL before it is exported
 * @summary User info, the URL fragment and query parameters whose name names a token, secret,
 * key, password, credential, signature, session or bearer are removed; every other query
 * parameter and the path stay, so the evaluator keeps working after an import. A URL with
 * nothing to strip is returned unchanged.
 * @param {string} url - the stored evaluator URL.
 * @return {string} the URL without credentials or sensitive query parameters.
 * @function sanitizeEvaluatorUrl
 */
export function sanitizeEvaluatorUrl(url: string): string {
  try {
    const parsed = new URL(url);
    let changed = false;
    if (parsed.username || parsed.password) {
      parsed.username = "";
      parsed.password = "";
      changed = true;
    }
    for (const name of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_URL_PARAM.test(name)) {
        parsed.searchParams.delete(name);
        changed = true;
      }
    }
    if (parsed.hash) {
      parsed.hash = "";
      changed = true;
    }
    return changed ? parsed.toString() : url;
  } catch {
    return url;
  }
}

/** Parsed evaluator config of an external evaluator with its URL stripped of credentials. */
function sanitizedEvaluatorConfig(parsed: unknown): unknown {
  if (!isPlainObject(parsed) || typeof parsed["url"] !== "string") return parsed ?? {};
  return { ...parsed, url: sanitizeEvaluatorUrl(parsed["url"]) };
}

/** One evaluator version row of an external evaluator, its config URL stripped of credentials. */
function sanitizedEvaluatorVersion(version: PromptStudioFileVersion): PromptStudioFileVersion {
  let parsed: unknown;
  try {
    parsed = JSON.parse(version.body ?? "");
  } catch {
    return version;
  }
  if (!isPlainObject(parsed) || typeof parsed["url"] !== "string") return version;
  const url = sanitizeEvaluatorUrl(parsed["url"]);
  if (url === parsed["url"]) return version;
  return { ...version, body: JSON.stringify({ ...parsed, url }) };
}

function textFile(filename: string, contentType: string, text: string): PromptStudioExportFile {
  return { filename, contentType, bytes: Buffer.from(text, "utf8") };
}

function jsonFile(filename: string, value: unknown): PromptStudioExportFile {
  return textFile(filename, JSON_TYPE, JSON.stringify(value));
}

/** `format` of a prompt export: `txt`, `csv`, `xlsx` or `json`. */
function parsePromptFormat(value: unknown): PromptStudioPromptExportFormat {
  if (value === "txt" || value === "csv" || value === "xlsx" || value === "json") return value;
  throw new PromptStudioValidationError("format must be one of txt, csv, xlsx or json");
}

/** `variables` of a prompt export: `value` (default) or `name`. */
function parseVariablesMode(value: unknown): PromptStudioVariablesMode {
  if (value === undefined || value === null || value === "") return "value";
  if (value === "value" || value === "name") return value;
  throw new PromptStudioValidationError("variables must be value or name");
}

/** `format` of a completions export: `csv`, `xlsx` or `json`. */
function parseTableFormat(value: unknown): PromptStudioTableFormat {
  if (value === "csv" || value === "xlsx" || value === "json") return value;
  throw new PromptStudioValidationError("format must be one of csv, xlsx or json");
}

/** Boolean query flag: absent is false, `true`/`1` and `false`/`0` are accepted. */
function parseFlag(value: unknown, name: string): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  throw new PromptStudioValidationError(`${name} must be true or false`);
}

/** Version rows of one owner, oldest first, as the project file carries them. */
function versionRowsOf(
  rows: readonly PromptStudioVersion[],
  ownerId: string
): PromptStudioFileVersion[] {
  return rows
    .filter((row) => row.ownerId === ownerId)
    .sort((left, right) => left.number - right.number || left.id.localeCompare(right.id))
    .map((row) => ({
      id: row.id,
      number: row.number,
      body: row.body ?? "",
      ...(row.usedAt !== undefined && row.usedAt !== null ? { usedAt: row.usedAt } : {}),
      ...(typeof row.createdAt === "number" ? { createdAt: row.createdAt } : {}),
      ...(typeof row.updatedAt === "number" ? { updatedAt: row.updatedAt } : {}),
    }));
}

/**
 * A data block may still name a deleted item (the editor then shows the first one). The file
 * names what the editor shows, so the import can keep refusing ids it does not define.
 */
function withLiveItems(
  messages: PromptStudioMessage[],
  datasets: readonly PromptStudioFileDataset[]
): PromptStudioMessage[] {
  for (const message of messages) {
    for (const block of message.blocks ?? []) {
      if (block.kind !== "data") continue;
      const items = datasets.find((dataset) => dataset.id === block.datasetId)?.items;
      if (!items || items.some((item) => item.id === block.activeId)) continue;
      block.activeId = items[0]?.id ?? "item-unset";
    }
  }
  return messages;
}

/**
 * @description Export, import and dashboard companion service of Prompt Studio
 * @summary Registered as `harness-prompt-studio-export`; the controller writes each file's bytes
 * and headers directly with the answered file name.
 * @class PromptExportService
 * @extends Service
 * @category Plugins
 */
@service("harness-prompt-studio-export")
export class PromptExportService extends Service {
  /** Loader of the optional `fflate` archive writer; replaced in tests that simulate its absence. */
  archiveWriter: PromptStudioArchiveLoader = loadPromptArchiveWriter;

  constructor() {
    super();
  }

  private studio(): PromptStudioService {
    return Service.get<PromptStudioService>("harness-prompt-studio");
  }

  private jsonBody(body: unknown): Record<string, unknown> {
    if (!isPlainObject(body)) {
      throw new PromptStudioValidationError("The request body must be a JSON object");
    }
    return body;
  }

  // ------------------------------------------------------------ prompt export

  /**
   * @description Export one prompt
   * @summary `txt` answers the composed system and user text (`variables=value` inserts the
   * values, `variables=name` keeps `{{name}}`); `csv` and `xlsx` answer one row per message or
   * block; `json` answers the messages, blocks, variants, texts, versions and evaluators.
   * `400` for a bad `format` or `variables` value, `404` for an unknown prompt, `501` when the
   * XLSX archive writer cannot be loaded.
   * @param {string} id - the prompt id.
   * @param {unknown} formatValue - `format` query value.
   * @param {unknown} variablesValue - `variables` query value.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PromptStudioExportFile>} the file name, content type and bytes.
   */
  async promptExport(
    id: string,
    formatValue: unknown,
    variablesValue: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioExportFile> {
    await this.logCtx(args, "promptExport", true);
    const format = parsePromptFormat(formatValue);
    const variablesMode = parseVariablesMode(variablesValue);
    const studio = this.studio();
    const prompt = await studio.requirePromptRow(id);
    const now = new Date();
    const filename = promptStudioExportFileName(prompt.name, "", format, now);
    if (format === "txt") {
      const system = await this.composedRole(studio, prompt, "system", variablesMode);
      const user = await this.composedRole(studio, prompt, "user", variablesMode);
      return textFile(filename, TEXT_TYPE, `System:\n${system}\n\nUser:\n${user}\n`);
    }
    if (format === "json") {
      const texts = await this.promptTexts(studio, prompt);
      const allVersions = await studio.select<PromptStudioVersion>(PromptStudioVersion);
      const evaluators = await this.promptEvaluators(studio, prompt, allVersions);
      return jsonFile(filename, {
        format: "prompt-studio-prompt",
        version: 1,
        id: prompt.id,
        name: prompt.name,
        ...(prompt.notes !== undefined ? { notes: prompt.notes } : {}),
        ...(prompt.provider !== undefined ? { provider: prompt.provider } : {}),
        ...(prompt.model !== undefined ? { model: prompt.model } : {}),
        params: cloneJson(prompt.params ?? {}),
        variables: cloneJson(prompt.variables ?? {}),
        messages: cloneJson(prompt.messages ?? []),
        texts: texts.texts,
        versions: texts.versions,
        variantVersions: texts.variantVersions,
        evaluators,
      });
    }
    const rows = await this.promptTableRows(studio, prompt);
    if (format === "csv") return textFile(filename, CSV_TYPE, promptStudioCsv(rows));
    const bytes = await buildPromptStudioXlsx(rows, "Prompt", this.archiveWriter);
    return { filename, contentType: XLSX_TYPE, bytes };
  }

  /** Composed text of one role of a prompt for the TXT export. */
  private async composedRole(
    studio: PromptStudioService,
    prompt: PromptStudioPrompt,
    role: "system" | "user",
    variablesMode: PromptStudioVariablesMode
  ): Promise<string> {
    const messages = prompt.messages ?? [];
    const activeIds = [
      ...new Set(
        messages.flatMap((message) =>
          (message.blocks ?? []).filter((block) => !block.muted).map((block) => block.activeId)
        )
      ),
    ];
    const dataIds = messages.flatMap((message) =>
      (message.blocks ?? [])
        .filter((block) => block.kind === "data" && !block.muted)
        .map((block) => block.activeId)
    );
    const datasetIds = [
      ...new Set(
        messages.flatMap((message) =>
          (message.blocks ?? [])
            .filter((block) => block.kind === "data" && block.datasetId)
            .map((block) => block.datasetId as string)
        )
      ),
    ];
    const allVersions = await studio.select<PromptStudioVersion>(PromptStudioVersion);
    const owners = [...new Set([...activeIds, ...dataIds])];
    const versions = new Map<string, { id: string; number: number; body: string }>();
    for (const ownerId of owners) {
      const rows = allVersions
        .filter((version) => version.ownerId === ownerId)
        .sort((left, right) => left.number - right.number);
      const head = rows[rows.length - 1];
      versions.set(ownerId, {
        id: head?.id ?? ownerId,
        number: head?.number ?? 1,
        body: head?.body ?? "",
      });
    }
    const projectVariables = await studio.projectVariables(prompt.projectId);
    const itemNames = await studio.itemNames(dataIds);
    const datasets = await studio.datasetData(datasetIds);
    const composed = composePrompt(
      { messages, variables: prompt.variables ?? {} },
      versions,
      projectVariables,
      itemNames,
      datasets,
      { variables: variablesMode }
    );
    return composed.sent.find((message) => message.role === role)?.text ?? "";
  }

  /** Texts, head version numbers and full version history of the variants of a prompt. */
  private async promptTexts(
    studio: PromptStudioService,
    prompt: PromptStudioPrompt
  ): Promise<{
    texts: Record<string, string>;
    versions: Record<string, number>;
    variantVersions: Record<string, PromptStudioFileVersion[]>;
  }> {
    const variantIds = messageVariantIds(prompt.messages ?? []);
    const allVersions = await studio.select<PromptStudioVersion>(PromptStudioVersion);
    const texts: Record<string, string> = {};
    const versions: Record<string, number> = {};
    const variantVersions: Record<string, PromptStudioFileVersion[]> = {};
    for (const variantId of variantIds) {
      const rows = versionRowsOf(allVersions, variantId);
      const head = rows[rows.length - 1];
      setOwnProperty(texts, variantId, head?.body ?? "");
      setOwnProperty(versions, variantId, head?.number ?? 1);
      setOwnProperty(variantVersions, variantId, rows);
    }
    for (const variantId of textVariantIds(prompt.messages ?? [])) {
      if (!Object.prototype.hasOwnProperty.call(texts, variantId)) {
        setOwnProperty(texts, variantId, "");
        setOwnProperty(versions, variantId, 1);
        setOwnProperty(variantVersions, variantId, []);
      }
    }
    return { texts, versions, variantVersions };
  }

  /** One row per message or block of a prompt for the CSV and XLSX prompt exports. */
  private async promptTableRows(
    studio: PromptStudioService,
    prompt: PromptStudioPrompt
  ): Promise<PromptStudioSpreadsheetRow[]> {
    const messages = prompt.messages ?? [];
    const ownerIds = new Set<string>();
    for (const message of messages) {
      for (const block of message.blocks ?? []) {
        ownerIds.add(block.activeId);
        for (const variant of block.variants ?? []) ownerIds.add(variant.id);
      }
    }
    const allVersions = await studio.select<PromptStudioVersion>(PromptStudioVersion);
    const textById = new Map<string, string>();
    const numberById = new Map<string, number>();
    for (const ownerId of ownerIds) {
      const rows = versionRowsOf(allVersions, ownerId);
      const head = rows[rows.length - 1];
      textById.set(ownerId, head?.body ?? "");
      if (head) numberById.set(ownerId, head.number);
    }
    const datasetIds = new Set<string>();
    for (const message of messages) {
      for (const block of message.blocks ?? []) {
        if (block.kind === "data" && block.datasetId) datasetIds.add(block.datasetId);
      }
    }
    const datasetRows = await studio.select<PromptStudioDataset>(PromptStudioDataset);
    const datasetName = new Map<string, string>();
    for (const dataset of datasetRows) {
      if (datasetIds.has(dataset.id)) datasetName.set(dataset.id, dataset.name);
    }
    const rows: PromptStudioSpreadsheetRow[] = [
      [
        "role",
        "messageIndex",
        "blockId",
        "blockName",
        "kind",
        "muted",
        "dataset",
        "variants",
        "active",
        "activeName",
        "version",
        "text",
      ],
    ];
    messages.forEach((message, messageIndex) => {
      const blocks = message.blocks ?? [];
      if (!blocks.length) {
        rows.push([message.role, messageIndex, "", "", "", "", "", "", "", "", "", ""]);
        return;
      }
      for (const block of blocks) {
        const variants = block.variants ?? [];
        const variantIndex = variants.findIndex((variant) => variant.id === block.activeId);
        const activeName =
          block.kind === "text"
            ? variants[variantIndex]?.name ?? defaultVariantName(Math.max(0, variantIndex))
            : "";
        rows.push([
          message.role,
          messageIndex,
          block.id,
          defaultBlockName(block),
          block.kind,
          block.muted ? "true" : "false",
          block.kind === "data" ? datasetName.get(block.datasetId ?? "") ?? "" : "",
          block.kind === "text"
            ? variants
                .map((variant, index) => variant.name ?? defaultVariantName(index))
                .join(" | ")
            : "",
          block.activeId,
          activeName,
          numberById.get(block.activeId) ?? "",
          textById.get(block.activeId) ?? "",
        ]);
      }
    });
    return rows;
  }

  /** Evaluators of a prompt with their configuration versions, as the project file carries them. */
  private async promptEvaluators(
    studio: PromptStudioService,
    prompt: PromptStudioPrompt,
    allVersions: readonly PromptStudioVersion[]
  ): Promise<PromptStudioFileEvaluator[]> {
    const rows = (await studio.select<PromptStudioEvaluator>(PromptStudioEvaluator))
      .filter((row) => row.promptId === prompt.id)
      .sort((left, right) => (left.order ?? 0) - (right.order ?? 0) || left.id.localeCompare(right.id));
    return rows.map((row) => {
      const versions = versionRowsOf(allVersions, row.id);
      const head = versions[versions.length - 1];
      const parsed = readEvaluatorConfig(row.kind, head?.body ?? "");
      return {
        id: row.id,
        name: row.name,
        description: row.description ?? "",
        kind: row.kind,
        enabled: row.enabled !== false,
        order: row.order ?? 0,
        ...(typeof row.createdAt === "number" ? { createdAt: row.createdAt } : {}),
        ...(typeof row.updatedAt === "number" ? { updatedAt: row.updatedAt } : {}),
        config:
          row.kind === "external" ? sanitizedEvaluatorConfig(parsed) : (parsed ?? {}),
        versions:
          row.kind === "external" ? versions.map(sanitizedEvaluatorVersion) : versions,
      };
    });
  }

  // ------------------------------------------------------- completions export

  /**
   * @description Export the completions of a prompt in CSV, XLSX or JSON
   * @summary Without `apply` the search, grades, ref and archive filters are validated and
   * ignored, exporting every completion of the prompt; with `apply` they select the rows like the
   * list does. The include flags add info, rating, frozen settings and frozen prompt columns; a
   * `completionId` exports exactly that completion of the prompt. `400` for a bad format or
   * filter value, `404` for an unknown prompt or completion, `413` above 10000 selected
   * completions, `501` when the XLSX archive writer cannot be loaded.
   * @param {string} promptId - the prompt id.
   * @param {PromptStudioCompletionsExportInput} input - query values.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PromptStudioExportFile>} the file name, content type and bytes.
   */
  async completionsExport(
    promptId: string,
    input: PromptStudioCompletionsExportInput = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioExportFile> {
    await this.logCtx(args, "completionsExport", true);
    const query = this.completionsQuery(input);
    const studio = this.studio();
    const prompt = await studio.requirePromptRow(promptId);
    const all = (await studio.completionsForPrompt(promptId)).sort(
      (left, right) => right.createdAt - left.createdAt || right.id.localeCompare(left.id)
    );
    let selected: PromptStudioCompletion[];
    if (query.completionId) {
      const row = all.find((entry) => entry.id === query.completionId);
      if (!row) throw new PromptStudioNotFoundError(`Unknown completion "${query.completionId}"`);
      selected = [row];
    } else if (query.applyFilters) {
      const filters = query.filters ?? {};
      const ratings = filters.rating ?? [];
      const archived = filters.archived === true;
      const needle = filters.search?.toLowerCase();
      selected = all.filter((row) => {
        const isArchived = row.archivedAt !== undefined && row.archivedAt !== null;
        if (isArchived !== archived) return false;
        if (ratings.length && (!row.rating || !ratings.includes(row.rating))) return false;
        if (needle !== undefined && !(row.output ?? "").toLowerCase().includes(needle)) return false;
        if (filters.ref !== undefined && !String(row.refs ?? "").split("|").includes(filters.ref)) {
          return false;
        }
        return true;
      });
    } else {
      selected = all;
    }
    if (selected.length > PROMPT_STUDIO_COMPLETIONS_EXPORT_MAX) {
      throw new PromptStudioTooLargeError(
        `The export would hold ${selected.length} completions; apply search or filters to select at most ${PROMPT_STUDIO_COMPLETIONS_EXPORT_MAX}`
      );
    }
    const now = new Date();
    const filename = promptStudioExportFileName(prompt.name, "-completions", query.format, now);
    if (query.format === "json") {
      return jsonFile(filename, {
        format: "prompt-studio-completions",
        version: 1,
        prompt: { id: prompt.id, name: prompt.name },
        completions: selected.map((row) => studio.completionView(row)),
      });
    }
    const rows = this.completionTableRows(selected, query);
    if (query.format === "csv") return textFile(filename, CSV_TYPE, promptStudioCsv(rows));
    const bytes = await buildPromptStudioXlsx(rows, "Completions", this.archiveWriter);
    return { filename, contentType: XLSX_TYPE, bytes };
  }

  /** Validate every query value of the completions export, even when filters are not applied. */
  private completionsQuery(input: PromptStudioCompletionsExportInput): PromptStudioCompletionsExportQuery {
    const format = parseTableFormat(input.format);
    const applyFilters = parseFlag(input.apply, "apply");
    const includeInfo = parseFlag(input.info, "info");
    const includeRatings = parseFlag(input.ratings, "ratings");
    const includeSettings = parseFlag(input.settings, "settings");
    const includePrompts = parseFlag(input.prompts, "prompts");
    const rating = parseRatings(input.rating);
    const archived = parseArchived(input.archived);
    const search = parseText(input.search, "search");
    const ref = parseText(input.ref, "ref");
    let completionId: string | undefined;
    if (input.completionId !== undefined && input.completionId !== null && input.completionId !== "") {
      if (typeof input.completionId !== "string") {
        throw new PromptStudioValidationError("completionId must be a string");
      }
      completionId = input.completionId;
    }
    return {
      format,
      applyFilters,
      includeInfo,
      includeRatings,
      includeSettings,
      includePrompts,
      filters: {
        ...(rating.length ? { rating } : {}),
        ...(search !== undefined ? { search } : {}),
        ...(ref !== undefined ? { ref } : {}),
        ...(archived ? { archived } : {}),
      },
      ...(completionId !== undefined ? { completionId } : {}),
    };
  }

  /** Table of the selected completions with the columns the include flags ask for. */
  private completionTableRows(
    rows: readonly PromptStudioCompletion[],
    query: PromptStudioCompletionsExportQuery
  ): PromptStudioSpreadsheetRow[] {
    const columns: string[] = [];
    if (query.includeInfo) {
      columns.push(
        "id",
        "createdAt",
        "model",
        "provider",
        "durationMs",
        "inputTokens",
        "outputTokens",
        "cost",
        "currency"
      );
    }
    if (query.includeRatings) columns.push("rating");
    if (query.includeSettings) columns.push("params");
    if (query.includePrompts) columns.push("system", "user");
    columns.push("output");
    const table: PromptStudioSpreadsheetRow[] = [columns];
    for (const row of rows) {
      const values: Record<string, string | number> = {
        id: row.id,
        createdAt: row.createdAt,
        model: row.model,
        provider: row.provider,
        durationMs: typeof row.durationMs === "number" ? row.durationMs : "",
        inputTokens:
          typeof row.usage?.inputTokens === "number" ? row.usage.inputTokens : "",
        outputTokens:
          typeof row.usage?.outputTokens === "number" ? row.usage.outputTokens : "",
        cost:
          row.priceKnown === true && typeof row.cost === "number" && Number.isFinite(row.cost)
            ? row.cost
            : "",
        currency: row.currency ?? "",
        rating: row.rating ?? "",
        params: JSON.stringify(row.params ?? {}),
        system: (row.sent ?? []).find((message) => message.role === "system")?.text ?? "",
        user: (row.sent ?? []).find((message) => message.role === "user")?.text ?? "",
        output: row.output ?? "",
      };
      table.push(columns.map((column) => values[column] ?? ""));
    }
    return table;
  }

  // ----------------------------------------------------------- project export

  /**
   * @description Export one project as a Prompt Studio project file
   * @summary JSON `{ format: "prompt-studio", version: 1, variables, datasets, prompts }` with
   * every dataset (items and versions) and every prompt (blocks, variants, versions, texts,
   * evaluators); completions join only when `completions=1`. No cost row, API key, token or
   * provider address is ever written. `404` for an unknown project, `413` when the file would
   * pass 20 MB or for a bad `completions` value `400`.
   * @param {string} projectId - the core project id.
   * @param {unknown} completionsValue - `completions` query value.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PromptStudioExportFile>} the project file.
   */
  async projectExport(
    projectId: string,
    completionsValue: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioExportFile> {
    await this.logCtx(args, "projectExport", true);
    const withCompletions = parseFlag(completionsValue, "completions");
    const studio = this.studio();
    await studio.ensureProject(projectId);
    let projectName = projectId;
    try {
      const project = await Service.get<any>("harness-projects").get(projectId);
      if (typeof project?.name === "string" && project.name.length) projectName = project.name;
    } catch {
      // The project was checked above; its id names the file when the read fails.
    }
    const allVersions = await studio.select<PromptStudioVersion>(PromptStudioVersion);
    const items = await studio.select<PromptStudioItem>(PromptStudioItem);
    const datasetRows = (await studio.select<PromptStudioDataset>(PromptStudioDataset))
      .filter((dataset) => dataset.projectId === projectId)
      .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
    const datasets: PromptStudioFileDataset[] = datasetRows.map((dataset) => ({
      id: dataset.id,
      name: dataset.name,
      prefix: dataset.prefix ?? "",
      suffix: dataset.suffix ?? "",
      ...(typeof dataset.createdAt === "number" ? { createdAt: dataset.createdAt } : {}),
      ...(typeof dataset.updatedAt === "number" ? { updatedAt: dataset.updatedAt } : {}),
      items: items
        .filter((item) => item.datasetId === dataset.id)
        .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
        .map((item) => ({
          id: item.id,
          ...(item.name !== undefined ? { name: item.name } : {}),
          order: item.order,
          ...(typeof item.createdAt === "number" ? { createdAt: item.createdAt } : {}),
          ...(typeof item.updatedAt === "number" ? { updatedAt: item.updatedAt } : {}),
          versions: versionRowsOf(allVersions, item.id),
        })),
    }));
    const promptRows = (await studio.select<PromptStudioPrompt>(PromptStudioPrompt))
      .filter((prompt) => prompt.projectId === projectId)
      .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
    const prompts: PromptStudioFilePrompt[] = [];
    for (const prompt of promptRows) {
      const texts = await this.promptTexts(studio, prompt);
      const evaluators = await this.promptEvaluators(studio, prompt, allVersions);
      prompts.push({
        id: prompt.id,
        name: prompt.name,
        ...(prompt.notes !== undefined ? { notes: prompt.notes } : {}),
        ...(prompt.provider !== undefined ? { provider: prompt.provider } : {}),
        ...(prompt.model !== undefined ? { model: prompt.model } : {}),
        params: cloneJson(prompt.params ?? {}),
        variables: cloneJson(prompt.variables ?? {}),
        messages: withLiveItems(cloneJson(prompt.messages ?? []), datasets),
        texts: texts.texts,
        versions: texts.versions,
        variantVersions: texts.variantVersions,
        ...(typeof prompt.createdAt === "number" ? { createdAt: prompt.createdAt } : {}),
        ...(typeof prompt.updatedAt === "number" ? { updatedAt: prompt.updatedAt } : {}),
        evaluators,
      });
    }
    const file: PromptStudioProjectFile = {
      format: PROMPT_STUDIO_FILE_FORMAT,
      version: PROMPT_STUDIO_FILE_VERSION,
      variables: cloneJson((await studio.projectVariables(projectId)) ?? {}),
      datasets,
      prompts,
    };
    if (withCompletions) {
      const promptIds = new Set(promptRows.map((prompt) => prompt.id));
      const completions = (await studio.allCompletions())
        .filter((row) => row.projectId === projectId && promptIds.has(row.promptId))
        .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
      file.completions = completions.map((row) => {
        const view = studio.completionView(row);
        const { projectId, ...rest } = view;
        void projectId;
        return rest;
      });
    }
    const bytes = Buffer.from(JSON.stringify(file), "utf8");
    if (bytes.byteLength > PROMPT_STUDIO_FILE_MAX_BYTES) {
      throw new PromptStudioTooLargeError(
        "The project file would be larger than 20 MB; export without completions or remove data."
      );
    }
    const filename = promptStudioExportFileName(projectName, "", "json", new Date());
    return { filename, contentType: JSON_TYPE, bytes };
  }

  // ----------------------------------------------------------- project import

  /**
   * @description Import a Prompt Studio project file or a Promptmetheus Forge export into an open project
   * @summary The whole file is validated before anything is written (`400` for a body that is
   * not a JSON object, `413` over 20 MB, `422` for another format or version or one invalid
   * record, `404` for an unknown project). A Forge export (`isForgeExport`) is first converted to
   * the project file shape by `convertForgeProject`, which reports what Prompt Studio cannot
   * hold in `notices`, and then follows the same validation and write. Every dataset, item,
   * prompt, block, variant, version, evaluator and completion is written under new ids. A
   * project variable already stored with another value is kept and its name returned in
   * `keptVariables`; with the same value it is not listed. An external evaluator is stored with
   * `enabled: false` and its URL in its config; an imported code evaluator is stored with
   * `enabled: false` too and its name is returned in `codeEvaluatorsOff`, so the screen tells
   * the person to review its code before turning it on. Completions keep their frozen fields and
   * create no cost row.
   * @param {string} projectId - the core project id.
   * @param {unknown} body - the parsed project file.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PromptStudioImportResult>} counts of written records and kept variable names.
   */
  async importProject(
    projectId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioImportResult> {
    await this.logCtx(args, "importProject", true);
    const source = this.jsonBody(body);
    let serialized: string;
    try {
      serialized = JSON.stringify(source);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new PromptStudioUnprocessableError("The project file is nested too deeply");
      }
      throw error;
    }
    if (Buffer.byteLength(serialized, "utf8") > PROMPT_STUDIO_FILE_MAX_BYTES) {
      throw new PromptStudioTooLargeError("The project file must be at most 20 MB");
    }
    const studio = this.studio();
    await studio.ensureProject(projectId, ...args);
    let notices: PromptStudioImportResult["notices"];
    let nativeSource = source;
    if (isForgeExport(source)) {
      const converted = convertForgeProject(source);
      nativeSource = converted.file as unknown as Record<string, unknown>;
      if (converted.notices.length) notices = converted.notices;
    }
    const file = validateProjectFile(nativeSource);
    const result = await studio.withProjectQueue(projectId, () =>
      this.writeImportedFile(studio, projectId, file)
    );
    return notices ? { ...result, notices } : result;
  }

  /** Write a validated project file into the project; runs inside the project queue and rolls back on failure. */
  private async writeImportedFile(
    studio: PromptStudioService,
    projectId: string,
    file: PromptStudioProjectFile
  ): Promise<PromptStudioImportResult> {
    const now = Date.now();
    const existing = await studio.readRow<PromptStudioProject>(PromptStudioProject, projectId);
    const written: Array<{ model: any; id: string }> = [];
    try {
      return await this.writeImportedRecords(studio, projectId, file, now, written);
    } catch (error) {
      await this.rollbackImported(
        studio,
        projectId,
        written,
        existing,
        existing?.variables ? cloneJson(existing.variables) : undefined,
        now
      );
      throw error;
    }
  }

  /** Delete every row a failed import wrote and restore the project variables it changed. */
  private async rollbackImported(
    studio: PromptStudioService,
    projectId: string,
    written: ReadonlyArray<{ model: any; id: string }>,
    existing: PromptStudioProject | undefined,
    previousVariables: Record<string, string> | undefined,
    now: number
  ): Promise<void> {
    for (const entry of [...written].reverse()) {
      try {
        await studio.deleteRow(entry.model, entry.id);
      } catch {
        // Best effort: the original error is what the caller sees.
      }
    }
    try {
      if (existing) {
        await this.writeProjectVariables(studio, projectId, previousVariables ?? {}, now);
      } else {
        await studio.deleteRow(PromptStudioProject, projectId);
      }
    } catch {
      // Best effort: the original error is what the caller sees.
    }
  }

  /** Write the validated records under new ids; every created row is recorded in `written` for rollback. */
  private async writeImportedRecords(
    studio: PromptStudioService,
    projectId: string,
    file: PromptStudioProjectFile,
    now: number,
    written: Array<{ model: any; id: string }>
  ): Promise<PromptStudioImportResult> {
    const storedVariables = await studio.projectVariables(projectId);
    const nextVariables: Record<string, string> = cloneJson(storedVariables ?? {});
    const keptVariables: string[] = [];
    let addedVariables = 0;
    for (const [name, value] of Object.entries(file.variables)) {
      if (Object.prototype.hasOwnProperty.call(storedVariables, name)) {
        if (storedVariables[name] !== value) keptVariables.push(name);
        continue;
      }
      setOwnProperty(nextVariables, name, value);
      addedVariables += 1;
    }
    if (addedVariables > 0) await this.writeProjectVariables(studio, projectId, nextVariables, now);

    const datasetMap = new Map<string, string>();
    const itemMap = new Map<string, string>();
    const versionMap = new Map<string, string>();
    let items = 0;
    for (const dataset of file.datasets) {
      const datasetId = `dataset-${randomUUID()}`;
      datasetMap.set(dataset.id, datasetId);
      await studio.repo(PromptStudioDataset).create(
        new PromptStudioDataset({
          id: datasetId,
          projectId,
          name: dataset.name,
          prefix: dataset.prefix ?? "",
          suffix: dataset.suffix ?? "",
          createdAt: dataset.createdAt ?? now,
          updatedAt: dataset.updatedAt ?? now,
        })
      );
      written.push({ model: PromptStudioDataset, id: datasetId });
      for (const item of dataset.items) {
        const itemId = `item-${randomUUID()}`;
        itemMap.set(item.id, itemId);
        await studio.repo(PromptStudioItem).create(
          new PromptStudioItem({
            id: itemId,
            datasetId,
            ...(item.name !== undefined ? { name: item.name } : {}),
            order: item.order,
            createdAt: item.createdAt ?? now,
            updatedAt: item.updatedAt ?? now,
          })
        );
        written.push({ model: PromptStudioItem, id: itemId });
        const versions = item.versions.length ? item.versions : [{ number: 1, body: "" }];
        for (const version of versions) {
          await this.writeVersionRow(studio, itemId, version, now, versionMap, written);
        }
        items += 1;
      }
    }

    const promptMap = new Map<string, string>();
    const variantMap = new Map<string, string>();
    const blockMap = new Map<string, string>();
    const evaluatorMap = new Map<string, string>();
    const codeEvaluatorsOff: string[] = [];
    let evaluators = 0;
    for (const prompt of file.prompts) {
      const promptId = `prompt-${randomUUID()}`;
      promptMap.set(prompt.id, promptId);
      const messages = (prompt.messages ?? []).map((message) => ({
        role: message.role,
        blocks: (message.blocks ?? []).map((block) => {
          const blockId = `block-${randomUUID()}`;
          blockMap.set(block.id, blockId);
          const localVariants = new Map<string, string>();
          const variants = (block.variants ?? []).map((variant) => {
            const id = `var-${randomUUID()}`;
            variantMap.set(variant.id, id);
            localVariants.set(variant.id, id);
            return { id, ...(variant.name !== undefined ? { name: variant.name } : {}) };
          });
          const activeId =
            block.kind === "data"
              ? itemMap.get(block.activeId) ?? "item-unset"
              : localVariants.get(block.activeId) ?? variants[0]?.id ?? block.activeId;
          return {
            id: blockId,
            ...(block.name !== undefined ? { name: block.name } : {}),
            kind: block.kind,
            ...(block.kind === "data" && block.datasetId !== undefined
              ? { datasetId: datasetMap.get(block.datasetId) as string }
              : {}),
            muted: block.muted,
            activeId,
            variants,
          };
        }),
      }));
      for (const variant of textVariantIds(prompt.messages ?? [])) {
        const newVariantId = variantMap.get(variant);
        if (!newVariantId) continue;
        const rows = prompt.variantVersions?.[variant];
        const versions =
          rows && rows.length
            ? rows
            : [
                {
                  number: prompt.versions?.[variant] ?? 1,
                  body: prompt.texts?.[variant] ?? "",
                },
              ];
        for (const version of versions) {
          await this.writeVersionRow(studio, newVariantId, version, now, versionMap, written);
        }
      }
      await studio.repo(PromptStudioPrompt).create(
        new PromptStudioPrompt({
          id: promptId,
          projectId,
          name: prompt.name,
          ...(prompt.notes !== undefined ? { notes: prompt.notes } : {}),
          revision: 1,
          ...(prompt.provider !== undefined ? { provider: prompt.provider } : {}),
          ...(prompt.model !== undefined ? { model: prompt.model } : {}),
          params: cloneJson(prompt.params ?? {}),
          variables: cloneJson(prompt.variables ?? {}),
          messages,
          createdAt: prompt.createdAt ?? now,
          updatedAt: prompt.updatedAt ?? now,
        })
      );
      written.push({ model: PromptStudioPrompt, id: promptId });
      let order = 0;
      for (const evaluator of prompt.evaluators ?? []) {
        const evaluatorId = `evaluator-${randomUUID()}`;
        evaluatorMap.set(evaluator.id, evaluatorId);
        const enabled =
          evaluator.kind === "external" || evaluator.kind === "code"
            ? false
            : evaluator.enabled !== false;
        if (evaluator.kind === "code") codeEvaluatorsOff.push(evaluator.name);
        await studio.repo(PromptStudioEvaluator).create(
          new PromptStudioEvaluator({
            id: evaluatorId,
            promptId,
            name: evaluator.name,
            description: evaluator.description ?? "",
            kind: evaluator.kind,
            enabled,
            order: evaluator.order ?? order,
            createdAt: evaluator.createdAt ?? now,
            updatedAt: evaluator.updatedAt ?? now,
          })
        );
        written.push({ model: PromptStudioEvaluator, id: evaluatorId });
        const versions =
          evaluator.versions && evaluator.versions.length
            ? evaluator.versions
            : [{ number: 1, body: JSON.stringify(evaluator.config ?? {}) }];
        for (const version of versions) {
          await this.writeVersionRow(studio, evaluatorId, version, now, versionMap, written);
        }
        evaluators += 1;
        order += 1;
      }
    }

    const batchMap = new Map<string, string>();
    const orphanVersions = new Map<string, string>();
    const remapVersion = (id: string): string => {
      if (!id) return id;
      if (versionMap.has(id)) return versionMap.get(id)!;
      let next = orphanVersions.get(id);
      if (!next) {
        next = `version-${randomUUID()}`;
        orphanVersions.set(id, next);
      }
      return next;
    };
    const remapRef = (id: string): string =>
      variantMap.get(id) ?? itemMap.get(id) ?? versionMap.get(id) ?? orphanVersions.get(id) ?? id;
    let completions = 0;
    for (const completion of file.completions ?? []) {
      const id = `completion-${randomUUID()}`;
      const promptId = promptMap.get(completion.promptId) ?? completion.promptId;
      let batchId: string | undefined;
      if (completion.batchId !== undefined) {
        let mapped = batchMap.get(completion.batchId);
        if (!mapped) {
          mapped = `batch-${randomUUID()}`;
          batchMap.set(completion.batchId, mapped);
        }
        batchId = mapped;
      }
      const fragments = (completion.fragments ?? []).map((fragment) => ({
        ...cloneJson(fragment),
        ...(blockMap.has(fragment.blockId) ? { blockId: blockMap.get(fragment.blockId)! } : {}),
        ...(variantMap.has(fragment.refId) || itemMap.has(fragment.refId)
          ? { refId: remapRef(fragment.refId) }
          : {}),
        ...(fragment.versionId ? { versionId: remapVersion(fragment.versionId) } : {}),
      }));
      const refs =
        typeof completion.refs === "string" && completion.refs.length
          ? completion.refs
              .split("|")
              .filter((segment) => segment.length)
              .map((segment) => remapRef(segment))
              .join("|")
          : completion.refs;
      const evaluations = (completion.evaluations ?? []).map((state) => ({
        ...cloneJson(state),
        ...(evaluatorMap.has(state.evaluatorId)
          ? { evaluatorId: evaluatorMap.get(state.evaluatorId)! }
          : {}),
        ...(state.versionId ? { versionId: remapVersion(state.versionId) } : {}),
      }));
      await studio.repo(PromptStudioCompletion).create(
        new PromptStudioCompletion({
          id,
          projectId,
          promptId,
          ...(batchId !== undefined ? { batchId } : {}),
          status: completion.status,
          provider: completion.provider,
          model: completion.model,
          ...(completion.answeredModel !== undefined
            ? { answeredModel: completion.answeredModel }
            : {}),
          params: cloneJson(completion.params ?? {}),
          sent: cloneJson(completion.sent ?? []),
          hash: completion.hash,
          fragments,
          variables: cloneJson(completion.variables ?? []),
          refs,
          ...(completion.output !== undefined ? { output: completion.output } : {}),
          ...(completion.error !== undefined ? { error: completion.error } : {}),
          ...(completion.usage !== undefined ? { usage: cloneJson(completion.usage) } : {}),
          ...(completion.cost !== undefined ? { cost: completion.cost } : {}),
          ...(completion.currency !== undefined ? { currency: completion.currency } : {}),
          priceKnown: completion.priceKnown === true,
          ...(completion.startedAt !== undefined ? { startedAt: completion.startedAt } : {}),
          ...(completion.durationMs !== undefined ? { durationMs: completion.durationMs } : {}),
          ...(completion.rating !== undefined ? { rating: completion.rating } : {}),
          ...(completion.archivedAt !== undefined ? { archivedAt: completion.archivedAt } : {}),
          evaluations,
          createdAt: completion.createdAt,
          updatedAt: completion.updatedAt,
        })
      );
      written.push({ model: PromptStudioCompletion, id });
      completions += 1;
    }

    return {
      prompts: file.prompts.length,
      datasets: file.datasets.length,
      items,
      variables: addedVariables,
      evaluators,
      codeEvaluatorsOff,
      completions,
      keptVariables,
    };
  }

  /** Create one version row under a new id and remember the mapping when the file carried its id. */
  private async writeVersionRow(
    studio: PromptStudioService,
    ownerId: string,
    version: PromptStudioFileVersion,
    now: number,
    map: Map<string, string>,
    written: Array<{ model: any; id: string }>
  ): Promise<PromptStudioVersion> {
    const id = `version-${randomUUID()}`;
    if (version.id) map.set(version.id, id);
    const created = await studio.repo(PromptStudioVersion).create(
      new PromptStudioVersion({
        id,
        ownerId,
        number: version.number,
        body: version.body ?? "",
        ...(version.usedAt !== undefined ? { usedAt: version.usedAt } : {}),
        createdAt: version.createdAt ?? now,
        updatedAt: version.updatedAt ?? now,
      })
    );
    written.push({ model: PromptStudioVersion, id });
    return created;
  }

  /** Store the variables row of one project; runs inside the project queue. */
  private async writeProjectVariables(
    studio: PromptStudioService,
    projectId: string,
    variables: Record<string, string>,
    now: number
  ): Promise<void> {
    const current = await studio.readRow<PromptStudioProject>(PromptStudioProject, projectId);
    const row = new PromptStudioProject({
      id: projectId,
      variables: cloneJson(variables ?? {}),
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    });
    if (current) await studio.repo(PromptStudioProject).update(row);
    else await studio.repo(PromptStudioProject).create(row);
  }
}

