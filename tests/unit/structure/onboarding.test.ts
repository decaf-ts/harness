/**
 * Structure rules of the onboarding: the core window names no other plugin and copies no template of the
 * library, and the manifests of the repository declare the plugins the plugin step lists.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

/** Information plugins of the plugin step, in the order of the drawing. */
const INFORMATION = [
  "chat",
  "workspaces",
  "side-panel",
  "agents",
  "files",
  "git",
  "skills",
  "commands",
  "providers",
  "usage",
  "genui",
  "open-in-app",
];

/** Optional plugins of the plugin step, in the order of the drawing. */
const OPTIONAL = [
  "terminal",
  "browser",
  "memory",
  "voice",
  "remote",
  "office",
  "modlens",
  "session-auto-resume",
];

/** Optional plugins ticked at first. */
const TICKED = ["terminal", "browser", "memory"];

interface PluginManifest {
  readonly id: string;
  readonly directory: string;
  readonly onboarding?: {
    readonly order?: number;
    readonly optional?: boolean;
    readonly selected?: boolean;
    readonly title?: { readonly en?: unknown; readonly pt?: unknown };
    readonly description?: { readonly en?: unknown; readonly pt?: unknown };
  };
}

function pluginManifests(): PluginManifest[] {
  const root = join(ROOT, "plugins");
  return readdirSync(root)
    .sort()
    .flatMap((folder) => {
      const directory = join(root, folder);
      let raw: Record<string, any>;
      try {
        raw = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
      } catch {
        return [];
      }
      const plugin = raw?.["decaf"]?.["plugin"];
      if (!plugin || plugin.reference === true) return [];
      return [
        {
          id: typeof plugin.id === "string" ? plugin.id : String(raw["name"]),
          directory,
          ...(plugin.onboarding !== undefined ? { onboarding: plugin.onboarding } : {}),
        },
      ];
    });
}

function filesOf(directory: string, match: (path: string) => boolean): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return filesOf(path, match);
    return match(relative(ROOT, path)) ? [path] : [];
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function quoted(value: string): RegExp {
  const escaped = escapeRegExp(value);
  return new RegExp(`["']${escaped}(/[^"']*)?["']`);
}

describe("onboarding structure", () => {
  it("C6 the window names no plugin and copies no wizard", () => {
    const files = filesOf(join(ROOT, "plugins/core/src/ui"), (path) =>
      path.split("/").some((segment) => segment.startsWith("onboarding"))
    );
    expect(files.length).toBeGreaterThan(0);
    const others = pluginManifests().filter((plugin) => plugin.id !== "core");
    const forbidden = others.flatMap((plugin) => {
      const raw = JSON.parse(readFileSync(join(plugin.directory, "package.json"), "utf8"));
      return [quoted(plugin.id), quoted(String(raw["name"]))];
    });
    // The keys of the template of the library wizard, which a copy would repeat.
    const templateMarkers = [
      "resolvedTheme().steps",
      "resolvedTheme().buttonsContainer",
      "pageTitle(currentPage())",
      "dcf-crud-wizard-",
      "component.crud_wizard",
      "handleNext(",
      "resolvedTitles(",
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const pattern of forbidden) {
        expect(pattern.test(text), `${relative(ROOT, file)} names another plugin (${pattern})`).toBe(false);
      }
      for (const marker of templateMarkers) {
        expect(text.includes(marker), `${relative(ROOT, file)} copies the wizard template (${marker})`).toBe(false);
      }
    }
  });

  it("C58 the first paint follows the stored theme and leaves color-scheme to the palette class", () => {
    const html = readFileSync(join(ROOT, "src/frontend/src/index.html"), "utf8");
    // The root carries the dark class by default; body takes no color-scheme of its own.
    expect(html).toContain('class="dcf-palette-dark');
    expect(html).not.toMatch(/body[^{]*\{[^}]*color-scheme/i);
    expect(html).not.toMatch(/\{\s*color-scheme:\s*dark/i);
    // The palette class scopes the first-paint background; the script reads the stored choice before paint.
    expect(html).toContain("html.dcf-palette-dark");
    expect(html).toContain("dcf-color-scheme");
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toMatch(/classList\.toggle\("dcf-palette-dark"/);
  });

  it("C18 the step rules load with their component, not in the light entries", () => {
    const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
    // No static import of a step service in a panel, a plugin class or a light entry.
    for (const [path, service] of [
      ["plugins/providers/src/ui/panels.ts", "DcfHarnessProvidersOnboardingService"],
      ["plugins/providers/src/ui/plugin.ts", "DcfHarnessProvidersOnboardingService"],
      ["plugins/workspaces/src/ui/panels.ts", "DcfHarnessWorkspacesOnboardingService"],
      ["plugins/workspaces/src/ui/plugin.ts", "DcfHarnessWorkspacesOnboardingService"],
      ["plugins/core/src/ui/panels.ts", "DcfHarnessOnboardingPluginsService"],
    ] as const) {
      const text = read(path);
      expect(text, `${path} static import of ${service}`).not.toMatch(
        new RegExp(`import\\s+\\{[^}]*${service}[^}]*\\}\\s+from`)
      );
      if (path.endsWith("/panels.ts")) {
        expect(text, `${path} dynamic import of the step`).toMatch(
          /import\(["']\.\/(\.\.\/)?(services\/onboarding\.service|onboarding\/onboarding-plugins\.service)/
        );
      }
    }
    expect(read("plugins/core/src/ui/shell.ts")).not.toContain("DcfHarnessOnboardingPluginsService");
  });

  it("C14 manifests of the onboarding", () => {
    const listed = pluginManifests().filter((plugin) => plugin.onboarding !== undefined);
    const information = listed.filter((plugin) => plugin.onboarding?.optional !== true).map((plugin) => plugin.id);
    const optional = listed.filter((plugin) => plugin.onboarding?.optional === true).map((plugin) => plugin.id);
    expect([...information].sort()).toEqual([...INFORMATION].sort());
    expect([...optional].sort()).toEqual([...OPTIONAL].sort());
    // In the order the drawings show them.
    const order = (plugin: PluginManifest) => plugin.onboarding?.order ?? Number.MAX_SAFE_INTEGER;
    expect(
      listed
        .filter((plugin) => plugin.onboarding?.optional !== true)
        .sort((left, right) => order(left) - order(right))
        .map((plugin) => plugin.id)
    ).toEqual(INFORMATION);
    expect(
      listed
        .filter((plugin) => plugin.onboarding?.optional === true)
        .sort((left, right) => order(left) - order(right))
        .map((plugin) => plugin.id)
    ).toEqual(OPTIONAL);
    const ticked = listed.filter((plugin) => plugin.onboarding?.selected === true).map((plugin) => plugin.id);
    expect([...ticked].sort()).toEqual([...TICKED].sort());
    for (const plugin of listed) {
      const block = plugin.onboarding!;
      expect(typeof block.title?.en, `${plugin.id} title.en`).toBe("string");
      expect(typeof block.title?.pt, `${plugin.id} title.pt`).toBe("string");
      expect((block.title!.en as string).length, `${plugin.id} title.en length`).toBeGreaterThan(0);
      expect((block.title!.en as string).length, `${plugin.id} title.en length`).toBeLessThanOrEqual(40);
      expect((block.title!.pt as string).length, `${plugin.id} title.pt length`).toBeGreaterThan(0);
      expect((block.title!.pt as string).length, `${plugin.id} title.pt length`).toBeLessThanOrEqual(40);
      if (block.optional === true) {
        expect(block.description, `${plugin.id} description`).toBeDefined();
      }
      if (block.description !== undefined) {
        expect(typeof block.description.en, `${plugin.id} description.en`).toBe("string");
        expect(typeof block.description.pt, `${plugin.id} description.pt`).toBe("string");
        expect((block.description.en as string).length, `${plugin.id} description.en length`).toBeGreaterThan(0);
        expect((block.description.en as string).length, `${plugin.id} description.en length`).toBeLessThanOrEqual(80);
        expect((block.description.pt as string).length, `${plugin.id} description.pt length`).toBeGreaterThan(0);
        expect((block.description.pt as string).length, `${plugin.id} description.pt length`).toBeLessThanOrEqual(80);
      }
    }
  });

  it("C15 a plugin that downloads says so", () => {
    const listed = new Map(
      pluginManifests()
        .filter((plugin) => plugin.onboarding !== undefined)
        .map((plugin) => [plugin.id, plugin.onboarding!])
    );
    const downloads = ["browser", "voice", "remote"];
    for (const id of downloads) {
      const text = listed.get(id)?.description;
      expect(String(text?.en), `${id} en says download`).toMatch(/download/i);
      expect(String(text?.pt), `${id} pt says download`).toMatch(/baix/i);
    }
    const office = listed.get("office")?.description;
    expect(String(office?.en), "office en says LibreOffice").toMatch(/libreoffice/i);
    expect(String(office?.pt), "office pt says LibreOffice").toMatch(/libreoffice/i);
    for (const id of OPTIONAL.filter((entry) => !downloads.includes(entry) && entry !== "office")) {
      const text = listed.get(id)?.description;
      for (const value of [String(text?.en ?? ""), String(text?.pt ?? "")]) {
        expect(value, `${id} neither downloads nor needs a program`).not.toMatch(/download|baix|libreoffice/i);
      }
    }
  });
});
