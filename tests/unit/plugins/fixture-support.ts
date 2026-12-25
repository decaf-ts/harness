import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Creates a temp plugin root inside `node_modules` so fixture modules resolve
 * the harness' `@decaf-ts/*` dependencies while scans of `tests` do not race
 * with it, then deletes it after use.
 */
export function createPluginRoot(prefix: string): Promise<string> {
  return mkdtemp(join(process.cwd(), "node_modules", prefix));
}

export interface BundlePluginOptions {
  version?: string;
  /** Omit or set to `null` to write a package without `decaf.plugin`. */
  plugin?: Record<string, any> | null;
  bundleSource?: string;
}

const NOOP_BUNDLE = `export const bundles = [{ name: "noop-bundle", register() {} }];\n`;

/**
 * Writes a bundle-style plugin package with a valid `package.json` manifest.
 */
export async function writeBundlePlugin(
  root: string,
  name: string,
  options: BundlePluginOptions = {}
): Promise<string> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  const manifest: Record<string, any> = {
    name,
    version: options.version ?? "1.0.0",
    private: true,
    type: "module",
  };
  if (options.plugin !== null) {
    manifest.decaf = {
      plugin: options.plugin ?? { bundles: ["./bundle.mjs"] },
    };
  }
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    options.bundleSource ?? NOOP_BUNDLE,
    "utf8"
  );
  return directory;
}

export interface EntryPluginOptions {
  version?: string;
  id: string;
  capabilities: string[];
  entrySource: string;
  /** Entry filename; `.cjs` keeps the CJS decorator registry for unit tests. */
  entryFile?: string;
}

/**
 * Writes a decorator-scanned (entry-only) v2 plugin package.
 */
export async function writeEntryPlugin(
  root: string,
  name: string,
  options: EntryPluginOptions
): Promise<string> {
  const directory = join(root, name);
  const entryFile = options.entryFile ?? "entry.mjs";
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version ?? "2.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: options.id,
            capabilities: options.capabilities,
            entry: `./${entryFile}`,
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(join(directory, entryFile), options.entrySource, "utf8");
  return directory;
}

/** Source for a bundle that registers the context's probe tool. */
export const REGISTER_PROBE_TOOL_BUNDLE = `export const bundles = [{
  name: "probe-tools-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register(ctx.probeTool));
  },
}];\n`;

/** Source for a bundle that registers a single panel contribution. */
export const REGISTER_PANEL_BUNDLE = `export const bundles = [{
  name: "probe-panels-bundle",
  register(ctx) {
    ctx.effect(ctx.registerPanel({
      kind: "panel",
      id: "cap-panel",
      slot: "sidebar",
      title: "Capability Panel",
      component: "CapabilityPanel",
    }));
  },
}];\n`;

/** Source for a bundle that registers an executable command handler. */
export const REGISTER_COMMAND_BUNDLE = `export const bundles = [{
  name: "probe-commands-bundle",
  register(ctx) {
    ctx.effect(ctx.registerCommand({
      id: "cap.command",
      run: () => "capability command ok",
    }));
  },
}];\n`;
