import "reflect-metadata";
import { createHash } from "node:crypto";
import { lstat, mkdir, realpath, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  assertInsideWorkspace,
  CustomCommandFailure,
  MAX_COMMAND_BYTES,
  originOfPath,
  readCommandFile,
  walkCommandDir,
  writeAtomic,
} from "../../core/commands/commandFiles";
import {
  importCommands,
  scanCommandImports,
} from "../../core/commands/CustomCommandImporter";
import {
  BUILTIN_COMMAND_DEFINITION_IDS,
  parseCommand,
} from "../../../shared/commands";
import {
  expandCustomCommandPrompt,
  parseCommandFile,
  serializeCommandFile,
  validateName,
} from "../../../shared/commands/custom";
import type {
  CustomCommandCreate,
  CustomCommandDetail,
  CustomCommandDiagnostic,
  CustomCommandExpansion,
  CustomCommandHarness,
  CustomCommandHarnessScan,
  CustomCommandImportMode,
  CustomCommandImportResult,
  CustomCommandList,
  CustomCommandProject,
  CustomCommandRow,
  CustomCommandScope,
  CustomCommandUpdate,
} from "../../../shared/commands/custom";
import type { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import { CustomCommandRecord } from "../models/CustomCommandRecord";

/**
 * @description Collaborators of {@link CustomCommandService}
 * @interface CustomCommandDependencies
 * @category Server
 */
export interface CustomCommandDependencies {
  /** Contributed commands, which keep their names over command files. */
  readonly contributions?: ContributionRegistry;
  /** Global command folder. */
  readonly commandsDir: string;
  /** The user's home, where the importable harness folders live. */
  readonly home: string;
  readonly workspaces?: {
    list(): Promise<
      ReadonlyArray<{
        workspaceId: string;
        title: string;
        path: string;
        sessionIds: readonly string[];
      }>
    >;
  };
  readonly sessions?: {
    sendMessage(sessionId: string, content: string): Promise<unknown>;
  };
  /** Told after every change, so open command menus reload. */
  readonly changed?: () => void;
}

/** The folder of one scope. */
interface CommandFolder {
  readonly scope: CustomCommandScope;
  readonly dir: string;
  readonly workspaceId?: string;
  readonly root?: string;
}

/** One usable file of a folder. */
interface CommandEntry {
  readonly row: CustomCommandRow;
  readonly path: string;
  readonly content: string;
}

const BUILTINS: ReadonlySet<string> = new Set(
  Object.keys(BUILTIN_COMMAND_DEFINITION_IDS)
);
const COMMAND_ID = /^(?:global|project:(.+)):([^:]+)$/;

function hashOf(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function idOf(folder: CommandFolder, name: string): string {
  return folder.workspaceId
    ? `project:${folder.workspaceId}:${name}`
    : `global:${name}`;
}

/** Declared name of a `command` contribution, flat or under `data`. */
function contributedName(entry: unknown): string | undefined {
  const record = entry as { name?: string; data?: { name?: string } };
  return record.name ?? record.data?.name;
}

/** The serialized file, refused when too large to be read back. */
function commandContent(fields: Parameters<typeof serializeCommandFile>[0]): string {
  const content = serializeCommandFile(fields);
  if (Buffer.byteLength(content) > MAX_COMMAND_BYTES) {
    throw new CustomCommandFailure("tooLarge");
  }
  return content;
}

/**
 * @description Custom slash commands: files, their records and expansion
 * @summary Registered as `harness-custom-commands`. A command is a file of the
 * global folder or of `<workspace>/.harness/commands`; a
 * {@link CustomCommandRecord} holds its switch and origin. The same name in
 * both scopes gives two usable commands. Only a file the harness created is
 * edited or deleted.
 * @class CustomCommandService
 * @extends Service
 * @category Server
 */
@service("harness-custom-commands")
export class CustomCommandService extends Service {
  private persistence?: ModelService<CustomCommandRecord>;
  private deps!: CustomCommandDependencies;

  constructor() {
    super();
  }

  /**
   * @description Set the folders and collaborators of this boot
   * @param {CustomCommandDependencies} deps - collaborators.
   * @return {this} the service.
   */
  configure(deps: CustomCommandDependencies): this {
    this.deps = deps;
    return this;
  }

  /**
   * @description Workspaces offered as project scope
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandProject[]>} id, name and root of each.
   */
  async projects(
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandProject[]> {
    await this.logCtx(args, "projects", true);
    const workspaces = (await this.deps.workspaces?.list()) ?? [];
    return workspaces.map((entry) => ({
      id: entry.workspaceId,
      name: entry.title,
      root: entry.path,
    }));
  }

  /**
   * @description Rows of one scope
   * @param {CustomCommandScope} scope - global or project.
   * @param {string} [project] - workspace id of the project scope.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandList>} the rows and the files left out.
   * @throws {CustomCommandFailure} `unknownProject` or `scopeRequired`.
   */
  async list(
    scope: CustomCommandScope,
    project?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandList> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    if (scope === "project" && !project) {
      throw new CustomCommandFailure("scopeRequired");
    }
    const folder = await this.folder(
      scope === "project" ? project : undefined,
      ...args
    );
    const { entries, diagnostics } = await this.scanFolder(folder, ...args);
    await this.refreshHashes(entries, ...args);
    const taken = new Set(
      (this.deps.contributions?.contributionsOfKind("command") ?? []).map(
        contributedName
      )
    );
    log.debug(`Listed ${entries.size} command(s) of the ${scope} scope`);
    return {
      diagnostics,
      commands: [...entries.values()].map(({ row }) =>
        row.enabled && !row.reserved && taken.has(row.name)
          ? {
              ...row,
              registrationError: {
                code: "registrationFailed",
                params: { name: `/${row.name}` },
              },
            }
          : row
      ),
    };
  }

  /**
   * @description Commands a conversation can run
   * @summary The switched-on global ones and those of its own workspace, the
   * project one first when both carry a name.
   * @param {string} [sessionId] - conversation, when one exists.
   * @param {string} [workspaceId] - workspace used when the session is in none.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandRow[]>} the rows.
   */
  async available(
    sessionId?: string,
    workspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandRow[]> {
    await this.logCtx(args, "available", true);
    const own = (await this.workspaceOf(sessionId)) ?? workspaceId;
    return (await this.usable(own, ...args)).map((entry) => entry.row);
  }

  /**
   * @description One created command for the form
   * @param {string} id - command id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandDetail>} its fields.
   * @throws {CustomCommandFailure} `notFound` or `readOnly`.
   */
  async get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandDetail> {
    await this.logCtx(args, "get", true);
    const { row, content } = await this.created(id, ...args);
    const parsed = parseCommandFile(content);
    return {
      id: row.id,
      name: row.name,
      scope: row.scope,
      description: parsed.description,
      argumentHint: row.argumentHint,
      prompt: parsed.body,
    };
  }

  /**
   * @description Write a new command file and remember that it is ours
   * @param {CustomCommandCreate} input - scope, name and texts.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<{ id: string }>} the new command.
   * @throws {CustomCommandFailure} `emptyPrompt`, `invalidName`, `tooLarge`,
   * `scopeRequired`, `unknownProject`, `nameTaken` or `pathOutsideAllowed`. A
   * failed create leaves no file behind.
   */
  async create(
    input: CustomCommandCreate,
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string }> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    if (typeof input?.prompt !== "string" || !input.prompt.trim()) {
      throw new CustomCommandFailure("emptyPrompt");
    }
    const name = validateName(String(input.name ?? ""));
    if (!name) throw new CustomCommandFailure("invalidName");
    if (input.scope !== "global" && input.scope !== "project") {
      throw new CustomCommandFailure("badRequest");
    }
    const project = input.scope === "project" ? input.project : undefined;
    if (input.scope === "project" && !project) {
      throw new CustomCommandFailure("scopeRequired");
    }
    const content = commandContent({
      description: String(input.description ?? ""),
      argumentHint: String(input.argumentHint ?? ""),
      body: input.prompt,
    });
    const folder = await this.folder(project, ...args);
    if (folder.root) await assertInsideWorkspace(folder.root, folder.dir);
    const { entries } = await this.scanFolder(folder, ...args);
    const path = join(folder.dir, `${name}.md`);
    if (entries.has(name) || (await lstat(path).catch(() => undefined))) {
      throw new CustomCommandFailure("nameTaken", { name: `/${name}` });
    }
    await mkdir(folder.dir, { recursive: true });
    // `wx`: a file that appeared meanwhile is never overwritten
    await writeFile(path, content, { flag: "wx" });
    const id = idOf(folder, name);
    try {
      await this.save(
        { id, folder, name, origin: "created", path, content, enabled: true },
        ...args
      );
    } catch (error: unknown) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
    this.deps.changed?.();
    log.info("Created command", { id });
    return { id };
  }

  /**
   * @description Rewrite a created command, keeping its other frontmatter keys
   * @param {CustomCommandUpdate} input - id and changed fields.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @throws {CustomCommandFailure} `notFound`, `readOnly`, `emptyPrompt`,
   * `tooLarge` or `pathOutsideAllowed`.
   */
  async update(
    input: CustomCommandUpdate,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    const { row, path, content, folder } = await this.unchanged(
      input?.id,
      ...args
    );
    const parsed = parseCommandFile(content);
    const body = String(input.prompt ?? parsed.body);
    if (!body.trim()) throw new CustomCommandFailure("emptyPrompt");
    const next = commandContent({
      description: String(
        input.description ?? parsed.frontmatter["description"] ?? ""
      ),
      argumentHint: String(input.argumentHint ?? row.argumentHint),
      extra: Object.fromEntries(
        Object.entries(parsed.frontmatter).filter(
          ([key]) => !["description", "argument-hint"].includes(key)
        )
      ),
      body,
    });
    await writeAtomic(path, next);
    await this.save(
      {
        id: row.id,
        folder,
        name: row.name,
        origin: "created",
        path,
        content: next,
        enabled: row.enabled,
      },
      ...args
    );
    this.deps.changed?.();
    log.info("Updated command", { id: row.id });
  }

  /**
   * @description Delete a created command: its file and its record
   * @param {string} id - command id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @throws {CustomCommandFailure} `notFound`, `readOnly` or `pathOutsideAllowed`.
   */
  async delete(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "delete", true)).for(this.delete);
    const { path } = await this.unchanged(id, ...args);
    await unlink(path);
    await this.repo().delete(id, ...(args as []));
    this.deps.changed?.();
    log.info("Deleted command", { id });
  }

  /**
   * @description Switch one command on or off; the file is not touched
   * @param {{ id: string, enabled: boolean }} input - command and new state.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @throws {CustomCommandFailure} `notFound` or `unknownProject`.
   */
  async toggle(
    input: { id: string; enabled: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "toggle", true)).for(this.toggle);
    const { row, path, content, folder } = await this.find(input?.id, ...args);
    // a switch neither marks a file as imported nor accepts an outside edit
    const record = (await this.records(...args)).get(row.id);
    await this.save(
      {
        id: row.id,
        folder,
        name: row.name,
        origin: record?.origin ?? "file",
        path,
        content,
        contentHash: record?.contentHash,
        enabled: input.enabled === true,
      },
      ...args
    );
    this.deps.changed?.();
    log.info("Switched command", { id: row.id, enabled: input.enabled });
  }

  /**
   * @description Scan the other harnesses' user command folders
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandHarnessScan[]>} one entry per harness.
   */
  async scan(
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandHarnessScan[]> {
    const { log } = (await this.logCtx(args, "scan", true)).for(this.scan);
    return scanCommandImports(await this.importTarget(...args), log);
  }

  /**
   * @description Import the selected files into the global folder
   * @param {{ paths: string[], mode?: CustomCommandImportMode }} input - selections.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandImportResult[]>} one result per selection.
   */
  async import(
    input: {
      paths: readonly string[];
      mode?: CustomCommandImportMode;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandImportResult[]> {
    const { log } = (await this.logCtx(args, "import", true)).for(this.import);
    const results = await importCommands(
      { ...(await this.importTarget(...args)), ...input },
      log
    );
    const folder = await this.folder(undefined, ...args);
    const { entries } = await this.scanFolder(folder, ...args);
    for (const result of results) {
      const entry =
        result.status === "imported" ? entries.get(result.name) : undefined;
      if (!entry) continue;
      await this.save(
        {
          id: entry.row.id,
          folder,
          name: result.name,
          origin: input.mode === "symlink" ? "symlink" : "copy",
          path: entry.path,
          content: entry.content,
          enabled: entry.row.enabled,
        },
        ...args
      );
    }
    this.deps.changed?.();
    log.info("Imported commands", { selected: results.length });
    return results;
  }

  /**
   * @description Build the model-visible prompt of a typed command line
   * @summary With `commandId` the chosen command runs, provided it belongs to
   * the session's workspace or is global. Without it the project command of the
   * name runs before the global one.
   * @param {string} sessionId - session the line was typed in.
   * @param {string} line - `/name args`.
   * @param {string} [commandId] - command chosen in the menu.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CustomCommandExpansion>} the command name and the prompt.
   * @throws {CustomCommandFailure} `notFound`, `projectScopeMismatch` or `badRequest`.
   */
  async expand(
    sessionId: string,
    line: string,
    commandId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CustomCommandExpansion> {
    await this.logCtx(args, "expand", true);
    const parsed = typeof line === "string" ? parseCommand(line) : undefined;
    if (!parsed || !sessionId) throw new CustomCommandFailure("badRequest");
    const own = await this.workspaceOf(sessionId);
    const mismatch = () =>
      new CustomCommandFailure("projectScopeMismatch", {
        name: `/${parsed.name}`,
      });
    if (commandId) {
      const id = COMMAND_ID.exec(commandId);
      if (!id || id[2] !== parsed.name) {
        throw new CustomCommandFailure("badRequest");
      }
      if (id[1] && id[1] !== own) throw mismatch();
    }
    const entry = (await this.usable(own, ...args)).find((candidate) =>
      commandId
        ? candidate.row.id === commandId
        : candidate.row.name === parsed.name
    );
    if (!entry) {
      for (const other of await this.projects(...args)) {
        if (other.id === own) continue;
        const { entries } = await this.scanFolder(
          await this.folder(other.id, ...args),
          ...args
        );
        if (entries.has(parsed.name)) throw mismatch();
      }
      throw new CustomCommandFailure("notFound");
    }
    const file = parseCommandFile(entry.content);
    return {
      name: entry.row.name,
      prompt: expandCustomCommandPrompt({
        name: entry.row.name,
        scope: entry.row.scope,
        origin: entry.row.harness ?? entry.row.origin,
        body: file.body,
        skills: file.frontmatter["skills"],
        args: parsed.rawInput,
      }),
    };
  }

  /**
   * @description Expand a chosen command and send it as the session's message
   * @param {string} sessionId - session the line was typed in.
   * @param {string} line - `/name args`.
   * @param {string} commandId - command that runs.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @throws {CustomCommandFailure} what {@link CustomCommandService.expand}
   * throws, or `operationFailed` without a session service.
   */
  async send(
    sessionId: string,
    line: string,
    commandId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.logCtx(args, "send", true);
    if (!this.deps.sessions) {
      throw new CustomCommandFailure("operationFailed");
    }
    const { prompt } = await this.expand(sessionId, line, commandId, ...args);
    await this.deps.sessions.sendMessage(sessionId, prompt);
  }

  private repo(): ModelService<CustomCommandRecord> {
    this.persistence ??= ModelService.forModel<
      CustomCommandRecord,
      ModelService<CustomCommandRecord>
    >(CustomCommandRecord);
    return this.persistence;
  }

  private async records(
    ...args: MaybeContextualArg<any>
  ): Promise<Map<string, CustomCommandRecord>> {
    const rows = (await this.repo()
      .select()
      .execute(...args)) as CustomCommandRecord[];
    return new Map(rows.map((row) => [row.id, row]));
  }

  private async save(
    input: {
      id: string;
      folder: CommandFolder;
      name: string;
      origin: CustomCommandRecord["origin"];
      path: string;
      content: string;
      /** Kept instead of the hash of `content`. */
      contentHash?: string;
      enabled: boolean;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const existing = (await this.records(...args)).get(input.id);
    const now = Date.now();
    const next = new CustomCommandRecord({
      id: input.id,
      scope: input.folder.scope,
      workspaceId: input.folder.workspaceId,
      name: input.name,
      origin: input.origin,
      path: input.path,
      contentHash: input.contentHash ?? hashOf(input.content),
      enabled: input.enabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    if (existing) await this.repo().update(next, ...args);
    else await this.repo().create(next, ...args);
  }

  private async folder(
    workspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandFolder> {
    if (!workspaceId) {
      return { scope: "global", dir: this.deps.commandsDir };
    }
    const project = (await this.projects(...args)).find(
      (entry) => entry.id === workspaceId
    );
    if (!project) throw new CustomCommandFailure("unknownProject");
    return {
      scope: "project",
      dir: join(project.root, ".harness", "commands"),
      root: project.root,
      workspaceId,
    };
  }

  private async workspaceOf(sessionId?: string): Promise<string | undefined> {
    if (!sessionId) return undefined;
    return (await this.deps.workspaces?.list())?.find((entry) =>
      entry.sessionIds.includes(sessionId)
    )?.workspaceId;
  }

  /**
   * One entry per name of a folder: the file the harness created, else the
   * first by path. Bad files and the other files of a name are diagnostics.
   */
  private async scanFolder(
    folder: CommandFolder,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    entries: Map<string, CommandEntry>;
    diagnostics: CustomCommandDiagnostic[];
  }> {
    const records = await this.records(...args);
    await this.forgetGone(folder, records, ...args);
    const entries = new Map<string, CommandEntry>();
    const diagnostics: CustomCommandDiagnostic[] = [];
    for (const file of await walkCommandDir(folder.dir)) {
      const left = (code: CustomCommandDiagnostic["code"]) =>
        diagnostics.push({ path: file.path, code });
      const name = validateName(basename(file.path, ".md"));
      if (!name) {
        left("invalidName");
        continue;
      }
      // a link committed in a project must not read outside the workspace
      let source = file.path;
      if (folder.root) {
        try {
          await assertInsideWorkspace(folder.root, file.path);
          source = await realpath(file.path);
        } catch {
          left("outsideWorkspace");
          continue;
        }
      }
      const content = await readCommandFile(source).catch(
        (error: unknown) => {
          left(
            (error as Error).name === "tooLarge" ? "tooLarge" : "unreadable"
          );
          return undefined;
        }
      );
      if (content === undefined) continue;
      const parsed = parseCommandFile(content);
      if (!parsed.description) {
        left("empty");
        continue;
      }
      const link = (await lstat(file.path)).isSymbolicLink();
      const record = records.get(idOf(folder, name));
      const created =
        !link && record?.origin === "created" && record.path === file.path;
      const imported = parsed.frontmatter["imported-from"];
      const harness = created
        ? undefined
        : link
          ? originOfPath(await realpath(file.path))
          : (imported as CustomCommandHarness | undefined);
      const entry: CommandEntry = {
        path: file.path,
        content,
        row: {
          id: idOf(folder, name),
          name,
          scope: folder.scope,
          origin: created
            ? "created"
            : link
              ? "symlink"
              : imported
                ? "copy"
                : "file",
          ...(harness ? { harness } : {}),
          description: parsed.description,
          argumentHint: parsed.frontmatter["argument-hint"] ?? "",
          enabled: record?.enabled ?? true,
          ...(file.group ? { group: file.group } : {}),
          ...(BUILTINS.has(name) ? { reserved: true } : {}),
        },
      };
      const earlier = entries.get(name);
      if (earlier && !created) {
        left("duplicate");
        continue;
      }
      if (earlier) {
        diagnostics.push({ path: earlier.path, code: "duplicate" });
      }
      entries.set(name, entry);
    }
    return { entries, diagnostics };
  }

  /**
   * Drop the records of this folder whose file is gone, so a file that appears
   * there later is not taken for ours. Only a missing file counts: an
   * unreadable or unmounted folder keeps its records.
   */
  private async forgetGone(
    folder: CommandFolder,
    records: Map<string, CustomCommandRecord>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    for (const [id, record] of records) {
      if (record.workspaceId !== folder.workspaceId) continue;
      const gone = await lstat(record.path).then(
        () => false,
        (error: NodeJS.ErrnoException) => error.code === "ENOENT"
      );
      if (!gone) continue;
      await this.repo().delete(id, ...(args as []));
      records.delete(id);
    }
  }

  /** A listing accepts what is on disk now as the content of its records. */
  private async refreshHashes(
    entries: Map<string, CommandEntry>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const records = await this.records(...args);
    for (const { row, content } of entries.values()) {
      const record = records.get(row.id);
      if (!record || record.contentHash === hashOf(content)) continue;
      await this.save(
        {
          id: record.id,
          folder: {
            scope: record.scope,
            dir: dirname(record.path),
            workspaceId: record.workspaceId,
          },
          name: record.name,
          origin: record.origin,
          path: record.path,
          content,
          enabled: record.enabled,
        },
        ...args
      );
    }
  }

  /** Runnable commands of the global scope and one workspace, project first. */
  private async usable(
    workspaceId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandEntry[]> {
    const own = workspaceId
      ? (await this.projects(...args)).find((entry) => entry.id === workspaceId)
      : undefined;
    const folders = [
      ...(own ? [await this.folder(own.id, ...args)] : []),
      await this.folder(undefined, ...args),
    ];
    const usable: CommandEntry[] = [];
    for (const folder of folders) {
      const { entries } = await this.scanFolder(folder, ...args);
      for (const entry of entries.values()) {
        if (entry.row.enabled && !entry.row.reserved) usable.push(entry);
      }
    }
    return usable;
  }

  private async find(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandEntry & { folder: CommandFolder }> {
    const match = typeof id === "string" ? COMMAND_ID.exec(id) : null;
    if (!match) throw new CustomCommandFailure("badRequest");
    const folder = await this.folder(match[1], ...args);
    const entry = (await this.scanFolder(folder, ...args)).entries.get(
      match[2]
    );
    if (!entry) throw new CustomCommandFailure("notFound");
    return { ...entry, folder };
  }

  /** A command the harness may edit or delete. */
  private async created(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandEntry & { folder: CommandFolder }> {
    const entry = await this.find(id, ...args);
    if (entry.row.origin !== "created") {
      throw new CustomCommandFailure("readOnly");
    }
    if (entry.folder.root) {
      await assertInsideWorkspace(entry.folder.root, entry.folder.dir);
    }
    return entry;
  }

  /** A created command whose file is still the one last written or listed. */
  private async unchanged(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandEntry & { folder: CommandFolder }> {
    const entry = await this.created(id, ...args);
    const record = (await this.records(...args)).get(id);
    if (record?.contentHash !== hashOf(entry.content)) {
      throw new CustomCommandFailure("changedOnDisk");
    }
    return entry;
  }

  /** Import folders, and the global targets our records say are imports. */
  private async importTarget(...args: MaybeContextualArg<any>) {
    // the scan forgets records of removed files first
    await this.scanFolder(await this.folder(undefined, ...args), ...args);
    const imported = [...(await this.records(...args)).values()].filter(
      (record) =>
        record.scope === "global" &&
        (record.origin === "copy" || record.origin === "symlink")
    );
    return {
      home: this.deps.home,
      targetDir: this.deps.commandsDir,
      imported: new Set(imported.map((record) => record.path)),
    };
  }
}
