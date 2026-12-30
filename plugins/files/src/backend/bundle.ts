import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { Logging } from "@decaf-ts/logging";
import { FilesEnvironment } from "../shared/config";
import type {
  FilesBundleContext,
  FilesHarnessBundle,
  MentionMessage,
} from "../shared/contracts";
import { rewriteRequestMentions } from "./mention";
import { FilesSettings } from "../shared/models/FilesSettings";
import { FilesController } from "./http/FilesController";
import { FilesExtrasController } from "./http/FilesExtrasController";
import { FilesPreviewController } from "./http/FilesPreviewController";
import "./services/FilePreviewService";
import { FilesQuotesController } from "./http/FilesQuotesController";
import { SessionQuotes } from "./models/SessionQuotes";
import { FileQuotesService } from "./services/FileQuotesService";
import { FilesSettingsController } from "./http/FilesSettingsController";
import { FilesWorkspaceController } from "./http/FilesWorkspaceController";
import { FileContentService } from "./services/FileContentService";
import { FileMutationService } from "./services/FileMutationService";
import { FileUploadService } from "./services/FileUploadService";
import { FilesExtrasService } from "./services/FilesExtrasService";
import { FileOpenService } from "./services/FileOpenService";
import { FileSearchService } from "./services/FileSearchService";
import { FileTreeService } from "./services/FileTreeService";
import { FileWatchService } from "./services/FileWatchService";
import { resolveSessionWorkspaceRoot } from "./workspace-root";
import { FilesExtraSource } from "./updates/FilesExtraSource";
import { FolderUpdateSource } from "./updates/FolderUpdateSource";
import { FilesSettingsService } from "./services/FilesSettingsService";

void FileContentService;
void FileMutationService;
void FileQuotesService;
void FileUploadService;
void FilesExtrasService;
void FileOpenService;
void FileSearchService;
void FileTreeService;
void FileWatchService;
void FilesSettingsService;

const log = Logging.for("HarnessFilesPlugin");

/**
 * @description Files harness bundle manifest entrypoint
 * @summary Registers the files plugin with the harness bundle context. It
 * always registers the persisted {@link FilesSettings} model, then, when
 * `files.mentions.enabled` is set, installs a `serial` handler on the
 * `agent/request` event that rewrites `@path` mentions into existence-only
 * workspace references using the live settings and the session's registered
 * workspace root (falling back to the configured workspace root); handler
 * failures are logged and leave the request untouched. When
 * `files.surface.enabled` is set and the context supports it, it also
 * contributes {@link FilesController}. Every registration is pushed through
 * `ctx.effect`, so disabling the plugin unwinds the whole contribution.
 * @const filesBundle
 * @type {FilesHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import filesBundle from "@decaf-ts/harness-files/bundle";
 *
 * console.log(filesBundle.name); // "files"
 * ```
 * @mermaid
 * %%{init: {'theme':'base','themeVariables':{'primaryColor':'#e3f2fd','primaryBorderColor':'#90caf9','primaryTextColor':'#1a237e','lineColor':'#78909c','secondaryColor':'#fce4ec','tertiaryColor':'#e8f5e9'}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant L as PluginLoaderService
 *   participant B as filesBundle
 *   participant C as FilesBundleContext
 *   participant S as FilesSettingsService
 *   L->>B: register(ctx)
 *   activate B
 *   B->>C: registerModel(FilesSettings)
 *   activate C
 *   C-->>B: disposer
 *   deactivate C
 *   opt files.mentions.enabled
 *     B->>C: bus.register("agent/request", "serial", handler)
 *     activate C
 *     C-->>B: disposer
 *     deactivate C
 *   end
 *   opt files.surface.enabled and registerController
 *     B->>C: registerController(FilesController)
 *     activate C
 *     C-->>B: disposer
 *     deactivate C
 *   end
 *   B->>S: (handler) get(context)
 *   deactivate B
 */
export const filesBundle: FilesHarnessBundle = {
  name: "files",
  async registerAlways(ctx: FilesBundleContext): Promise<void> {
    ctx.effect(ctx.registerModel(FilesSettings, { always: true }));
    if (ctx.registerController) {
      ctx.effect(
        ctx.registerController(FilesSettingsController, { always: true })
      );
    }
  },
  async register(ctx: FilesBundleContext): Promise<void> {
    const config = FilesEnvironment.files;
    const settings = Service.get<FilesSettingsService>(
      "harness-files-settings"
    );
    const search = Service.get<FileSearchService>("harness-files-search");
    const childEnvironment = ctx.commandEnvironment?.childEnvironment;
    search.configureEnvironment(
      typeof childEnvironment === "function"
        ? () => childEnvironment() as NodeJS.ProcessEnv
        : undefined
    );

    ctx.effect(ctx.registerModel(FilesSettings));
    // Binds the model to the adapter; its `@expose` keeps it off REST.
    ctx.effect(ctx.registerModel(SessionQuotes));

    if (config.mentions.enabled) {
      const handler = async (
        request: {
          messages?: MentionMessage[];
          signal?: AbortSignal;
          sessionId?: string;
        }
      ): Promise<unknown> => {
        if (!request || !Array.isArray(request.messages)) return request;
        let live: Awaited<ReturnType<typeof settings.get>>;
        try {
          live = await settings.get();
        } catch (error: unknown) {
          log.warn(
            `Skipping @path reference injection: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
          return request;
        }
        if (!live.enabled) return request;
        let session: any;
        if (
          typeof request.sessionId === "string" &&
          request.sessionId.length > 0
        ) {
          try {
            session = await ctx.sessions.getSession(
              request.sessionId,
              ctx.context
            );
          } catch (error: unknown) {
            if (
              error instanceof NotFoundError &&
              error.constructor?.name === "SessionNotFoundError"
            ) {
              log.warn(
                `Skipping @path reference injection: ${
                  error instanceof Error ? error.message : String(error)
                }`
              );
              return request;
            }
            throw error;
          }
        }
        try {
          const workspaceRoot = ctx.tools.settings().workspaceRoot;
          const workspace = await resolveSessionWorkspaceRoot(
            typeof workspaceRoot === "string" ? workspaceRoot : undefined,
            session
          );
          const signal = request.signal ?? new AbortController().signal;
          return await rewriteRequestMentions(
            {
              ...request,
              messages: request.messages,
            },
            workspace,
            signal,
            config.mentions.ignorePastedMentions &&
              live.ignorePastedMentions !== false
          );
        } catch (error: unknown) {
          log.warn(
            `Skipping @path reference injection: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
          return request;
        }
      };
      ctx.effect(
        ctx.bus.register("agent/request", "serial", handler, ctx.context, {
          description:
            "Rewrites @path mentions in agent requests into existence-only workspace references.",
        })
      );
    }

    if (config.surface.enabled && ctx.registerController) {
      ctx.effect(ctx.registerController(FilesController));
      ctx.effect(ctx.registerController(FilesWorkspaceController));
      const watch = Service.get<FileWatchService>("harness-files-watch");
      ctx.effect(() => watch.closeAll(ctx.context));
      const updates = Service.get<
        Service & { register(source: FolderUpdateSource | FilesExtraSource): () => void }
      >("harness-update-sources");
      ctx.effect(updates.register(new FolderUpdateSource(watch, ctx.context)));
      ctx.effect(ctx.registerController(FilesExtrasController));
      ctx.effect(ctx.registerController(FilesQuotesController));
      ctx.effect(ctx.registerController(FilesPreviewController));
      const extras = Service.get<FilesExtrasService>("harness-files-extras");
      extras.configure({ harnessHome: ctx.harnessHome });
      // Returned so a shutdown waits for the temporary folder to go.
      ctx.effect(() => extras.dispose());
      ctx.effect(updates.register(new FilesExtraSource(extras)));
    }

    const quotes = Service.get<FileQuotesService>("harness-files-quotes");
    ctx.effect(
      ctx.bus.register(
        "workspace/session-deleted",
        "parallel",
        async (payload: { sessionId?: unknown }) => {
          const sessionId =
            typeof payload?.sessionId === "string" ? payload.sessionId : "";
          if (!sessionId) return;
          try {
            await quotes.deleteSession(sessionId, ctx.context);
          } catch (error: unknown) {
            log.warn("files: could not remove the quotes of a deleted conversation", {
              sessionId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        },
        ctx.context,
        { description: "Removes the composer chips of a deleted conversation." }
      )
    );

    log.info("Registered files harness bundle", {
      search: config.search.enabled,
      maxIndexedFiles: config.search.maxIndexedFiles,
      mentions: config.mentions.enabled,
      surface: config.surface.enabled,
    });
  },
};

/**
 * @description Bundles exported by this package
 * @summary The harness loader reads the v2 `decaf.plugin` entry
 * (`./lib/esm/index.js`) and registers every exported bundle; this array is
 * the programmatic equivalent for tests and custom loaders.
 * @const bundles
 * @type {FilesHarnessBundle[]}
 * @category Plugins
 * @memberOf module:harness-files
 */
export const bundles = [filesBundle];

/**
 * @description Default bundle export of the package
 * @summary Lets `import filesBundle from "@decaf-ts/harness-files/bundle"`
 * resolve to {@link filesBundle}.
 * @type {FilesHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-files
 */
export default filesBundle;
