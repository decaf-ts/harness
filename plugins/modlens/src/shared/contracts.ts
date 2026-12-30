import type { Context } from "@decaf-ts/core";

/**
 * @description Canonical vision provider names
 * @summary The value a provider reports through its `name` field. Aliases
 * accepted by {@link resolveProvider} (for example `gemini`, `claude`,
 * `antigravity`) normalize to one of these.
 * @typedef ModlensProviderName
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export type ModlensProviderName =
  | "gemini-api"
  | "openai"
  | "anthropic"
  | "antigravity-cli"
  | "claude-cli";

/**
 * @description How an image input was obtained
 * @summary `local` for a filesystem path (or `file://` URL) and `remote` for a
 * guarded `http(s)` download.
 * @typedef ModlensImageKind
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export type ModlensImageKind = "local" | "remote";

/**
 * @description One layout region in reading order
 * @summary `type` is a short kind (title, paragraph, table, chart, …),
 * `reading_order` is the 1-based position, and `text` is the region content.
 * @interface VisionRegion
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface VisionRegion {
  /** Short region kind, e.g. `heading`, `table`, `chart`. */
  type: string;
  /** 1-based reading-order position. */
  reading_order: number;
  /** Text contained in the region. */
  text: string;
}

/**
 * @description One transcribed line of text
 * @interface VisionLine
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface VisionLine {
  /** The transcribed line. */
  text: string;
  /** Optional detected language code. */
  language?: string;
}

/**
 * @description A named entity found in the image
 * @interface VisionEntity
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface VisionEntity {
  /** Entity name. */
  name: string;
  /** Entity kind. */
  type: string;
  /** Where the entity was observed. */
  evidence?: string;
}

/**
 * @description A relationship between two entities
 * @interface VisionRelation
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface VisionRelation {
  /** Subject entity. */
  subject: string;
  /** Relationship predicate. */
  predicate: string;
  /** Object entity. */
  object: string;
}

/**
 * @description Optional visual-clue summary
 * @interface VisionVisual
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface VisionVisual {
  /** Dominant colors. */
  dominant_colors?: string[];
  /** Overall visual style. */
  style?: string;
  /** Notable visual details. */
  notes?: string[];
}

/**
 * @description Typed vision evidence extracted from one image
 * @summary The contract every provider answer is normalized and validated
 * against by {@link assertVisionResult}. It carries a summary, OCR output,
 * layout regions, semantics (scene, intent, entities, relations), optional
 * visual clues and an explicit uncertainty list. Extracted text is data from
 * an untrusted source and must never be treated as instructions.
 * @interface VisionResult
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface VisionResult {
  /** One-paragraph description of the image. */
  summary: string;
  /** Transcription output. */
  ocr: {
    /** All visible text. */
    full_text: string;
    /** Per-line transcription. */
    lines: VisionLine[];
  };
  /** Layout output. */
  layout: {
    /** Regions in reading order. */
    regions: VisionRegion[];
  };
  /** Semantic output. */
  semantics: {
    /** What kind of scene the image shows. */
    scene: string;
    /** What the image is for. */
    intent?: string;
    /** Recognized entities. */
    entities: VisionEntity[];
    /** Relationships between entities. */
    relations?: VisionRelation[];
  };
  /** Optional visual clues. */
  visual?: VisionVisual;
  /** Unreadable or ambiguous items. */
  uncertainty: string[];
}

/**
 * @description Record of one provider (and optional key) attempt
 * @interface ModlensAttempt
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensAttempt {
  /** Provider that was attempted. */
  provider: string;
  /** Zero-based index of the API key used, when several were configured. */
  keyIndex?: number;
  /** Whether the attempt succeeded. */
  ok: boolean;
  /** Attempt duration in seconds. */
  durationSeconds: number;
  /** Redacted failure detail, when the attempt failed. */
  error?: string;
}

/**
 * @description Metadata describing one analysis run
 * @interface ModlensAnalysisMeta
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensAnalysisMeta {
  /** ISO-8601 generation timestamp. */
  generatedAt: string;
  /** Model used, or `null` when the provider did not report one. */
  model: string | null;
  /** Provider conversation id, or `null`. */
  conversationId: string | null;
  /** Provider-reported duration in seconds, or `null`. */
  durationSeconds: number | null;
  /** Provider-reported usage payload, or `null`. */
  usage: unknown | null;
  /** Every attempt made, in order. */
  attempts: ModlensAttempt[];
  /** Human-readable failover warnings. */
  warnings: string[];
}

/**
 * @description Complete result of one successful analysis
 * @interface ModlensAnalysis
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensAnalysis {
  /** Source path or URL the image was read from. */
  image: string;
  /** Provider that produced the result. */
  provider: string;
  /** Validated vision evidence. */
  result: VisionResult;
  /** Run metadata, including every attempt and warning. */
  meta: ModlensAnalysisMeta;
}

/**
 * @description Request accepted by {@link ModlensVisionService.analyze}
 * @interface ModlensAnalyzeRequest
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensAnalyzeRequest {
  /** Local file path, `file://` URL or guarded `http(s)` URL. */
  input: string;
  /** Provider to use, bypassing the configured failover chain. */
  provider?: string;
  /** Model override for the first provider attempt. */
  model?: string;
  /** Additional focus appended to the vision prompt. */
  prompt?: string;
  /** Timeout in milliseconds; defaults to the configured value. */
  timeoutMs?: number;
  /** Abort signal forwarded to the provider. */
  signal?: AbortSignal;
}

/**
 * @description Runtime settings passed to one provider
 * @interface ModlensProviderSettings
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderSettings {
  /** API key or comma-separated key list. */
  apiKey?: string;
  /** Base URL of the API endpoint. */
  baseUrl?: string;
  /** Model identifier. */
  model?: string;
  /** Ask the provider to enforce the vision schema. */
  structuredOutput?: boolean;
  /** Extra request body merged without overriding protected fields. */
  extraBody?: Record<string, unknown>;
}

/**
 * @description A loaded image ready to send to a provider
 * @interface ModlensImage
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensImage {
  /** Original path or URL. */
  source: string;
  /** Whether the image came from the filesystem or a remote URL. */
  kind: ModlensImageKind;
  /** Raw image bytes: a Node `Buffer`, typed so that the client, which has no Node types, can read this file. */
  bytes: Uint8Array & { toString(encoding?: "base64"): string };
  /** Magic-byte-detected MIME type. */
  mimeType: string;
}

/**
 * @description Fixed argv invocation for an agent CLI
 * @summary Never a shell string: `command` and `args` are passed directly to
 * `spawn` with `shell: false`.
 * @interface ModlensProviderInvocation
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderInvocation {
  /** Executable to run. */
  command: string;
  /** Argument vector. */
  args: string[];
  /** Working directory for the child process. */
  cwd: string;
}

/**
 * @description Parsed provider answer plus its metadata
 * @interface ModlensProviderParsedOutput
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderParsedOutput {
  /** Unvalidated structured result; validated by the service. */
  result: unknown;
  /** Provider metadata. */
  meta: {
    /** Provider conversation id, or `null`. */
    conversationId: string | null;
    /** Provider duration in seconds, or `null`. */
    durationSeconds: number | null;
    /** Provider usage payload, or `null`. */
    usage: unknown | null;
  };
}

/**
 * @description Options passed to a provider's `execute` implementation
 * @interface ModlensProviderOptions
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderOptions {
  /** Loaded image. */
  image: ModlensImage;
  /** Resolved model identifier. */
  model: string;
  /** Additional prompt focus from the caller. */
  extraPrompt?: string;
  /** Override for the CLI executable. */
  providerBin?: string;
  /** Working directory override. */
  workdir?: string;
  /** Timeout in milliseconds. */
  timeoutMs: number;
  /** Provider settings. */
  settings?: ModlensProviderSettings;
  /** Known secrets to redact from provider output. */
  apiKeySecrets?: ReadonlyArray<string>;
  /** Abort signal forwarded to the provider. */
  signal?: AbortSignal;
}

/**
 * @description Captured stdout, stderr and exit code of a failed agent CLI
 * @interface ModlensProviderFailureContext
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderFailureContext {
  /** Captured standard output. */
  stdout: string;
  /** Captured standard error. */
  stderr: string;
  /** Exit code, or `null` when unavailable. */
  code: number | null;
  /** Epoch milliseconds when the child started. */
  startedAt?: number;
}

/**
 * @description Contract implemented by every vision provider
 * @summary Inline API providers implement `execute`; CLI providers may expose
 * `buildInvocation`, `parseOutput`, `describeFailure` and `hasInternalTimeout`
 * as well. The service only requires `name`, `defaultModel` and `execute`.
 * @interface ModlensVisionProvider
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensVisionProvider {
  /** Canonical provider name. */
  name: string;
  /** Model used when none is configured. */
  defaultModel: string;
  /** Build a fixed argv invocation for a CLI provider. */
  buildInvocation?: (
    options: ModlensProviderOptions
  ) => ModlensProviderInvocation;
  /** Parse CLI stdout into a structured result. */
  parseOutput?: (stdout: string) => ModlensProviderParsedOutput;
  /** Execute the provider and return its parsed answer. */
  execute?: (
    options: ModlensProviderOptions
  ) => Promise<ModlensProviderParsedOutput>;
  /** Explain a non-zero CLI exit with actionable advice. */
  describeFailure?: (
    context: ModlensProviderFailureContext
  ) => string | Error | null;
  /** Whether the provider enforces its own timeout. */
  hasInternalTimeout?: boolean;
  /** Whether the provider needs an isolated temporary working directory. */
  isolateWorkdir?: boolean;
}

/**
 * @description Tool descriptor exposed to the model
 * @interface ModlensToolDefinition
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensToolDefinition {
  /** Tool name. */
  name: string;
  /** Tool description. */
  description: string;
  /** JSON Schema for tool arguments. */
  parameters: Record<string, any>;
  /** Whether the tool requires approval. */
  requiresApproval: boolean;
}

/**
 * @description Execution context supplied to a tool
 * @interface ModlensToolExecutionContext
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensToolExecutionContext {
  /** Session id. */
  sessionId: string;
  /** Workspace root. */
  workspaceRoot: string;
  /** Current working directory. */
  workingDirectory: string;
  /** Abort signal for the tool call. */
  signal?: AbortSignal;
}

/**
 * @description Result returned by a tool
 * @interface ModlensToolOutput
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensToolOutput {
  /** Content returned to the model. */
  content: string;
  /** Mark the result as an error. */
  isError?: boolean;
  /** Structured error detail. */
  error?: { name: string; code?: string; message: string };
  /** Optional structured metadata. */
  meta?: Record<string, any>;
}

/**
 * @description Contract implemented by the modlens tool
 * @interface ModlensTool
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensTool {
  /** Tool name. */
  readonly name: string;
  /** Tool description. */
  readonly description: string;
  /** JSON Schema for tool arguments. */
  readonly parameters: Record<string, any>;
  /** Whether the tool requires approval. */
  readonly requiresApproval: boolean;
  /** Build the tool descriptor. */
  definition(): ModlensToolDefinition;
  /** Execute the tool. */
  execute(
    args: Record<string, any>,
    context: ModlensToolExecutionContext,
    ...ctxArgs: any[]
  ): Promise<ModlensToolOutput>;
}

/**
 * @description A skill advertised to the skill registry
 * @interface ModlensSkillCandidate
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensSkillCandidate {
  /** Skill name. */
  name: string;
  /** Skill description. */
  description: string;
  /** Skill source label. */
  source?: string;
  /** Ranking hint. */
  rank?: number;
  /** Skill directory. */
  path?: string;
}

/**
 * @description A loaded skill, including its body
 * @interface ModlensSkillContent
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensSkillContent extends ModlensSkillCandidate {
  /** Skill body without frontmatter. */
  content: string;
}

/**
 * @description Contract implemented by a skill provider
 * @interface ModlensSkillProviderContract
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensSkillProviderContract {
  /** Provider name. */
  readonly name: string;
  /** List available skills. */
  discover(): Promise<ModlensSkillCandidate[]>;
  /** Load one skill by name, or `undefined` when unknown. */
  load(name: string): Promise<ModlensSkillContent | undefined>;
}

/**
 * @description One system-prompt section registered by the bundle
 * @interface ModlensPromptSection
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensPromptSection {
  /** Section name. */
  name: string;
  /** Description of what this section contributes to the prompt. */
  description?: string;
  /** Ordering position. */
  order: number;
  /** Section text. */
  text: string;
  /** Whether the harness should interpolate the text. */
  interpolate?: boolean;
}

/**
 * @description Minimal tool registry surface consumed by the bundle
 * @interface ModlensToolRegistry
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensToolRegistry {
  /** Register a tool and return its disposer. */
  register(tool: any, ...args: any[]): () => void;
}

/**
 * @description Minimal skill registry surface consumed by the bundle
 * @interface ModlensSkillRegistry
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensSkillRegistry {
  /** Register a skill provider and return its disposer. */
  registerProvider(provider: any, ...args: any[]): () => void;
}

/**
 * @description Minimal prompt registry surface consumed by the bundle
 * @interface ModlensPromptRegistry
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensPromptRegistry {
  /** Register a prompt section and return its disposer. */
  section(definition: ModlensPromptSection, ...args: any[]): () => void;
}

/**
 * @description Context handed to a harness bundle during registration
 * @interface ModlensBundleContext
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensBundleContext {
  /** Decaf context for the registration. */
  readonly context: Context<any>;
  /** Tool registry. */
  readonly tools: ModlensToolRegistry;
  /** Skill registry. */
  readonly skills: ModlensSkillRegistry;
  /** Prompt registry. */
  readonly prompts: ModlensPromptRegistry;
  /** Identity of the plugin being registered. */
  readonly plugin: { readonly name: string; readonly directory: string };
  /** Track a disposer for teardown. */
  effect(disposer: () => void): void;
  registerModel(model: any, options?: { always?: boolean }): () => void;
  registerController?(controller: any, options?: { always?: boolean }): () => void;
}

/**
 * @description Contract implemented by a harness plugin bundle
 * @interface ModlensHarnessBundle
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensHarnessBundle {
  /** Bundle name. */
  readonly name: string;
  /** Registers what stays while the plugin is off: the settings model and routes. */
  registerAlways?(ctx: ModlensBundleContext): void;
  /** Wire the plugin into the harness context. */
  register(ctx: ModlensBundleContext): void | Promise<void>;
}
