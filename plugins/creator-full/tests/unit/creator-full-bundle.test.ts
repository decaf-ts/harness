/**
 * @module harness-creator-full/tests/unit/creator-full-bundle.test
 * @summary Unit coverage for the full creator plugin: creator and decaf skill
 * providers, full catalog, absent-decaf fallback, theme data, CSS contract,
 * manifest, cross-package skill parity, and decaf skill materialization.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BundledSkillProvider } from "@decaf-ts/integrations/plugins/sdk";
import {
  CREATOR_FULL_THEME,
  creatorFullBundle,
  createCreatorFullBundle,
} from "../../src/backend/bundle.js";
import {
  CREATOR_SKILL_RANK,
  DECAF_SKILL_RANK,
  createCreatorSkillProvider,
  createDecafSkillProvider,
} from "../../src/backend/skill/index.js";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const HARNESS_ROOT = resolve(PACKAGE_ROOT, "../..");
const LEAN_ROOT = resolve(PACKAGE_ROOT, "../creator");
const CREATOR_SKILLS_ROOT = join(PACKAGE_ROOT, "skills", "creator");
const DECAF_SKILLS_ROOT = join(PACKAGE_ROOT, "skills", "decaf");
const FULL_THEME_PATH = join(PACKAGE_ROOT, "theme", "creator-full.css");
const DECAF_SKILLS_EXIST = existsSync(DECAF_SKILLS_ROOT);
const DECAF_SKILL_COUNT = 118;

const CREATOR_SKILL_NAMES = [
  "creator-mode",
  "harness-plugin-publish",
  "harness-provider",
  "harness-theme",
  "harness-ui-contrib",
].sort();

interface RecordedTheme {
  kind?: string;
  id?: string;
  name?: string;
  stylesheets?: string[];
}

function createFakeContext() {
  const effects: Array<() => void> = [];
  const providers: BundledSkillProvider[] = [];
  const themes: RecordedTheme[] = [];

  return {
    plugin: { directory: PACKAGE_ROOT },
    effects,
    providers,
    themes,
    effect<T extends () => void>(disposer: T): T {
      effects.push(disposer);
      return disposer;
    },
    registerSkillProvider(provider: BundledSkillProvider): () => void {
      providers.push(provider);
      return () => {
        const index = providers.indexOf(provider);
        if (index >= 0) providers.splice(index, 1);
      };
    },
    registerTheme(theme: RecordedTheme): () => void {
      themes.push(theme);
      return () => {
        const index = themes.indexOf(theme);
        if (index >= 0) themes.splice(index, 1);
      };
    },
  };
}

function readThemeBlock(css: string, id: string): string {
  const match = css.match(
    new RegExp(
      `:root\\[data-harness-plugin-theme="${id}"\\]\\s*\\{([\\s\\S]*?)\\}`
    )
  );
  expect(match).not.toBeNull();
  return match ? match[1] : "";
}

function declaredTokens(block: string): string[] {
  return [...block.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((match) => match[1]);
}

function findFiles(
  root: string,
  predicate: (path: string) => boolean
): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const entryPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath);
      } else if (entry.isFile() && predicate(entryPath)) {
        found.push(entryPath);
      }
    }
  };
  walk(root);
  return found;
}

const decafIt = DECAF_SKILLS_EXIST ? it : it.skip;

describe("creator-full skill providers", () => {
  it("discovers the five creator skills at rank 50", async () => {
    const provider = createCreatorSkillProvider(CREATOR_SKILLS_ROOT);

    expect(CREATOR_SKILL_RANK).toBe(50);
    expect(provider.name).toBe("harness-creator");

    const candidates = await provider.discover();
    expect(candidates).toHaveLength(5);
    expect(candidates.map((candidate) => candidate.name).sort()).toEqual(
      CREATOR_SKILL_NAMES
    );
    for (const candidate of candidates) {
      expect(candidate.rank).toBe(50);
    }
  });

  decafIt("discovers the materialized decaf skills at rank 60", async () => {
    const provider = createDecafSkillProvider(DECAF_SKILLS_ROOT);

    expect(DECAF_SKILL_RANK).toBe(60);
    expect(provider.name).toBe("harness-creator-decaf");

    const candidates = await provider.discover();
    expect(candidates).toHaveLength(DECAF_SKILL_COUNT);
    for (const candidate of candidates) {
      expect(candidate.rank).toBe(60);
    }
  });
});

describe("creator-full catalog", () => {
  it("registers the creator provider and, when present, the decaf provider", async () => {
    const context = createFakeContext();

    creatorFullBundle.register(context as never);

    const creatorProviders = context.providers.filter(
      (provider) => provider.name === "harness-creator"
    );
    expect(creatorProviders).toHaveLength(1);

    const creatorCandidates = await creatorProviders[0].discover();
    expect(creatorCandidates).toHaveLength(5);
    expect(creatorCandidates.map((candidate) => candidate.name).sort()).toEqual(
      CREATOR_SKILL_NAMES
    );

    if (DECAF_SKILLS_EXIST) {
      expect(context.providers).toHaveLength(2);

      const decafProvider = context.providers.find(
        (provider) => provider.name === "harness-creator-decaf"
      );
      expect(decafProvider).toBeDefined();

      const decafCandidates = await decafProvider!.discover();
      expect(decafCandidates).toHaveLength(DECAF_SKILL_COUNT);

      const allNames = new Set<string>([
        ...creatorCandidates.map((candidate) => candidate.name),
        ...decafCandidates.map((candidate) => candidate.name),
      ]);
      expect(allNames.size).toBe(5 + DECAF_SKILL_COUNT);
    } else {
      expect(context.providers).toHaveLength(1);
      expect(
        context.providers.some(
          (provider) => provider.name === "harness-creator-decaf"
        )
      ).toBe(false);
    }
  });
});

describe("creator-full absent decaf fallback", () => {
  it("registers only the creator provider and the theme without throwing", () => {
    const context = createFakeContext();
    const bundle = createCreatorFullBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      decafSkillsRoot: join(PACKAGE_ROOT, "skills", "decaf-does-not-exist"),
    });

    expect(() => bundle.register(context as never)).not.toThrow();
    expect(context.providers).toHaveLength(1);
    expect(context.providers[0].name).toBe("harness-creator");
    expect(
      context.providers.some(
        (provider) => provider.name === "harness-creator-decaf"
      )
    ).toBe(false);
    expect(context.themes).toHaveLength(1);
    expect(context.themes[0]).toBe(CREATOR_FULL_THEME);
  });
});

describe("creator-full theme data and CSS contract", () => {
  it("declares the frozen creator-full theme contribution", () => {
    expect(CREATOR_FULL_THEME).toEqual({
      kind: "theme",
      id: "creator-full",
      name: "creator-full",
      stylesheets: ["./theme/creator-full.css"],
    });

    const context = createFakeContext();
    creatorFullBundle.register(context as never);
    expect(context.themes).toHaveLength(1);
    expect(context.themes[0]).toBe(CREATOR_FULL_THEME);
  });

  it("scopes only alias and design-system tokens to the creator-full theme", () => {
    expect(existsSync(FULL_THEME_PATH)).toBe(true);
    const css = readFileSync(FULL_THEME_PATH, "utf8");

    expect(css).toContain(':root[data-harness-plugin-theme="creator-full"]');

    const tokens = declaredTokens(readThemeBlock(css, "creator-full"));
    expect(tokens.length).toBeGreaterThan(0);
    for (const token of tokens) {
      expect(
        token.startsWith("--dsw-alias-") || token.startsWith("--dsh-")
      ).toBe(true);
    }

    expect(css).toContain('[data-plugin-id="creator-full"]');
  });
});

describe("creator-full manifest", () => {
  it("is private, declares the full plugin metadata, and keeps with-ai dev-only", () => {
    const manifest = JSON.parse(
      readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")
    );
    const plugin = manifest.decaf.harness.plugin;

    expect(manifest.private).toBe(true);
    expect(plugin.id).toBe("creator-full");
    expect(plugin.capabilities).toContain("skills");
    expect(plugin.entry).toBe("./dist/index.js");
    expect(manifest.dependencies?.["@decaf-ts/with-ai"]).toBeUndefined();
    expect(manifest.devDependencies?.["@decaf-ts/with-ai"]).toBeDefined();

    const leanManifest = JSON.parse(
      readFileSync(join(LEAN_ROOT, "package.json"), "utf8")
    );
    expect(leanManifest.decaf.harness.plugin.id).not.toBe(plugin.id);
  });
});

describe("creator-full cross-package creator skills", () => {
  it("keeps the five creator SKILL.md files byte-identical across the lean and full packages", () => {
    for (const name of CREATOR_SKILL_NAMES) {
      const lean = readFileSync(join(LEAN_ROOT, "skills", name, "SKILL.md"));
      const full = readFileSync(
        join(CREATOR_SKILLS_ROOT, name, "SKILL.md")
      );

      expect(lean.equals(full)).toBe(true);
    }
  });
});

describe("creator-full decaf materialization", () => {
  decafIt("materializes exactly 118 skills with no encrypted files and is git-ignored", () => {
    const skillDirectories = readdirSync(DECAF_SKILLS_ROOT, {
      withFileTypes: true,
    }).filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(DECAF_SKILLS_ROOT, entry.name, "SKILL.md"))
    );
    expect(skillDirectories).toHaveLength(DECAF_SKILL_COUNT);

    const encrypted = findFiles(DECAF_SKILLS_ROOT, (path) =>
      path.endsWith(".enc")
    );
    expect(encrypted).toHaveLength(0);

    const ignored = execFileSync(
      "git",
      ["check-ignore", "plugins/creator-full/skills/decaf"],
      { cwd: HARNESS_ROOT, encoding: "utf8" }
    );
    expect(ignored).toContain("plugins/creator-full/skills/decaf");
  });
});
