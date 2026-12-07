import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { CryptoService } from "@decaf-ts/crypto/integration/services/crypto";
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Envelope version accepted by the runtime decryptor.
 * @type {number}
 * @const ENVELOPE_VERSION
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const ENVELOPE_VERSION = 1;

/**
 * @description Cipher recorded on every shipped envelope.
 * @type {string}
 * @const ENVELOPE_ALGORITHM
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const ENVELOPE_ALGORITHM = "AES-256-GCM";

/**
 * @description Key-derivation function recorded on every shipped envelope.
 * @type {string}
 * @const ENVELOPE_KDF
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const ENVELOPE_KDF = "PBKDF2-SHA256";

/**
 * @description File extension of an encrypted payload file.
 * @type {string}
 * @const ENCRYPTED_EXTENSION
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const ENCRYPTED_EXTENSION = ".enc";

/**
 * @description JSON envelope wrapping one encrypted payload file.
 * @summary Matches the with-ai `EncryptionService` envelope: version, the
 * `AES-256-GCM` cipher, the `PBKDF2-SHA256` KDF, a base64 salt, and a base64
 * `IV || ciphertext || tag` blob.
 * @interface WithAiEnvelope
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface WithAiEnvelope {
  /** Envelope format version. */
  v: number;
  /** Cipher name. */
  alg: string;
  /** Key-derivation function name. */
  kdf: string;
  /** Base64 PBKDF2 salt. */
  salt: string;
  /** Base64 IV plus ciphertext. */
  data: string;
}

/**
 * @description Minimal decryptor contract used to decrypt one envelope.
 * @summary Keeps the runtime path decoupled from the `@decaf-ts/crypto`
 * service class so callers (and tests) can supply a compatible decryptor.
 * @interface EnvelopeDecryptor
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface EnvelopeDecryptor {
  decrypt(data: string, secret: string, salt: string): Promise<string>;
}

/**
 * @description Map of decrypted payload files keyed by POSIX relative path.
 * @summary Keys are the envelope paths with {@link ENCRYPTED_EXTENSION}
 * removed (`core-model-decoration/SKILL.md`), so the in-memory provider can
 * resolve skill directories without touching the filesystem again.
 * @typedef {Map<string, string>} DecryptedTree
 * @memberOf module:harness-creator
 * @category Plugins
 */
export type DecryptedTree = Map<string, string>;

function petname(source: string): string {
  return source && source.length ? source : "the with-ai payload";
}

/**
 * @description Parses and validates one encrypted envelope.
 * @summary Rejects malformed JSON and any envelope that does not declare the
 * expected version and format. The raw envelope text and key are never echoed
 * in the thrown error.
 * @param {string} raw - the envelope file text.
 * @param {string} [source] - optional relative path used only in the message.
 * @return {WithAiEnvelope} the validated envelope.
 * @throws {InternalError} when the envelope is not recognized.
 * @function parseEnvelope
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function parseEnvelope(
  raw: string,
  source = "envelope"
): WithAiEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InternalError(
      `Encrypted with-ai payload is not valid from ${petname(source)}`
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new InternalError(
      `Encrypted with-ai payload is not recognized from ${petname(source)}`
    );
  }
  const envelope = parsed as Record<string, unknown>;
  if (
    envelope.v !== ENVELOPE_VERSION ||
    envelope.alg !== ENVELOPE_ALGORITHM ||
    envelope.kdf !== ENVELOPE_KDF ||
    typeof envelope.salt !== "string" ||
    !envelope.salt ||
    typeof envelope.data !== "string" ||
    !envelope.data
  ) {
    throw new InternalError(
      `Encrypted with-ai payload is not recognized from ${petname(source)}`
    );
  }
  return {
    v: ENVELOPE_VERSION,
    alg: ENVELOPE_ALGORITHM,
    kdf: ENVELOPE_KDF,
    salt: envelope.salt,
    data: envelope.data,
  };
}

/**
 * @description Creates a booted `@decaf-ts/crypto` service decryptor.
 * @summary This is the only runtime entry that touches crypto. The with-ai
 * package is never imported at runtime.
 * @return {Promise<EnvelopeDecryptor>} a booted decryptor.
 * @function createEnvelopeDecryptor
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function createEnvelopeDecryptor(): Promise<EnvelopeDecryptor> {
  const service = new CryptoService();
  await service.boot();
  return service;
}

/**
 * @description Decrypts one envelope with the supplied key.
 * @summary A wrong key or a corrupted envelope surfaces as a fixed error that
 * contains neither the key nor the raw cryptographic reason. Previous state is
 * untouched because decryption produces a value only on success.
 * @param {string} raw - the envelope file text.
 * @param {string} key - the with-ai passphrase.
 * @param {EnvelopeDecryptor} [decryptor] - optional pre-booted decryptor.
 * @param {string} [source] - optional relative path for error context.
 * @return {Promise<string>} the decrypted plaintext.
 * @throws {InternalError} when the envelope is invalid or decryption fails.
 * @function decryptEnvelope
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function decryptEnvelope(
  raw: string,
  key: string,
  decryptor?: EnvelopeDecryptor,
  source = "envelope"
): Promise<string> {
  const envelope = parseEnvelope(raw, source);
  const client = decryptor ?? (await createEnvelopeDecryptor());
  try {
    return await client.decrypt(envelope.data, key, envelope.salt);
  } catch {
    throw new InternalError(
      `Failed to decrypt the with-ai payload from ${petname(source)}; the key is invalid or the payload is corrupted`
    );
  }
}

async function collectEncryptedFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const visit = async (directory: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (
        entry.isFile() &&
        entry.name.endsWith(ENCRYPTED_EXTENSION)
      ) {
        files.push(full);
      }
    }
  };
  await visit(root);
  return files.sort();
}

/**
 * @description Decrypts every `.enc` file under a payload root into memory.
 * @summary Walks `contentRoot` recursively, decrypts each envelope, and keys
 * the result by the POSIX-relative path with the `.enc` suffix removed. No
 * plaintext is written to disk and no intermediate directory is created.
 * @param {string} contentRoot - the shipped `content/decaf` directory.
 * @param {string} key - the with-ai passphrase.
 * @param {EnvelopeDecryptor} [decryptor] - optional pre-booted decryptor reused
 * across files.
 * @return {Promise<DecryptedTree>} the decrypted file map.
 * @throws {InternalError} when the root cannot be read or a file cannot decrypt.
 * @function decryptDecafTree
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function decryptDecafTree(
  contentRoot: string,
  key: string,
  decryptor?: EnvelopeDecryptor
): Promise<DecryptedTree> {
  let files: string[];
  try {
    files = await collectEncryptedFiles(contentRoot);
  } catch {
    throw new InternalError(
      "The with-ai payload directory is missing or unreadable"
    );
  }
  const client = decryptor ?? (await createEnvelopeDecryptor());
  const tree: DecryptedTree = new Map();
  for (const file of files) {
    const raw = await readFile(file, "utf8");
    const relativePath = relative(contentRoot, file)
      .split(sep)
      .join("/")
      .slice(0, -ENCRYPTED_EXTENSION.length);
    const plaintext = await decryptEnvelope(raw, key, client, relativePath);
    tree.set(relativePath, plaintext);
  }
  return tree;
}
