import "reflect-metadata";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const HARNESS_ROOT = resolve(__dirname, "../../..");
const WITH_AI = "@decaf-ts/with-ai";
const WITH_AI_VERSION = "2.11.0";
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

const IGNORED_SEGMENTS = new Set([
  ".claude",
  ".cache",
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

  it("keeps with-ai as a devDependency plus an optional peer on the merged creator only", () => {
    const path = harnessPath("plugins", "creator", "package.json");
    const manifest = readManifest(path);

    expect(manifest.dependencies?.[WITH_AI]).toBeUndefined();
    expect(manifest.optionalDependencies?.[WITH_AI]).toBeUndefined();
    expect(manifest.devDependencies?.[WITH_AI]).toBe(WITH_AI_VERSION);
    expect(manifest.peerDependencies?.[WITH_AI]).toBe(WITH_AI_VERSION);
    expect(manifest.peerDependenciesMeta?.[WITH_AI]?.optional).toBe(true);

    expect(declaredEdges(manifest)).toEqual([
      `devDependencies:${WITH_AI}`,
      `peerDependencies:${WITH_AI}`,
    ]);
  });

  it("has no creator-full manifest or directory left behind", () => {
    const creatorFullDir = harnessPath("plugins", "creator-full");
    const creatorFullManifest = join(creatorFullDir, "package.json");

    expect(existsSync(creatorFullDir)).toBe(false);
    expect(existsSync(creatorFullManifest)).toBe(false);
    expect(
      packageJsonFiles(HARNESS_ROOT).map((path) =>
        relative(HARNESS_ROOT, path)
      )
    ).not.toContain(
      join("plugins", "creator-full", "package.json")
    );
  });

  it("finds the merged creator as the only package in the harness tree that declares the edge", () => {
    const withEdges = packageJsonFiles(HARNESS_ROOT)
      .map((path) => ({
        path: relative(HARNESS_ROOT, path),
        edges: declaredEdges(readManifest(path)),
      }))
      .filter((entry) => entry.edges.length > 0);

    expect(withEdges).toEqual([
      {
        path: join("plugins", "creator", "package.json"),
        edges: [
          `devDependencies:${WITH_AI}`,
          `peerDependencies:${WITH_AI}`,
        ],
      },
    ]);
  });

  it("ignores the vendored with-ai package itself when scanning", () => {
    const vendored = harnessPath(
      "plugins",
      "creator",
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
        "creator",
        "tools",
        ".vendor",
        "with-ai",
        "package.json"
      )
    );
  });
});
