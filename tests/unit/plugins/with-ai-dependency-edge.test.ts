import "reflect-metadata";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const HARNESS_ROOT = resolve(__dirname, "../../..");
const WITH_AI = "@decaf-ts/with-ai";
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

const IGNORED_SEGMENTS = new Set([
  "node_modules",
  "upstream",
  "workdocs",
  ".vendor",
]);

const CAPABILITY_PLUGINS = [
  "files",
  "gen-ui",
  "memory",
  "modlens",
  "terminal",
  "workflow",
] as const;

function declaredEdges(manifest: Record<string, any>): string[] {
  const edges: string[] = [];
  for (const field of DEPENDENCY_FIELDS) {
    const section = manifest[field];
    if (!section || typeof section !== "object") continue;
    if (Object.prototype.hasOwnProperty.call(section, WITH_AI)) {
      edges.push(`${field}:${WITH_AI}`);
    }
  }
  return edges.sort();
}

function readManifest(path: string): Record<string, any> {
  return JSON.parse(readFileSync(path, "utf8"));
}

function packageJsonFiles(root: string): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (IGNORED_SEGMENTS.has(entry.name)) continue;
      const entryPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath);
      } else if (entry.isFile() && entry.name === "package.json") {
        found.push(entryPath);
      }
    }
  };
  walk(root);
  return found.sort();
}

function harnessPath(...segments: string[]): string {
  return join(HARNESS_ROOT, ...segments);
}

describe("with-ai dependency edge containment", () => {
  it("keeps harness core, the plugin SDK and the six capability plugins free of @decaf-ts/with-ai", () => {
    const manifests = [
      harnessPath("package.json"),
      harnessPath("harness-plugin-sdk", "package.json"),
      ...CAPABILITY_PLUGINS.map((plugin) =>
        harnessPath("plugins", plugin, "package.json")
      ),
    ];

    for (const path of manifests) {
      expect(existsSync(path)).toBe(true);
      expect({
        path: relative(HARNESS_ROOT, path),
        edges: declaredEdges(readManifest(path)),
      }).toEqual({ path: relative(HARNESS_ROOT, path), edges: [] });
    }
  });

  it("keeps the lean creator plugin free of @decaf-ts/with-ai", () => {
    const path = harnessPath("plugins", "creator", "package.json");

    expect(existsSync(path)).toBe(true);
    expect(declaredEdges(readManifest(path))).toEqual([]);
  });

  it("confines @decaf-ts/with-ai to the creator-full dev dependency", () => {
    const path = harnessPath("plugins", "creator-full", "package.json");
    const manifest = readManifest(path);

    expect(manifest.private).toBe(true);
    expect(declaredEdges(manifest)).toEqual([`devDependencies:${WITH_AI}`]);
    expect(manifest.dependencies?.[WITH_AI]).toBeUndefined();
  });

  it("finds creator-full as the only package in the harness tree that declares the edge", () => {
    const withEdges = packageJsonFiles(HARNESS_ROOT)
      .map((path) => ({
        path: relative(HARNESS_ROOT, path),
        edges: declaredEdges(readManifest(path)),
      }))
      .filter((entry) => entry.edges.length > 0);

    expect(withEdges).toEqual([
      {
        path: join("plugins", "creator-full", "package.json"),
        edges: [`devDependencies:${WITH_AI}`],
      },
    ]);
  });

  it("ignores the vendored with-ai package itself when scanning", () => {
    const vendored = harnessPath(
      "plugins",
      "creator-full",
      "tools",
      ".vendor",
      "with-ai",
      "package.json"
    );

    expect(existsSync(vendored)).toBe(true);
    const scanned = packageJsonFiles(HARNESS_ROOT).map((path) =>
      relative(HARNESS_ROOT, path)
    );
    expect(scanned).not.toContain(
      join(
        "plugins",
        "creator-full",
        "tools",
        ".vendor",
        "with-ai",
        "package.json"
      )
    );
  });
});
