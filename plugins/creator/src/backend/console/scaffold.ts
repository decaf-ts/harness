import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { redactSecrets } from "./redaction.js";
import { CreatorBuildError, CreatorPipelineError } from "./errors.js";
import type { CreatorPlan, CreatorPluginParts } from "./types.js";

/** Text the ping of a generated plugin answers until its settings say otherwise. */
const REPLY = "DUMMY PLUGIN OK";

const PART_WORDS: Record<keyof CreatorPluginParts, string> = {
  screen: "screens?|panels?|tabs?|pages?|ui|tela|painel|aba",
  settings: "settings?|options?|configuration|configura\\w*",
  tool: "tools?|ferramentas?",
};

/**
 * @description Parts a request asks for, read from its words.
 * @summary A screen and a tool come only when named. Settings come unless the request refuses them, so that a
 * generated plugin has the shape of the smallest one of the harness.
 * @param {string} prompt The request prompt.
 * @return {CreatorPluginParts} the parts to generate.
 * @function inferParts
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function inferParts(prompt: string): CreatorPluginParts {
  const refused = (words: string) =>
    new RegExp(`\\b(?:without|no|sem)\\s+(?:a\\s+|an\\s+|any\\s+|uma?\\s+)?(?:${words})\\b`, "i").test(prompt);
  const named = (words: string) => new RegExp(`\\b(?:${words})\\b`, "i").test(prompt);
  return {
    screen: named(PART_WORDS.screen) && !refused(PART_WORDS.screen),
    settings: !refused(PART_WORDS.settings),
    tool: named(PART_WORDS.tool) && !refused(PART_WORDS.tool),
  };
}

interface Names {
  slug: string;
  pascal: string;
  snake: string;
  title: string;
}

// From the whole package name: `harness-workspace` must not give the names of the `workspaces` plugin, nor
// `@acme/harness-git` those of `git`.
function namesOf(packageName: string): Names {
  const words = packageName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  // An identifier cannot start with a digit.
  if (!words.length || /^\d/.test(words[0])) words.unshift("plugin");
  const capital = words.map((word) => word[0].toUpperCase() + word.slice(1));
  return { slug: words.join("-"), pascal: capital.join(""), snake: words.join("_"), title: capital.join(" ") };
}

/** `.js` files of a built package. */
async function compiledSources(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { recursive: true, withFileTypes: true }).catch(() => []);
  return Promise.all(
    entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".js") && !entry.parentPath.includes(`${directory}/node_modules`))
      .map((entry) => fs.readFile(join(entry.parentPath, entry.name), "utf8"))
  );
}

/**
 * @description Refuses a scaffold whose names another plugin, or the harness, already uses.
 * @summary Read from the manifests and the built code, so that a plugin that is off counts too: nothing of it is
 * registered to be asked.
 * @param {string} packageName Package to scaffold.
 * @param {CreatorPluginParts} parts Its parts.
 * @param {Array<object>} plugins Plugins the loader knows: `name`, `id` and `directory`.
 * @return {Promise<void>} resolves when the names are free.
 * @throws {CreatorPipelineError} naming what is in use and by whom.
 * @function assertNamesFree
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function assertNamesFree(
  packageName: string,
  parts: CreatorPluginParts,
  plugins: ReadonlyArray<{ name: string; id?: string; directory: string }>
): Promise<void> {
  const { slug, pascal, snake } = namesOf(packageName);
  const taken = (what: string, owner: string): never => {
    throw new CreatorPipelineError(`The ${what} is already in use by ${owner}; choose another package name`);
  };
  const others = plugins.filter((plugin) => plugin.name !== packageName);
  for (const plugin of others) if (plugin.id === slug) taken(`plugin id "${slug}"`, plugin.name);

  const quoted = (value: string) => new RegExp(`["'\x60]${value}["'\x60]`);
  const wanted: Array<[string, RegExp]> = [
    [`plugin id "${slug}"`, new RegExp(`Controller\\)?\\(\\s*["']${slug}["'/]`)],
    ...(parts.settings
      ? ([
          [`table "harness_${snake}_settings"`, quoted(`harness_${snake}_settings`)],
          [`service key "harness-${slug}-settings"`, quoted(`harness-${slug}-settings`)],
          [`class name ${pascal}Settings`, new RegExp(`\\bclass ${pascal}Settings\\b`)],
        ] as Array<[string, RegExp]>)
      : []),
  ];
  const owners = [
    { name: "the harness", directory: join(process.cwd(), "lib", "esm") },
    { name: "the harness", directory: join(process.cwd(), "node_modules", "@decaf-ts", "harness", "lib", "esm") },
    ...others.flatMap(({ name, directory }) => ["dist", "lib/esm"].map((built) => ({ name, directory: join(directory, built) }))),
  ];
  for (const owner of owners) {
    for (const source of await compiledSources(owner.directory)) {
      for (const [what, pattern] of wanted) if (pattern.test(source)) taken(what, owner.name);
    }
  }
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** What works, said the same way in the plan summary and in the generated README. */
export function scaffoldLimits(parts: CreatorPluginParts, ui: boolean): string {
  const works = ["its server side", ...(parts.tool ? ["its tool"] : []), ...(parts.settings ? ["its settings in the server catalogue"] : [])];
  if (!parts.screen && !parts.settings) return `Outside the repository ${works.join(" and ")} work.`;
  const missing = [...(parts.screen ? ["no screen"] : []), ...(parts.settings ? ["no settings page"] : [])].join(" and ");
  return (
    `Outside the repository ${works.join(", ")} work; there is ${missing}: ` +
    `screens are compiled with the application${ui ? ", from plugins/<id>/src/ui" : ", so write them in plugins/<id> of the repository"}.`
  );
}

function manifest(name: string, names: Names, parts: CreatorPluginParts, ui: boolean, description: string, prompt: string) {
  const { slug, title } = names;
  const entry = (subpath: string) => ({ types: `./dist/${subpath}.d.ts`, default: `./dist/${subpath}.js` });
  const peers: Record<string, string> = {
    ...(parts.screen && ui ? { "@angular/core": "^21.2.17", "@decaf-ts/for-angular": "^1.7.2" } : {}),
    ...(ui ? { "@decaf-ts/harness": "^0.5.0", "@ngx-translate/core": "^17.0.0" } : {}),
    ...(ui && (parts.screen || parts.settings) ? { "@decaf-ts/harness-core": "^0.1.0" } : {}),
    ...(parts.settings ? { "@decaf-ts/db-decorators": "^1.0.0", "@decaf-ts/harness-plugin-sdk": "^0.5.0" } : {}),
    "@decaf-ts/for-nest": "^1.2.0",
    "@decaf-ts/integrations": "^1.8.0",
    "@nestjs/common": "^12.5.1",
  };
  return {
    name,
    version: "0.0.1",
    description,
    type: "module",
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: {
      ".": entry("index"),
      "./shared": entry("shared/index"),
      "./backend": entry("backend/index"),
      // No Angular build of the plugin: the application compiles `src/ui` itself.
      ...(ui && (parts.screen || parts.settings) ? { "./ui": entry("shared/index") } : {}),
      "./package.json": "./package.json",
    },
    files: ["dist", "README.md"],
    keywords: ["decaf", "harness", "plugin"],
    license: "AGPL-3.0",
    decaf: {
      plugin: {
        apiVersion: 2,
        id: slug,
        capabilities: [
          ...(parts.settings || (parts.screen && ui) ? ["panels"] : []),
          ...(parts.settings ? ["models"] : []),
          "controllers",
          ...(parts.tool ? ["tools"] : []),
        ],
        entry: "./dist/index.js",
        control: {
          title,
        },
        ...(parts.settings
          ? {
              settings: {
                id: `${slug}.settings`,
                title: ui ? `${slug}.settings.title` : title,
                description: ui ? `${slug}.settings.description` : `Settings of the ${title} plugin.`,
                order: 200,
              },
            }
          : {}),
      },
    },
    scripts: {
      build: "tsc -p tsconfig.json",
      test: "vitest run",
    },
    dependencies: {
      "@decaf-ts/core": "^1.1.0",
      "@decaf-ts/decoration": "^1.0.0",
      "@decaf-ts/decorator-validation": "^1.26.1",
      "@decaf-ts/ui-decorators": "^1.8.0",
      "reflect-metadata": "^0.2.2",
    },
    peerDependencies: peers,
    peerDependenciesMeta: Object.fromEntries(Object.keys(peers).map((peer) => [peer, { optional: true }])),
    devDependencies: { "@types/node": "^24.0.0", typescript: "6.0.3" },
    creator: { prompt },
  };
}

const TSCONFIG = {
  compilerOptions: {
    target: "es2022",
    lib: ["es2022", "dom"],
    module: "nodenext",
    moduleResolution: "nodenext",
    declaration: true,
    sourceMap: true,
    outDir: "dist",
    rootDir: "src",
    strict: true,
    noImplicitOverride: true,
    useDefineForClassFields: false,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
    isolatedModules: true,
    esModuleInterop: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    types: ["node"],
  },
  include: ["src"],
  exclude: ["node_modules", "dist", "tests", "src/ui"],
};

const VITEST_CONFIG = `export default {
  resolve: {
    extensions: [".ts", ".tsx", ".mjs", ".js", ".mts", ".jsx", ".json"],
    alias: [{ find: /^(\\.{1,2}[/].*)\\.js$/, replacement: "$1" }],
  },
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
};
`;

function sharedFiles(names: Names, parts: CreatorPluginParts, ui: boolean): Record<string, string> {
  const { slug, pascal, snake } = names;
  const upper = snake.toUpperCase();
  const files: Record<string, string> = {
    "src/index.ts": `export * from "./shared/index.js";
export * from "./backend/index.js";
`,
    "src/shared/ping.ts": `/** What \`GET /${slug}/ping\` answers${parts.settings ? " until the settings say otherwise" : ""}. */
export const ${upper}_REPLY = ${JSON.stringify(REPLY)};
`,
    "src/shared/index.ts": `${parts.settings ? `export * from "./constants/tables.js";\nexport * from "./models/Settings.js";\n` : ""}export * from "./ping.js";
`,
  };
  if (!parts.settings) return files;
  files["src/shared/constants/tables.ts"] = `/** Table of the settings row. */
export const ${upper}_SETTINGS_TABLE = "harness_${snake}_settings";
`;
  const label = (field: string) => JSON.stringify(ui ? `${slug}.settings.${field}` : field);
  const panelTitle = ui ? `"${slug}.settings.title"` : JSON.stringify(names.title);
  const panelText = ui ? `"${slug}.settings.description"` : JSON.stringify(`Settings of the ${names.title} plugin.`);
  // The plugin name stays out of the file names: the creator policy reads import paths.
  files["src/shared/models/Settings.ts"] = `import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ${upper}_SETTINGS_TABLE } from "../constants/tables.js";
import { ${upper}_REPLY } from "../ping.js";

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_${upper}_SETTINGS = { id: "${slug}", reply: ${upper}_REPLY };

/**
 * The stored row and the form of the settings page at once.
 * \`decaf.plugin.settings\` of package.json repeats the \`@panel\`, for when the plugin is off.
 */
@table(${upper}_SETTINGS_TABLE)
@panel({
  id: "${slug}.settings",
  slot: "sidebar",
  title: ${panelTitle},
  description: ${panelText},
  order: 200,
})
@uimodel("ngx-decaf-crud-form")
@model()
export class ${pascal}Settings extends Model {
  constructor(data?: ModelArg<${pascal}Settings>) {
    super(data);
    // \`Model\` ignores what \`super\` gets: after this constructor, \`@model()\` writes the given \`data\`
    // over the defaults and skips what is \`undefined\`.
    Object.assign(this, DEFAULT_${upper}_SETTINGS);
  }

  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: ${label("id")} })
  id!: string;

  /** What \`GET /${slug}/ping\` answers. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: ${label("reply")}, type: "text" })
  reply!: string;
}
`;
  return files;
}

function backendFiles(names: Names, parts: CreatorPluginParts): Record<string, string> {
  const { slug, pascal, snake, title } = names;
  const upper = snake.toUpperCase();
  const service = `harness-${slug}-settings`;
  const settings = parts.settings;
  const read = `Service.get<${pascal}SettingsService>("${service}")`;
  const files: Record<string, string> = {
    "src/backend/index.ts": `export * from "./bundle.js";
export * from "./ping.controller.js";
${settings ? `export * from "./settings.controller.js";\nexport * from "./settings.service.js";\n` : ""}${parts.tool ? `export * from "./ping.tool.js";\n` : ""}`,
    "src/backend/ping.controller.ts": `import "reflect-metadata";
import { Controller, Get, Res } from "@nestjs/common";
${settings ? `import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { ${pascal}SettingsService } from "./settings.service.js";` : `import { ${upper}_REPLY } from "../shared/ping.js";`}

interface HttpResponse {
  status(code: number): HttpResponse;
  setHeader?(name: string, value: string): void;
  send(body: string): void;
}

@Controller("${slug}")
export class ${pascal}Controller {
  static readonly description = "Serves GET /${slug}/ping.";
${settings ? `
  constructor(private readonly context: DecafRequestContext) {}
` : ""}
  @Get("ping")
  async ping(@Res() res: HttpResponse): Promise<void> {
    ${settings ? `const { reply } = await ${read}.get(this.context);` : `const reply = ${upper}_REPLY;`}
    res.setHeader?.("content-type", "text/plain; charset=utf-8");
    res.status(200).send(reply);
  }
}
`,
  };
  if (settings) {
    files["src/backend/settings.controller.ts"] = `import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { ${pascal}Settings } from "../shared/models/Settings.js";
import type { ${pascal}SettingsService } from "./settings.service.js";

/** The routes the settings page calls: \`GET\` and \`PUT /${slug}/settings\`. */
@Controller("${slug}")
export class ${pascal}SettingsController {
  static readonly description = "Reads and saves the settings at /${slug}/settings.";

  constructor(private readonly context: DecafRequestContext) {}

  @Get("settings")
  read(): Promise<${pascal}Settings> {
    return ${read}.get(this.context);
  }

  @Put("settings")
  save(@Body() body: unknown): Promise<${pascal}Settings> {
    return ${read}.update(body, this.context);
  }
}
`;
    files["src/backend/settings.service.ts"] = `import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { BadRequestError, NotFoundError } from "@decaf-ts/db-decorators";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import { DEFAULT_${upper}_SETTINGS, ${pascal}Settings } from "../shared/models/Settings.js";

/** Reads and writes the settings row. */
@service("${service}")
export class ${pascal}SettingsService extends Service {
  private persistence?: ModelService<${pascal}Settings>;

  constructor() {
    super();
  }

  /** The settings; the first call creates the row. */
  async get(...args: MaybeContextualArg<any>): Promise<${pascal}Settings> {
    const { ctxArgs } = (await this.logCtx(args, "get", true)).for(this.get);
    try {
      // The constructor gives the default of a field that an older row does not have.
      return new ${pascal}Settings(await this.repo().read(DEFAULT_${upper}_SETTINGS.id, ...ctxArgs));
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      return this.repo().create(new ${pascal}Settings(), ...ctxArgs);
    }
  }

  /** Saves the given fields; refuses with 400 a field that is unknown or not valid. */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<${pascal}Settings> {
    const { ctxArgs } = (await this.logCtx(args, "update", true)).for(this.update);
    if (!isPlainObject(patch)) throw new BadRequestError("The settings must be an object");
    for (const [field, value] of Object.entries(patch)) {
      if (field !== "reply") throw new BadRequestError(\`Unknown field "\${field}"\`);
      if (typeof value !== "string" || !value.trim() || value.length > 200) {
        throw new BadRequestError("reply must be a text of 1 to 200 characters");
      }
    }
    return this.repo().update(new ${pascal}Settings({ ...(await this.get(...ctxArgs)), ...patch }), ...ctxArgs);
  }

  private repo(): ModelService<${pascal}Settings> {
    this.persistence ??= ModelService.forModel<${pascal}Settings, ModelService<${pascal}Settings>>(${pascal}Settings);
    return this.persistence;
  }
}
`;
  }
  if (parts.tool) {
    files["src/backend/ping.tool.ts"] = `${settings ? `import { Service } from "@decaf-ts/core";
import type { ${pascal}SettingsService } from "./settings.service.js";` : `import { ${upper}_REPLY } from "../shared/ping.js";`}

/** The model tool of the plugin. */
export class ${pascal}PingTool {
  readonly name = "${snake}_ping";
  readonly description = ${JSON.stringify(`Answers with the text of the ${title} plugin.`)};
  readonly parameters = { type: "object", additionalProperties: false, properties: {} };
  readonly requiresApproval = false;

  definition() {
    const { name, description, parameters, requiresApproval } = this;
    return { name, description, parameters, requiresApproval };
  }

  async execute(): Promise<{ content: string }> {
    return { content: ${settings ? `(await ${read}.get()).reply` : `${upper}_REPLY`} };
  }
}
`;
  }
  const capable = [
    ...(settings ? ["  registerModel?(model: unknown, options?: { always?: boolean }): () => void;"] : []),
    "  registerController?(controller: unknown, options?: { always?: boolean }): () => void;",
    ...(parts.tool ? ["  tools?: { register(tool: unknown, ...args: unknown[]): () => void };\n  context?: unknown;"] : []),
  ].join("\n");
  // A plain object: `defineBundle` has no `registerAlways`.
  files["src/backend/bundle.ts"] = `${settings ? `import { expose } from "@decaf-ts/for-nest";\n` : ""}import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
${settings ? `import { ${pascal}Settings } from "../shared/models/Settings.js";\n` : ""}import { ${pascal}Controller } from "./ping.controller.js";
${settings ? `import { ${pascal}SettingsController } from "./settings.controller.js";\n` : ""}${parts.tool ? `import { ${pascal}PingTool } from "./ping.tool.js";\n` : ""}${settings ? `
// Only the service checks the values, so no generated route may write the row. Applied here, as \`shared/\`
// cannot import for-nest.
expose("never")(${pascal}Settings);
` : ""}
type CapableContext = PluginContext & {
${capable}
};

/** Server side of the plugin. */
export const ${snake.replace(/_(.)/g, (_match, letter: string) => letter.toUpperCase())}Bundle: {
  name: string;
${settings ? "  registerAlways(context: PluginContext): void;\n" : ""}  register(context: PluginContext): void;
} = {
  name: "${slug}",
${settings ? `  // The settings are read and saved also while the plugin is off.
  registerAlways(context: PluginContext): void {
    const ctx = context as CapableContext;
    if (ctx.registerModel) ctx.effect(ctx.registerModel(${pascal}Settings, { always: true }));
    if (ctx.registerController) ctx.effect(ctx.registerController(${pascal}SettingsController, { always: true }));
  },
` : ""}  register(context: PluginContext): void {
    const ctx = context as CapableContext;
${settings ? `    if (ctx.registerModel) ctx.effect(ctx.registerModel(${pascal}Settings));\n` : ""}    if (ctx.registerController) ctx.effect(ctx.registerController(${pascal}Controller));
${parts.tool ? `    if (ctx.tools) ctx.effect(ctx.tools.register(new ${pascal}PingTool(), ctx.context));\n` : ""}  },
};
`;
  return files;
}

function uiFiles(names: Names, parts: CreatorPluginParts): Record<string, string> {
  const { slug, pascal, snake, title } = names;
  const upper = snake.toUpperCase();
  const texts = (pt: boolean) =>
    json({
      [slug]: {
        ...(parts.screen
          ? {
              ping: {
                title,
                description: pt ? "Chama o lado do servidor do plugin." : "Calls the server side of the plugin.",
                click: pt ? "Clique aqui" : "Click me",
                failed: pt ? "O servidor não respondeu." : "The server did not answer.",
              },
            }
          : {}),
        ...(parts.settings
          ? {
              settings: {
                title,
                description: pt ? "O que o plugin responde." : "What the plugin answers.",
                id: "Id",
                reply: pt ? "Resposta" : "Answer",
              },
            }
          : {}),
      },
      ...(parts.settings
        ? { settings: { off: { about: { [slug]: pt ? `Plugin ${title}.` : `The ${title} plugin.` } } } }
        : {}),
    });
  const files: Record<string, string> = {
    "src/ui/i18n/en.json": texts(false),
    "src/ui/i18n/pt.json": texts(true),
    "src/ui/plugin.ts": `import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
${parts.settings ? `import { ${pascal}Settings } from "../shared/models/Settings";\n` : ""}import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
${parts.screen ? `import { ${pascal}PingPanel } from "./panels";\n` : ""}
/** The ${title} plugin in the browser. */
export class ${pascal}Plugin extends HarnessPlugin {
  readonly id = "${slug}";
${parts.settings ? `  override readonly settings = ${pascal}Settings;\n` : ""}${parts.screen ? `  override readonly panels = [${pascal}PingPanel];\n` : ""}  override readonly texts = { en, pt };
}
`,
    "src/ui/shell.ts": `// What the application needs at start. Nothing here may import a component.
export { ${pascal}Plugin } from "./plugin";
`,
    "src/ui/public-api.ts": parts.screen
      ? `export { DcfHarness${pascal}PingComponent } from "./components/ping/ping.component";\n`
      : `export { ${pascal}Plugin } from "./plugin";\n`,
  };
  if (!parts.screen) return files;
  Object.assign(files, {
    "src/ui/panels.ts": `import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The card and tab of the right panel. Nothing here may import a component: \`components\` holds its loader. */
@panel({
  id: "${slug}.ping",
  pluginId: "${slug}",
  slot: "sidebar.right.pane.tab",
  title: "${slug}.ping.title",
  description: "${slug}.ping.description",
  order: 200,
  component: "DcfHarness${pascal}PingComponent",
  props: {
    icon: "flask",
    hostInputs: ["apiBaseUrl", "apiToken"],
  },
})
export class ${pascal}PingPanel {
  static readonly components = {
    DcfHarness${pascal}PingComponent: () => import("./components/ping/ping.component").then((m) => m.DcfHarness${pascal}PingComponent),
  };
}
`,
    "src/ui/transport/ping.client.ts": `import { HarnessError } from "@decaf-ts/harness/shared";

/** Calls \`GET /${slug}/ping\`; rejects when the server refuses. */
export async function ping(baseUrl: string, token?: string): Promise<string> {
  const response = await fetch(\`\${baseUrl}/${slug}/ping\`, { headers: token ? { Authorization: \`Bearer \${token}\` } : {} });
  if (!response.ok) throw new HarnessError(\`The ping did not answer (\${response.status})\`, "${pascal}PingError", response.status);
  return response.text();
}
`,
    "src/ui/components/ping/theme.ts": `/** Tailwind class map of the ping panel. */
export interface I${pascal}PingTheme {
  readonly root: string;
  readonly reply: string;
}

export const ${upper}_PING_THEME = {
  root: "flex flex-col items-start gap-3 p-4",
  reply: "text-sm text-[var(--dcf-harness-fg)]",
} as const satisfies I${pascal}PingTheme;
`,
    "src/ui/components/ping/ping.component.ts": `import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { DcfButtonComponent, Dynamic, mergeTheme } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import { ping } from "../../transport/ping.client";
import { ${upper}_PING_THEME, type I${pascal}PingTheme } from "./theme";

/** Panel with a button that calls the server side of the plugin. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-${slug}-ping",
  standalone: true,
  imports: [DcfButtonComponent, TranslatePipe],
  templateUrl: "./ping.component.html",
  styleUrl: "./ping.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarness${pascal}PingComponent {
  /** Consumer theme override. */
  readonly theme = input<Partial<I${pascal}PingTheme>>();
  protected readonly resolvedTheme = computed(() => mergeTheme<I${pascal}PingTheme>(${upper}_PING_THEME, this.theme()));
  /** Address of the server, given by the right panel. */
  readonly apiBaseUrl = input("");
  /** Bearer token, when configured. */
  readonly apiToken = input<string>();

  protected readonly reply = signal("");
  protected readonly failed = signal(false);

  protected async handlePing(): Promise<void> {
    try {
      this.reply.set(await ping(this.apiBaseUrl(), this.apiToken()));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}
`,
    "src/ui/components/ping/ping.component.html": `<div [class]="resolvedTheme().root">
  <ngx-decaf-button label="${slug}.ping.click" (clickEvent)="handlePing()" />
  <p role="status" [class]="resolvedTheme().reply" data-testid="${slug}-ping-reply">
    {{ failed() ? ('${slug}.ping.failed' | translate) : reply() }}
  </p>
</div>
`,
    "src/ui/components/ping/ping.component.scss": `:host {
  display: block;
}
`,
  });
  return files;
}

function testFile(names: Names, parts: CreatorPluginParts): string {
  const { slug, pascal, snake } = names;
  const upper = snake.toUpperCase();
  const bundle = `${snake.replace(/_(.)/g, (_match, letter: string) => letter.toUpperCase())}Bundle`;
  const registered = [
    ...(parts.settings ? [`${pascal}Settings`, `${pascal}SettingsController`, `${pascal}Settings`] : []),
    `${pascal}Controller`,
    ...(parts.tool ? [`expect.objectContaining({ name: "${snake}_ping" })`] : []),
  ];
  const imported = [
    bundle,
    `${upper}_REPLY`,
    `${pascal}Controller`,
    ...(parts.settings ? [`${pascal}Settings`, `${pascal}SettingsController`, `${pascal}SettingsService`] : []),
    ...(parts.tool ? [`${pascal}PingTool`] : []),
  ];
  return `import { beforeAll, describe, expect, it } from "vitest";
import "reflect-metadata";
${parts.settings ? `import { RamAdapter } from "@decaf-ts/core/ram";\nimport manifest from "../../package.json";\n` : ""}import {
${imported.map((name) => `  ${name},`).join("\n")}
} from "../../src/index";

describe("${slug}", () => {
  it("registers every part with its disposer", () => {
    const registered: unknown[] = [];
    const given: unknown[] = [];
    const kept: unknown[] = [];
    const register = (value: unknown) => {
      registered.push(value);
      const dispose = () => undefined;
      given.push(dispose);
      return dispose;
    };
${parts.settings ? `    const context = {
      registerModel: register,
      registerController: register,
      effect: (dispose: unknown) => kept.push(dispose),
    } as never;
    ${bundle}.registerAlways(context);
` : ""}    ${bundle}.register({
      registerModel: register,
      registerController: register,
      tools: { register },
      effect: (dispose: unknown) => kept.push(dispose),
    } as never);
    expect(registered).toEqual([${registered.join(", ")}]);
    expect(given.filter((dispose) => !kept.includes(dispose))).toEqual([]);
  });

  /** What \`GET /${slug}/ping\` answers. */
  async function ping(): Promise<string> {
    let body = "";
    const response = { status: () => response, send: (text: string) => (body = text) };
    await new ${pascal}Controller(${parts.settings ? "{} as never" : ""}).ping(response);
    return body;
  }
${parts.settings ? `
  beforeAll(() => new RamAdapter({}, "${slug}-test"));

  it("repeats the settings panel in the manifest", () => {
    expect(manifest.decaf.plugin.settings.id).toBe("${slug}.settings");
    expect(new ${pascal}Settings().id).toBe("${slug}");
  });

  it("keeps what was saved, which changes the answer", async () => {
    const settings = new ${pascal}SettingsService();
    expect(await ping()).toBe(${upper}_REPLY);
    await settings.update({ reply: "hi" });
    expect(await ping()).toBe("hi");
    await expect(settings.update({ reply: " " })).rejects.toMatchObject({ code: 400 });
    await expect(settings.update({ other: 1 })).rejects.toMatchObject({ code: 400 });
  });
` : `
  it("answers the ping", async () => {
    expect(await ping()).toBe(${upper}_REPLY);
  });
`}${parts.tool ? `
  it("answers through the tool", async () => {
    expect(await new ${pascal}PingTool().execute()).toEqual({ content: ${parts.settings ? `"hi"` : `${upper}_REPLY`} });
  });
` : ""}});
`;
}

/**
 * @description Files of a new plugin, in the structure of the smallest plugin of the harness.
 * @summary `ui: false` leaves `src/ui` out: the creator console installs outside the repository, where nothing
 * compiles a screen, and its policy refuses the imports a screen needs.
 * @param {object} input Package name, parts, `ui`, description and recorded prompt.
 * @return {Record<string, string>} content by relative path.
 * @function scaffoldFiles
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function scaffoldFiles(input: {
  name: string;
  parts: CreatorPluginParts;
  ui?: boolean;
  description?: string;
  prompt?: string;
}): Record<string, string> {
  const ui = input.ui ?? true;
  const parts = { ...input.parts, screen: input.parts.screen && ui };
  const names = namesOf(input.name);
  const description = input.description ?? `The ${names.title} plugin.`;
  return {
    "package.json": json(manifest(input.name, names, parts, ui, description, input.prompt ?? "")),
    "tsconfig.json": json(TSCONFIG),
    "vitest.config.ts": VITEST_CONFIG,
    ".gitignore": "node_modules/\ndist/\ncoverage/\n*.tsbuildinfo\n",
    "README.md": `# ${input.name}

${description}

- Server: \`GET /${names.slug}/ping\`${parts.settings ? `, \`GET\` and \`PUT /${names.slug}/settings\`` : ""}.
${parts.tool ? `- Tool: \`${names.snake}_ping\`.\n` : ""}
## Where it works

${scaffoldLimits(input.parts, ui)}
${ui && (parts.screen || parts.settings) ? `
To get its screens: put this folder in \`plugins/${names.slug}\` of the harness repository, wire \`src/ui\` (skill
\`harness-ui-components\`), add it to \`build:plugins\`, run \`npm run plugin-list\` and rebuild the application.
` : ""}
## Build and test

\`npm run build\` and \`npm test\`, with the packages of the harness reachable in a \`node_modules\` above this folder.
Installing does not turn it on: enabling is a separate, approved step.
`,
    "AGENTS.md": `# ${input.name}

\`src/shared\` imports no \`node:*\`, NestJS or Angular; \`src/backend\` is server only; \`src/ui\` is Angular only and never
imports \`backend\`. State goes through the decaf persistence. Every registration goes through \`ctx.effect\`.
`,
    ...sharedFiles(names, parts, ui),
    ...backendFiles(names, parts),
    ...(ui && (parts.screen || parts.settings) ? uiFiles(names, parts) : {}),
    "tests/unit/bundle.test.ts": testFile(names, parts),
  };
}

/** JavaScript of the server side, so that the package loads without running any build script. */
async function compile(files: Record<string, string>): Promise<Record<string, string>> {
  let ts: typeof import("typescript");
  try {
    const loaded: any = await import("typescript");
    ts = loaded.default ?? loaded;
  } catch {
    throw new CreatorBuildError("Scaffolding a plugin needs the typescript package");
  }
  const output: Record<string, string> = {};
  for (const [path, source] of Object.entries(files)) {
    if (!path.startsWith("src/") || path.startsWith("src/ui/") || !path.endsWith(".ts")) continue;
    output[path.replace(/^src\//, "dist/").replace(/\.ts$/, ".js")] = ts.transpileModule(source, {
      fileName: path,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
        useDefineForClassFields: false,
        isolatedModules: true,
      },
    }).outputText;
  }
  return output;
}

/**
 * @description Scaffolds an installable plugin package in a directory.
 * @summary Writes the server side of {@link scaffoldFiles} (no screen) and its compiled `dist`. The prompt is
 * redacted before it is recorded. Files are written with `0o600` under `0o700` directories.
 * @param {string} directory The target directory.
 * @param {CreatorPlan} plan The plan driving the scaffolded content.
 * @param {string} prompt The request prompt, recorded redacted.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact scaffold text, defaults to `process.env`.
 * @return {Promise<void>} resolves after the files are written.
 * @function scaffold
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function scaffold(
  directory: string,
  plan: CreatorPlan,
  prompt: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<void> {
  const files = scaffoldFiles({
    name: plan.pluginName,
    // A plan saved before the parts existed gets them from its prompt.
    parts: plan.parts ?? inferParts(prompt),
    ui: false,
    description: redactSecrets(plan.summary, environment).slice(0, 400),
    prompt: redactSecrets(prompt, environment),
  });
  for (const [path, content] of Object.entries({ ...files, ...(await compile(files)) })) {
    const target = join(directory, path);
    await fs.mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await fs.writeFile(target, content, { mode: 0o600 });
  }
}

// ponytail: the harness runs from the folder that holds its node_modules, as the plugin loader assumes too.
const hostModules = () => join(process.cwd(), "node_modules");

/**
 * @description Lets an installed scaffolded plugin import the packages of the harness.
 * @summary A package installed outside the repository has no `node_modules` above it. The caller decides from the
 * plan (`sourceKind`) who gets the link, never from what the package says of itself.
 * @param {string} directory The installed package directory.
 * @return {Promise<void>} resolves once the link exists or is not needed.
 * @function linkHostModules
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function linkHostModules(directory: string): Promise<void> {
  // Installed under a folder that already reaches them: a link would load a second copy with --preserve-symlinks.
  try {
    createRequire(join(directory, "package.json")).resolve("@decaf-ts/core");
    return;
  } catch {
    // nothing above reaches them
  }
  await fs.symlink(hostModules(), join(directory, "node_modules"), "dir").catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  });
}

/**
 * @description Whether an installed package has the link of {@link linkHostModules}.
 * @summary Asked before a package is replaced, so that its restore gets the link again. Installs refuse or skip
 * links, so only the creator puts this one there.
 * @param {string} directory The installed package directory.
 * @return {Promise<boolean>} `true` for a linked package.
 * @function hasHostModulesLink
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function hasHostModulesLink(directory: string): Promise<boolean> {
  return fs.readlink(join(directory, "node_modules")).then(
    (target) => target === hostModules(),
    () => false
  );
}
