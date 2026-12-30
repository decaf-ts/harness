/**
 * @module harness-creator/tests/unit/creator-console-redaction.test
 * @summary Unit coverage for the SAA-3351 creator console primitives: secret
 * collection and redaction, secret-reference scanning, planner validation and
 * inference, plan hashing, and sandbox path/diff safety.
 */

import { describe, expect } from "vitest";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  REDACTED,
  collectSecretEnvironmentValues,
  redactDeep,
  redactSecrets,
  scanSecrets,
  secretReferences,
} from "../../src/backend/console/redaction.js";
import {
  buildPlan,
  derivePluginName,
  normalizeAction,
  normalizeRegistry,
  optionalString,
  parsePackageName,
  requiredPrompt,
  validatePackageName,
} from "../../src/backend/console/planner.js";
import {
  confineSource,
  diffTrees,
  ensureInside,
  validatePackage,
  workspacePaths,
} from "../../src/backend/console/sandbox.js";
import {
  asCreatorPipelineError,
  CreatorBuildError,
  CreatorPipelineError,
} from "../../src/backend/console/errors.js";

const SENTINEL = "SENTINEL_UNIT_KEY_a1b2c3d4e5";
const SK_TOKEN = `sk-${"Z9y8X7w6V5u4T3s2R1q0".repeat(2)}`;

describe("creator console redaction", () => {
  it("redacts env values, provider tokens, and assigned secrets", () => {
    const redacted = redactSecrets(
      `token ${SK_TOKEN} env ${SENTINEL} password="hunter2hunter2"`,
      { MY_KEY: SENTINEL }
    );

    expect(redacted).not.toContain(SENTINEL);
    expect(redacted).not.toContain(SK_TOKEN);
    expect(redacted).not.toContain("hunter2hunter2");
    expect(redacted).toContain(REDACTED);
  });

  it("only collects plausible secret env values and orders them longest first", () => {
    const values = collectSecretEnvironmentValues({
      MY_KEY: SENTINEL,
      OTHER_SECRET: "another-long-secret-value",
      SHORT_TOKEN: "abc",
      NOT_A_VALUE: "true",
      PLAIN_NAME: "ordinary-value-that-is-long",
    });

    expect(values).toEqual([SENTINEL, "another-long-secret-value"]);
    expect(values).not.toContain("abc");
    expect(values).not.toContain("ordinary-value-that-is-long");
  });

  it("extracts env and secret references sorted and unique", () => {
    expect(
      secretReferences(
        "use ${env:MY_KEY} and ${env:MY_KEY} plus secret://vault/db and ${env:OTHER}"
      )
    ).toEqual(["env:MY_KEY", "env:OTHER", "secret:vault/db"]);
  });

  it("reports found secret kinds and references", () => {
    const scan = scanSecrets(
      `sk token ${SK_TOKEN} password=abcdef123 and \${env:MY_KEY}`,
      { MY_KEY: SENTINEL }
    );

    expect(scan.found).toBe(true);
    expect(scan.kinds).toEqual(
      expect.arrayContaining(["openai-key", "assigned-secret"])
    );
    expect(scan.secretReferences).toEqual(["env:MY_KEY"]);
  });

  it("redacts nested objects and arrays deeply", () => {
    const redacted = redactDeep(
      {
        prompt: `env ${SENTINEL}`,
        nested: [{ note: `again ${SENTINEL}` }],
      },
      { MY_KEY: SENTINEL }
    );

    expect(JSON.stringify(redacted)).not.toContain(SENTINEL);
    expect(redacted.prompt).toContain(REDACTED);
    expect(redacted.nested[0].note).toContain(REDACTED);
  });
});

describe("creator assignment-form secret references (SAA-3423)", () => {
  it("keeps a standalone ${env:NAME} reference", () => {
    const redacted = redactSecrets("use ${env:MY_KEY} here", {});
    expect(redacted).toContain("${env:MY_KEY}");
    expect(redacted).not.toContain(REDACTED);
  });

  it("keeps a standalone secret://path reference", () => {
    const redacted = redactSecrets("use secret://vault/db here", {});
    expect(redacted).toContain("secret://vault/db");
    expect(redacted).not.toContain(REDACTED);
  });

  it("keeps env and secret references in assignment form", () => {
    const assignment = redactSecrets(
      "api_key: ${env:MY_KEY}\npassword=secret://vault/db",
      {}
    );
    expect(assignment).toContain("${env:MY_KEY}");
    expect(assignment).toContain("secret://vault/db");
    expect(assignment).not.toContain(REDACTED);
  });

  it("still redacts a real assigned secret while keeping a reference", () => {
    const redacted = redactSecrets(
      "api_key: ${env:MY_KEY}\npassword=secret://vault/db\ntoken=abcd1234efgh",
      {}
    );
    expect(redacted).toContain("${env:MY_KEY}");
    expect(redacted).toContain("secret://vault/db");
    expect(redacted).toContain(`token=${REDACTED}`);
    expect(redacted).not.toContain("abcd1234efgh");
  });

  it("reports the references from assignment-form text", () => {
    expect(
      secretReferences("api_key: ${env:MY_KEY} and password=secret://vault/db")
    ).toEqual(["env:MY_KEY", "secret:vault/db"]);
  });

  it("populates plan.secretReferences for an assignment-form env reference", () => {
    const plan = buildPlan(
      {
        prompt:
          "add the assign-demo plugin and configure api_key: ${env:MY_KEY}",
        action: "install",
        pluginName: "assign-demo",
        sourceKind: "scaffold",
        createdAt: 1_700_000_000_000,
      },
      {}
    );

    expect(plan.secretReferences).toEqual(["env:MY_KEY"]);
    expect(JSON.stringify(plan)).not.toContain("${env:MY_KEY}");
    expect(JSON.stringify(plan)).not.toContain(REDACTED);
  });
});

describe("creator anchored secret env-name matching (SAA-3423)", () => {
  const benign = {
    AUTHOR: "Georgia OKeefe named author",
    HARNESS_URL: "http://harness.example.local:8080",
    DATABASE_URL: "postgres://db.internal:5432/app",
    OAUTH_ISSUER: "https://issuer.example.com/realms/main",
    TOKENIZER: "bert-base-uncased-tokenizer-model",
    MONKEY: "curious-george-the-monkey",
  };

  it("does not collect or redact benign names that only look secret-ish", () => {
    expect(collectSecretEnvironmentValues(benign)).toEqual([]);

    for (const value of Object.values(benign)) {
      const redacted = redactSecrets(
        `the configured value is ${value} and must stay`,
        benign
      );
      expect(redacted).toContain(value);
      expect(redacted).not.toContain(REDACTED);
    }
  });

  const genuine = {
    API_KEY: "supersecretapikeyvalue",
    DB_PASSWORD: "dbpasswordvalue01",
    CLIENT_SECRET: "clientsecretvalue01",
    AUTH_TOKEN: "authtokenvalue0123",
  };

  it("collects genuine secret names and redacts their values", () => {
    expect(collectSecretEnvironmentValues(genuine)).toEqual([
      "supersecretapikeyvalue",
      "clientsecretvalue01",
      "authtokenvalue0123",
      "dbpasswordvalue01",
    ]);

    for (const value of Object.values(genuine)) {
      const redacted = redactSecrets(
        `the configured value is ${value} and must go`,
        genuine
      );
      expect(redacted).not.toContain(value);
      expect(redacted).toContain(REDACTED);
    }
  });
});

describe("creator console planner", () => {
  it("validates required prompts and optional strings", () => {
    expect(requiredPrompt("  add a plugin  ")).toBe("add a plugin");
    expect(() => requiredPrompt(undefined)).toThrow(CreatorPipelineError);
    expect(() => requiredPrompt("   ")).toThrow(CreatorPipelineError);
    expect(() => requiredPrompt("x".repeat(4001))).toThrow(CreatorPipelineError);
    expect(optionalString(undefined, "field", 10)).toBeUndefined();
    expect(optionalString("  value  ", "field", 10)).toBe("value");
    expect(() => optionalString("x".repeat(11), "field", 10)).toThrow(
      CreatorPipelineError
    );
  });

  it("normalizes actions explicitly and from prompt hints", () => {
    expect(normalizeAction("update", "anything")).toBe("update");
    expect(() => normalizeAction("enable", "anything")).toThrow(
      CreatorPipelineError
    );
    expect(normalizeAction(undefined, "remove the acme plugin")).toBe("remove");
    expect(normalizeAction(undefined, "upgrade the acme plugin")).toBe("update");
    expect(normalizeAction(undefined, "add the acme plugin")).toBe("install");
  });

  it("accepts http(s) registries without credentials", () => {
    expect(normalizeRegistry("https://registry.example.com")).toBe(
      "https://registry.example.com"
    );
    expect(normalizeRegistry(undefined)).toBeUndefined();
    expect(() => normalizeRegistry("ftp://registry.example.com")).toThrow(
      CreatorPipelineError
    );
    expect(() =>
      normalizeRegistry("https://user:pass@registry.example.com")
    ).toThrow(CreatorPipelineError);
  });

  it("validates and parses package names", () => {
    expect(validatePackageName("acme-plugin")).toBe("acme-plugin");
    expect(validatePackageName("@scope/acme-plugin")).toBe("@scope/acme-plugin");
    expect(() => validatePackageName("Acme Plugin")).toThrow(
      CreatorPipelineError
    );
    expect(parsePackageName("acme-plugin@1.2.3")).toBe("acme-plugin");
    expect(parsePackageName("@scope/acme@1.2.3")).toBe("@scope/acme");
  });

  it("derives plugin names from a target or the prompt, and requires one for remove/update", () => {
    expect(derivePluginName("anything", "acme@1.0.0", "install")).toBe("acme");
    expect(derivePluginName("add the prompt-demo plugin", undefined, "install")).toBe(
      "prompt-demo"
    );
    expect(() => derivePluginName("do something", undefined, "remove")).toThrow(
      CreatorPipelineError
    );
  });

  it("builds a redacted, deterministic plan carrying secret references", () => {
    const input = {
      prompt: `add the plan-demo plugin using ${SK_TOKEN} and \${env:MY_KEY}`,
      action: "install" as const,
      pluginName: "plan-demo",
      sourceKind: "scaffold" as const,
      createdAt: 1_700_000_000_000,
    };
    const first = buildPlan(input);
    const second = buildPlan(input);

    expect(first.planHash).toBe(second.planHash);
    expect(first.secretReferences).toEqual(["env:MY_KEY"]);
    expect(JSON.stringify(first)).not.toContain(SK_TOKEN);
    expect(first.summary).toContain("plan-demo");
    expect(first.steps.map((step) => step.id)).toContain("approve");
    expect(first.risks.length).toBeGreaterThan(0);
  });
});

describe("creator console sandbox safety", () => {
  it("confines paths to a root and rejects escapes", () => {
    const root = join(tmpdir(), "creator-sandbox-root");
    expect(ensureInside(root, join(root, "a", "b"))).toBe(
      join(root, "a", "b")
    );
    expect(() => ensureInside(root, join(root, "..", "escape"))).toThrow(
      /escapes the sandbox root/
    );
  });

  it("rejects unsafe request workspace tokens", () => {
    const settings = {
      sandboxRoot: join(tmpdir(), "creator-sandbox-root"),
      sourceRoots: "",
      maxFiles: 10,
      maxFileBytes: 1000,
      maxSnapshotBytes: 10_000,
    };
    const paths = workspacePaths(settings, "request-123");
    expect(paths.requestRoot.endsWith("request-123")).toBe(true);
    expect(() => workspacePaths(settings, "../escape")).toThrow(
      /safe workspace token/
    );
  });

  it("confines a local source to the configured source roots", async () => {
    const root = await fs.mkdtemp(join(tmpdir(), "creator-source-root-"));
    const outside = await fs.mkdtemp(join(tmpdir(), "creator-source-outside-"));
    try {
      const inside = join(root, "package");
      await fs.mkdir(inside, { recursive: true });
      const settings = {
        sandboxRoot: root,
        sourceRoots: root,
        maxFiles: 10,
        maxFileBytes: 1000,
        maxSnapshotBytes: 10_000,
      };

      await expect(confineSource(settings, inside)).resolves.toBeDefined();
      await expect(confineSource(settings, outside)).rejects.toBeInstanceOf(
        CreatorPipelineError
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
      await fs.rm(outside, { recursive: true, force: true });
    }
  });

  it("computes added, changed, and removed diff entries", () => {
    const before = {
      files: new Map([
        ["a.ts", { size: 1, sha256: "a1" }],
        ["b.ts", { size: 1, sha256: "b1" }],
      ]),
      truncated: false,
    };
    const after = {
      files: new Map([
        ["b.ts", { size: 2, sha256: "b2" }],
        ["c.ts", { size: 1, sha256: "c1" }],
      ]),
      truncated: false,
    };

    const diff = diffTrees(before, after, "update", "installed");

    expect(diff.base).toBe("installed");
    expect(diff.added).toBe(1);
    expect(diff.changed).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.entries.map((entry) => [entry.path, entry.kind])).toEqual([
      ["a.ts", "removed"],
      ["b.ts", "changed"],
      ["c.ts", "added"],
    ]);
  });
});

describe("creator console typed error redaction", () => {
  it("redacts a typed pipeline error's message without changing its type, name, or code", () => {
    const environment = { MY_KEY: SENTINEL };
    const original = new CreatorBuildError(
      `the build echoed token ${SK_TOKEN} and env value ${SENTINEL}`
    );

    const normalized = asCreatorPipelineError(
      original,
      "Failed to plan the creator request",
      environment
    );

    expect(normalized).toBeInstanceOf(CreatorBuildError);
    expect(normalized).toBeInstanceOf(CreatorPipelineError);
    expect(normalized.name).toBe(original.name);
    expect(normalized.code).toBe(original.code);
    expect(normalized.code).toBe(422);
    expect(normalized.message).toContain(REDACTED);
    expect(normalized.message).not.toContain(SK_TOKEN);
    expect(normalized.message).not.toContain(SENTINEL);
  });

  it("redacts a secret-bearing missing source path in confineSource", async () => {
    const environment = { MY_KEY: SENTINEL };
    const missing = join(
      tmpdir(),
      "creator-secret-source",
      SK_TOKEN,
      SENTINEL,
      "missing-package"
    );
    const settings = {
      sandboxRoot: join(tmpdir(), "creator-sandbox-root"),
      sourceRoots: "",
      maxFiles: 10,
      maxFileBytes: 1000,
      maxSnapshotBytes: 10_000,
    };

    const error = await confineSource(settings, missing, environment).catch(
      (reason) => reason
    );

    expect(error).toBeInstanceOf(CreatorBuildError);
    const message = String((error as Error).message);
    expect(message).toContain(REDACTED);
    expect(message).not.toContain(SK_TOKEN);
    expect(message).not.toContain(SENTINEL);
  });

  it("redacts a secret-bearing manifest entry and bundle in validatePackage", async () => {
    const environment = { MY_KEY: SENTINEL };
    const root = await fs.mkdtemp(join(tmpdir(), "creator-secret-manifest-"));
    try {
      const entryDir = join(root, "entry-package");
      await fs.mkdir(entryDir, { recursive: true });
      await fs.writeFile(
        join(entryDir, "package.json"),
        `${JSON.stringify(
          {
            name: "secret-entry-demo",
            version: "0.1.0",
            type: "module",
            decaf: {
              plugin: {
                apiVersion: 2,
                entry: `./dist/${SK_TOKEN}-${SENTINEL}.js`,
              },
            },
          },
          null,
          2
        )}\n`
      );

      const entryError = await validatePackage(entryDir, environment).catch(
        (reason) => reason
      );
      expect(entryError).toBeInstanceOf(CreatorBuildError);
      const entryMessage = String((entryError as Error).message);
      expect(entryMessage).toContain(REDACTED);
      expect(entryMessage).not.toContain(SK_TOKEN);
      expect(entryMessage).not.toContain(SENTINEL);

      const bundleDir = join(root, "bundle-package");
      await fs.mkdir(bundleDir, { recursive: true });
      await fs.writeFile(
        join(bundleDir, "package.json"),
        `${JSON.stringify(
          {
            name: "secret-bundle-demo",
            version: "0.1.0",
            type: "module",
            decaf: {
              plugin: {
                apiVersion: 2,
                bundles: [`./dist/${SK_TOKEN}/${SENTINEL}.js`],
              },
            },
          },
          null,
          2
        )}\n`
      );

      const bundleError = await validatePackage(bundleDir, environment).catch(
        (reason) => reason
      );
      expect(bundleError).toBeInstanceOf(CreatorBuildError);
      const bundleMessage = String((bundleError as Error).message);
      expect(bundleMessage).toContain(REDACTED);
      expect(bundleMessage).not.toContain(SK_TOKEN);
      expect(bundleMessage).not.toContain(SENTINEL);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
