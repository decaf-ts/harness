/**
 * @module harness-creator/tests/unit/creator-bundle.test
 * @summary Unit coverage for the lean creator plugin: skill provider discovery,
 * catalog registration, theme contribution, CSS contract, and package manifest.
 */

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BundledSkillProvider } from "@decaf-ts/integrations/plugins/sdk";
import {
  CREATOR_THEME,
  creatorBundle,
  createCreatorBundle,
} from "../../src/backend/bundle.js";
import {
  CREATOR_SKILL_RANK,
  createCreatorSkillProvider,
} from "../../src/backend/skill/index.js";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const SKILLS_ROOT = join(PACKAGE_ROOT, "skills");
const THEME_PATH = join(PACKAGE_ROOT, "theme", "creator.css");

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

describe("creator skill provider", () => {
  it("discovers the five creator skills at rank 50 and loads skill content", async () => {
    const provider = createCreatorSkillProvider(SKILLS_ROOT);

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

    const loaded = await provider.load("creator-mode");
    expect(loaded).toBeDefined();
    expect(loaded?.name).toBe("creator-mode");
    expect((loaded?.content ?? "").trim().length).toBeGreaterThan(0);
  });
});

describe("creator bundle catalog", () => {
  it("registers exactly one five-skill provider and no decaf provider", async () => {
    const context = createFakeContext();

    creatorBundle.register(context as never);

    expect(context.providers).toHaveLength(1);
    expect(context.providers[0].name).toBe("harness-creator");

    const candidates = await context.providers[0].discover();
    expect(candidates).toHaveLength(5);

    const names = candidates.map((candidate) => candidate.name).sort();
    expect(names).toEqual(CREATOR_SKILL_NAMES);
    for (const name of names) {
      expect(CREATOR_SKILL_NAMES).toContain(name);
    }

    expect(
      context.providers.some(
        (provider) => provider.name === "harness-creator-decaf"
      )
    ).toBe(false);
  });
});

describe("creator theme data", () => {
  it("declares the frozen creator theme contribution", () => {
    expect(CREATOR_THEME).toEqual({
      kind: "theme",
      id: "creator",
      name: "creator",
      stylesheets: ["./theme/creator.css"],
    });
  });

  it("passes the theme through effect during bundle registration", () => {
    const context = createFakeContext();

    creatorBundle.register(context as never);

    expect(context.themes).toHaveLength(1);
    expect(context.themes[0]).toBe(CREATOR_THEME);
    expect(context.effects).toHaveLength(2);

    for (const dispose of context.effects) dispose();
    expect(context.providers).toHaveLength(0);
    expect(context.themes).toHaveLength(0);
  });
});

describe("creator CSS contract", () => {
  it("scopes only alias and design-system tokens to the creator theme", () => {
    expect(existsSync(THEME_PATH)).toBe(true);
    const css = readFileSync(THEME_PATH, "utf8");

    expect(css).toContain(':root[data-harness-plugin-theme="creator"]');

    const tokens = declaredTokens(readThemeBlock(css, "creator"));
    expect(tokens.length).toBeGreaterThan(0);
    for (const token of tokens) {
      expect(
        token.startsWith("--dsw-alias-") || token.startsWith("--dsh-")
      ).toBe(true);
    }

    expect(css).toContain('[data-plugin-id="creator"]');
    expect(css).not.toMatch(
      /data-harness-plugin-theme\s*=\s*["']creator-full["']/
    );
  });
});

describe("creator manifest", () => {
  it("declares the lean plugin metadata and omits the with-ai dependency", () => {
    const manifest = JSON.parse(
      readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")
    );
    const plugin = manifest.decaf.harness.plugin;

    expect(manifest.name).toBe("@decaf-ts/harness-creator");
    expect(manifest.version).toBe("0.1.0");
    expect(plugin.apiVersion).toBe(2);
    expect(plugin.id).toBe("creator");
    expect(plugin.capabilities).toContain("skills");
    expect(plugin.entry).toBe("./dist/index.js");
    expect(manifest.files).toEqual(
      expect.arrayContaining(["dist", "skills", "theme"])
    );
    expect(manifest.dependencies?.["@decaf-ts/with-ai"]).toBeUndefined();
    expect(manifest.devDependencies?.["@decaf-ts/with-ai"]).toBeUndefined();
  });
});

describe("creator bundle missing skills directory", () => {
  it("registers without throwing when the skills root is absent", () => {
    const context = createFakeContext();
    const bundle = createCreatorBundle({
      skillsRoot: join(PACKAGE_ROOT, "skills-does-not-exist"),
    });

    expect(() => bundle.register(context as never)).not.toThrow();
    expect(context.providers).toHaveLength(1);
    expect(context.themes).toHaveLength(1);
  });
});
