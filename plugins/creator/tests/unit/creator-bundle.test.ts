/**
 * @module harness-creator/tests/unit/creator-bundle.test
 * @summary Unit coverage for the merged creator plugin after SAA-2463 Phase 0.4:
 * the five first-party creator skills (rank 50), the async bundle contract, the
 * environment-boot decaf unlock through the injected decryptor, the reversible
 * effect set, theme/CSS, the package manifest, and the runtime no-with-ai
 * import boundary. Nest decorators are inert for this unit test.
 */

import { beforeEach, describe, expect, vi } from "vitest";
vi.mock("@decaf-ts/for-nest", () => ({ expose: () => () => undefined }));
vi.mock("@nestjs/common", () => {
  const methodDecorator =
    () =>
    (_target: unknown, _property: string, descriptor: PropertyDescriptor) =>
      descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Post: () => methodDecorator(),
    Body: () => () => undefined,
    Headers: () => () => undefined,
    Res: () => () => undefined,
  };
});

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import type { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk";
import {
  CREATOR_PLUGIN_ID,
  CREATOR_THEME,
  createCreatorBundle,
  type CreatorBundleContext,
} from "../../src/backend/bundle.js";
import {
  CREATOR_SKILL_RANK,
  createCreatorSkillProvider,
} from "../../src/backend/skill/index.js";
import {
  CREATOR_UNLOCK_SERVICE_KEY,
  CreatorUnlockService,
} from "../../src/backend/unlock/CreatorUnlockService.js";
import type { DecryptedTree } from "../../src/backend/unlock/crypto.js";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const CREATOR_SKILLS_ROOT = join(PACKAGE_ROOT, "skills", "creator");
const CONTENT_ROOT = join(PACKAGE_ROOT, "content", "decaf");
const THEME_PATH = join(PACKAGE_ROOT, "theme", "creator.css");
const DECAF_SKILL_COUNT = 118;
const GOOD_KEY = "bundle-good-key";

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

function makeTree(count = DECAF_SKILL_COUNT): DecryptedTree {
  const tree: DecryptedTree = new Map();
  for (let index = 0; index < count; index += 1) {
    const name = `skill-${index}`;
    tree.set(
      `${name}/SKILL.md`,
      [
        "---",
        `name: ${name}`,
        `description: synthetic ${name}`,
        "---",
        "",
        `Body ${name}`,
        "",
      ].join("\n")
    );
  }
  return tree;
}

function decryptAccepting(accepted: ReadonlyArray<string>) {
  return async (_root: string, key: string): Promise<DecryptedTree> => {
    if (!accepted.includes(key)) throw new Error("cannot decrypt");
    return makeTree();
  };
}

function resetUnlockSingleton(): void {
  Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY).lock();
}

function createFakeContext() {
  const effects: Array<() => void> = [];
  const providers: BundledSkillProvider[] = [];
  const themes: RecordedTheme[] = [];
  const controllers: Array<new (...args: never[]) => unknown> = [];
  let revision = 0;

  const context = {
    plugin: { directory: PACKAGE_ROOT },
    context: undefined,
    effects,
    providers,
    themes,
    controllers,
    effect<T extends () => void>(disposer: T): T {
      effects.push(disposer);
      return disposer;
    },
    registerSkillProvider(provider: BundledSkillProvider): () => void {
      providers.push(provider);
      revision += 1;
      return () => {
        const index = providers.indexOf(provider);
        if (index >= 0) {
          providers.splice(index, 1);
          revision += 1;
        }
      };
    },
    registerController(
      controller: new (...args: never[]) => unknown
    ): () => void {
      controllers.push(controller);
      return () => {
        const index = controllers.indexOf(controller);
        if (index >= 0) controllers.splice(index, 1);
      };
    },
    registerTheme(theme: RecordedTheme): () => void {
      themes.push(theme);
      return () => {
        const index = themes.indexOf(theme);
        if (index >= 0) themes.splice(index, 1);
      };
    },
    skills: {
      registerProvider(provider: BundledSkillProvider): () => void {
        return context.registerSkillProvider(provider);
      },
      revisionNumber(): number {
        return revision;
      },
    },
  };

  return {
    context,
    effects,
    providers,
    themes,
    controllers,
    get revision(): number {
      return revision;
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

function walkTsFiles(root: string): string[] {
  const files: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const child = join(directory, entry.name);
      if (entry.isDirectory()) visit(child);
      else if (entry.isFile() && entry.name.endsWith(".ts")) files.push(child);
    }
  };
  visit(root);
  return files;
}

beforeEach(() => {
  resetUnlockSingleton();
});

describe("creator skill providers", () => {
  it("discovers the five first-party creator skills at rank 50 and loads content", async () => {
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

    const loaded = await provider.load("creator-mode");
    expect(loaded).toBeDefined();
    expect(loaded?.name).toBe("creator-mode");
    expect((loaded?.content ?? "").trim().length).toBeGreaterThan(0);
  });
});

describe("creator bundle default catalog", () => {
  it("registers one five-skill provider, one controller, and one theme", async () => {
    const harness = createFakeContext();
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      environment: {},
    });

    await bundle.register(harness.context as unknown as CreatorBundleContext);

    expect(harness.providers).toHaveLength(1);
    expect(harness.providers[0].name).toBe("harness-creator");
    expect(harness.themes).toHaveLength(1);
    expect(harness.themes[0]).toBe(CREATOR_THEME);
    expect(harness.controllers).toHaveLength(1);
    expect(harness.effects).toHaveLength(4);

    const candidates = await harness.providers[0].discover();
    expect(candidates.map((candidate) => candidate.name).sort()).toEqual(
      CREATOR_SKILL_NAMES
    );

    while (harness.effects.length) harness.effects.pop()!();
    expect(harness.providers).toHaveLength(0);
    expect(harness.themes).toHaveLength(0);
    expect(harness.controllers).toHaveLength(0);
  });
});

describe("creator bundle environment unlock", () => {
  it("env-unlocks both providers + controller and reports a key-free status", async () => {
    const sentinelKey = `SENTINEL_GOOD_${Date.now()}`;
    const harness = createFakeContext();
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      contentRoot: CONTENT_ROOT,
      environment: { CREATOR__WITH_AI__KEY: sentinelKey },
      decryptTree: decryptAccepting([sentinelKey]),
    });

    await bundle.register(harness.context as unknown as CreatorBundleContext);

    expect(harness.providers.map((provider) => provider.name).sort()).toEqual([
      "harness-creator",
      "harness-creator-decaf",
    ]);
    const decaf = harness.providers.find(
      (provider) => provider.name === "harness-creator-decaf"
    );
    expect(decaf?.name).toBe("harness-creator-decaf");
    const decafCandidates = await decaf!.discover();
    expect(decafCandidates).toHaveLength(DECAF_SKILL_COUNT);
    for (const candidate of decafCandidates) {
      expect(candidate.rank).toBe(60);
      expect(candidate.source).toBe("custom");
    }

    expect(harness.controllers).toHaveLength(1);
    expect(harness.effects).toHaveLength(4);
    expect(harness.revision).toBeGreaterThanOrEqual(2);

    const status = Service.get<CreatorUnlockService>(
      CREATOR_UNLOCK_SERVICE_KEY
    ).status();
    expect(status).toMatchObject({
      unlocked: true,
      provider: "harness-creator-decaf",
      skills: DECAF_SKILL_COUNT,
      source: "env",
      revision: harness.revision,
    });
    expect(JSON.stringify(status)).not.toContain(sentinelKey);
    for (const candidate of decafCandidates) {
      expect(JSON.stringify(candidate)).not.toContain(sentinelKey);
    }

    while (harness.effects.length) harness.effects.pop()!();
    expect(harness.providers).toHaveLength(0);
    expect(harness.controllers).toHaveLength(0);
    expect(
      Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY).status()
        .unlocked
    ).toBe(false);
    expect(JSON.stringify(status)).not.toContain(sentinelKey);
  });

  it("stays at the five creator skills when CREATOR__WITH_AI__ENABLED is false", async () => {
    const harness = createFakeContext();
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      contentRoot: CONTENT_ROOT,
      environment: {
        CREATOR__WITH_AI__ENABLED: "false",
        CREATOR__WITH_AI__KEY: GOOD_KEY,
      },
      decryptTree: decryptAccepting([GOOD_KEY]),
    });

    await bundle.register(harness.context as unknown as CreatorBundleContext);

    expect(harness.providers).toHaveLength(1);
    expect(harness.providers[0].name).toBe("harness-creator");
    expect(harness.effects).toHaveLength(4);
  });

  it("does not throw and stays at five skills when the env key is wrong", async () => {
    const sentinel = `SENTINEL_WRONG_${Date.now()}`;
    const harness = createFakeContext();
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      contentRoot: CONTENT_ROOT,
      environment: { CREATOR__WITH_AI__KEY: sentinel },
      decryptTree: decryptAccepting([GOOD_KEY]),
    });

    await expect(
      bundle.register(harness.context as unknown as CreatorBundleContext)
    ).resolves.toBeUndefined();
    expect(harness.providers).toHaveLength(1);
    expect(harness.providers[0].name).toBe("harness-creator");
    expect(harness.effects).toHaveLength(4);
  });
});

describe("creator bundle missing skills directory", () => {
  it("registers without throwing when the creator skills root is absent", async () => {
    const harness = createFakeContext();
    const bundle = createCreatorBundle({
      creatorSkillsRoot: join(PACKAGE_ROOT, "skills-does-not-exist"),
      environment: {},
    });

    await expect(
      bundle.register(harness.context as unknown as CreatorBundleContext)
    ).resolves.toBeUndefined();
    expect(harness.providers).toHaveLength(1);
    expect(harness.providers[0].name).toBe("harness-creator");
    expect(harness.themes).toHaveLength(1);
  });
});

describe("creator theme data", () => {
  it("declares the frozen creator theme contribution", () => {
    expect(CREATOR_PLUGIN_ID).toBe("creator");
    expect(CREATOR_THEME).toEqual({
      kind: "theme",
      id: "creator",
      name: "creator",
      description: "Creator console visual theme.",
      stylesheets: ["./theme/creator.css"],
    });
  });

  it("passes the theme through effect during bundle registration", async () => {
    const harness = createFakeContext();
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      environment: {},
    });

    await bundle.register(harness.context as unknown as CreatorBundleContext);

    expect(harness.themes).toHaveLength(1);
    expect(harness.themes[0]).toBe(CREATOR_THEME);

    while (harness.effects.length) harness.effects.pop()!();
    expect(harness.providers).toHaveLength(0);
    expect(harness.themes).toHaveLength(0);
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
        token.startsWith("--dcf-alias-") || token.startsWith("--dsh-")
      ).toBe(true);
    }

    expect(css).toContain('[data-plugin-id="creator"]');
    expect(css).not.toMatch(
      /data-harness-plugin-theme\s*=\s*["']creator-full["']/
    );
  });
});

describe("creator manifest", () => {
  const manifest = JSON.parse(
    readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")
  );

  it("declares the merged 0.4.0 creator package with controller capability", () => {
    const plugin = manifest.decaf.plugin;

    expect(manifest.name).toBe("@decaf-ts/harness-creator");
    expect(manifest.version).toBe("0.4.1-0");
    expect(manifest.private).not.toBe(true);
    expect(plugin.apiVersion).toBe(2);
    expect(plugin.id).toBe("creator");
    expect(plugin.capabilities).toEqual(
      expect.arrayContaining(["skills", "theme", "controllers"])
    );
    expect(plugin.entry).toBe("./dist/index.js");
  });

  it("ships the creator skills, content, dist, and theme but not the bare skills tree", () => {
    expect(manifest.files).toEqual(
      expect.arrayContaining(["dist", "skills/creator", "content", "theme"])
    );
    expect(manifest.files).not.toContain("skills");
  });

  it("keeps with-ai as a devDependency plus an optional peer, never a runtime dependency", () => {
    expect(manifest.dependencies?.["@decaf-ts/with-ai"]).toBeUndefined();
    expect(
      manifest.optionalDependencies?.["@decaf-ts/with-ai"]
    ).toBeUndefined();
    expect(manifest.devDependencies?.["@decaf-ts/with-ai"]).toBe("2.11.0");
    expect(manifest.peerDependencies?.["@decaf-ts/with-ai"]).toBe("2.11.0");
    expect(manifest.peerDependenciesMeta?.["@decaf-ts/with-ai"]?.optional).toBe(
      true
    );
  });

  it("declares @decaf-ts/crypto as a runtime dependency", () => {
    expect(manifest.dependencies?.["@decaf-ts/crypto"]).toBeDefined();
  });

  it("carries no creator-full identity or path", () => {
    expect(JSON.stringify(manifest)).not.toMatch(/creator-full/i);
  });
});

describe("creator runtime import boundary", () => {
  const backendRoot = join(PACKAGE_ROOT, "src", "backend");

  it("never imports @decaf-ts/with-ai from backend runtime source", () => {
    for (const file of walkTsFiles(backendRoot)) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(/@decaf-ts\/with-ai/);
    }
  });

  it("decrypts runtime payloads through @decaf-ts/crypto", () => {
    const cryptoSource = readFileSync(
      join(backendRoot, "unlock", "crypto.ts"),
      "utf8"
    );
    expect(cryptoSource).toMatch(/@decaf-ts\/crypto/);
    expect(cryptoSource).not.toMatch(/@decaf-ts\/with-ai/);
  });
});
