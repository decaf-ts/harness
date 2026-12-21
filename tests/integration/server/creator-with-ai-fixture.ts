/**
 * CI-portable creator unlock fixture.
 *
 * The shipped `content/decaf/**\/*.enc` payload is encrypted with a real
 * with-ai key that is git-ignored (`.with-ai`) and only present in the shared
 * multi-repo workspace. A standalone CI checkout therefore has the encrypted
 * payload but no key, which made `creator-routes-boot.test.ts` throw at module
 * load.
 *
 * When the real key file is absent this helper builds a self-contained fixture:
 * a throwaway `@decaf-ts/harness-creator` package that materializes copies of
 * the built `dist`, `skills`, and `theme` but ships a tiny encrypted skill set
 * under its own `content/decaf`, encrypted with a synthetic key generated here.
 * Booting that fixture package through the real plugin loader exercises the
 * same decrypt + register + status path the release needs, without ever
 * committing a real key or depending on the workspace-local one.
 */
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { CryptoService } from "@decaf-ts/crypto/integration/services/crypto";

/** Number of synthetic skills encrypted into the fixture payload. */
export const FIXTURE_SKILL_COUNT = 6;

/** Synthetic passphrase encrypting the fixture payload (not a real key). */
export const FIXTURE_KEY = "harness-creator-routes-ci-fixture-key";

export interface CreatorWithAiFixture {
  /** Discovery root containing the fixture `@decaf-ts/harness-creator` package. */
  pluginRoot: string;
  /** Synthetic key that decrypts the fixture payload. */
  key: string;
  /** Number of skills the fixture payload decodes to. */
  skillCount: number;
  /** Removes the temporary fixture tree. */
  cleanup: () => void;
}

/**
 * Renders one synthetic `SKILL.md` with the frontmatter the provider parses.
 *
 * @param name The fixture skill name written to the frontmatter.
 * @param index 1-based ordinal used in the description and body.
 * @return the full `SKILL.md` source for the fixture payload.
 */
function fixtureSkill(name: string, index: number): string {
  return [
    "---",
    `name: ${name}`,
    `description: harness creator routes fixture skill ${index}`,
    "---",
    "",
    `# ${name}`,
    "",
    `Synthetic fixture skill ${index} used to prove the creator unlock route.`,
    "",
  ].join("\n");
}

/**
 * Builds a fixture creator package whose encrypted payload a synthetic key can
 * decrypt.
 *
 * @param realPluginDirectory Absolute path to the real built
 * `@decaf-ts/harness-creator` package (its `dist`, `skills`, and `theme` are
 * materialized as regular copies so the fixture exercises the real bundle and
 * first-party skills without symlinks).
 * @return the fixture root, key, skill count, and cleanup handle.
 */
export async function createCreatorWithAiFixture(
  realPluginDirectory: string
): Promise<CreatorWithAiFixture> {
  // Resolve workspace package links once so only trusted package content is
  // copied, and keep the fixture inside the harness tree so the copied
  // bundle's third-party imports (`reflect-metadata`, `@nestjs/*`,
  // `@decaf-ts/*`) resolve through the harness `node_modules`.
  const realRoot = realpathSync(realPluginDirectory);
  const root = mkdtempSync(
    join(process.cwd(), ".harness-creator-routes-fixture-")
  );
  const packageDirectory = join(
    root,
    "node_modules",
    "@decaf-ts",
    "harness-creator"
  );
  mkdirSync(packageDirectory, { recursive: true });

  writeFileSync(
    join(packageDirectory, "package.json"),
    readFileSync(join(realRoot, "package.json"))
  );
  for (const entry of ["dist", "skills", "theme"]) {
    cpSync(join(realRoot, entry), join(packageDirectory, entry), {
      recursive: true,
      dereference: true,
      filter: (source) => basename(source) !== "node_modules",
    });
  }

  const contentRoot = join(packageDirectory, "content", "decaf");
  mkdirSync(contentRoot, { recursive: true });
  const crypto = new CryptoService();
  await crypto.boot();
  for (let index = 1; index <= FIXTURE_SKILL_COUNT; index += 1) {
    const name = `fixture-skill-${String(index).padStart(2, "0")}`;
    const directory = join(contentRoot, name);
    mkdirSync(directory, { recursive: true });
    const envelope = await crypto.encrypt(fixtureSkill(name, index), FIXTURE_KEY);
    writeFileSync(
      join(directory, "SKILL.md.enc"),
      JSON.stringify({
        v: 1,
        alg: "AES-256-GCM",
        kdf: "PBKDF2-SHA256",
        salt: envelope.salt,
        data: envelope.encryptedData,
      })
    );
  }

  return {
    pluginRoot: join(root, "node_modules"),
    key: FIXTURE_KEY,
    skillCount: FIXTURE_SKILL_COUNT,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}
