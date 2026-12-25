import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve, sep } from "node:path";

/**
 * Directory below an attachment root that holds the read-only conversation views.
 * @const ATTACHMENT_SESSIONS_DIRECTORY
 * @category Attachment
 */
export const ATTACHMENT_SESSIONS_DIRECTORY = "sessions";

function isInside(root: string, target: string): boolean {
  const relationship = relative(resolve(root), resolve(target));
  return (
    relationship === "" ||
    (relationship !== ".." &&
      !relationship.startsWith(`..${sep}`) &&
      !isAbsolute(relationship))
  );
}

/**
 * @description Stable, filesystem-safe directory name of one conversation
 * @summary Hashes the session id so no separator, reserved name or length limit
 * of the conversation id reaches the attachment tree.
 * @param {string} sessionId - conversation id.
 * @return {string} 32 lowercase hexadecimal characters.
 * @function attachmentSessionDirectory
 * @category Attachment
 */
export function attachmentSessionDirectory(sessionId: string): string {
  return createHash("sha256").update(String(sessionId), "utf8").digest("hex").slice(0, 32);
}

/**
 * @description Directory holding the read-only attachments of one conversation
 * @param {string} attachmentsRoot - attachment blob root (default `.harness/attachments`).
 * @param {string} sessionId - conversation id.
 * @return {string} absolute conversation view directory.
 * @function attachmentSessionRoot
 * @category Attachment
 */
export function attachmentSessionRoot(
  attachmentsRoot: string,
  sessionId: string
): string {
  return resolve(
    attachmentsRoot,
    ATTACHMENT_SESSIONS_DIRECTORY,
    attachmentSessionDirectory(sessionId)
  );
}

function safeSegment(value: string, fallback: string): string {
  const cleaned = Array.from(value)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code > 0x1f && code !== 0x7f;
    })
    .join("")
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .replace(/[. ]+$/u, "");
  return cleaned.length === 0 || cleaned === "." || cleaned === ".."
    ? fallback
    : cleaned;
}

/**
 * @description Read-only path of one attachment inside a conversation view
 * @param {string} attachmentsRoot - attachment blob root.
 * @param {string} sessionId - conversation that cites the attachment.
 * @param {{ id: string; filename?: string }} attachment - stored attachment identity.
 * @return {string} absolute path ending in a safe leaf of the original filename.
 * @function attachmentSessionFilePath
 * @category Attachment
 */
export function attachmentSessionFilePath(
  attachmentsRoot: string,
  sessionId: string,
  attachment: { id: string; filename?: string }
): string {
  const sessionRoot = attachmentSessionRoot(attachmentsRoot, sessionId);
  const id = safeSegment(String(attachment.id ?? ""), "attachment");
  const leaf = safeSegment(
    String(attachment.filename ?? ""),
    "file"
  ).slice(0, 255);
  return resolve(sessionRoot, id, leaf.length > 0 ? leaf : "file");
}

/**
 * @description Lexical access of a path below the attachment root
 * @summary Paths outside the attachment root are `outside`; paths inside the
 * conversation's own view are `own`; every other path below the attachment
 * root (the content-addressed store or another conversation) is `deny`.
 * @param {string} attachmentsRoot - attachment blob root.
 * @param {string | undefined} sessionId - caller conversation id.
 * @param {string} target - absolute path to test.
 * @return {"outside"|"own"|"deny"} the decision.
 * @function attachmentPathAccess
 * @category Attachment
 */
export function attachmentPathAccess(
  attachmentsRoot: string,
  sessionId: string | undefined,
  target: string
): "outside" | "own" | "deny" {
  const root = resolve(attachmentsRoot);
  const resolved = resolve(target);
  if (!isInside(root, resolved)) return "outside";
  if (
    typeof sessionId === "string" &&
    sessionId.length > 0 &&
    isInside(attachmentSessionRoot(root, sessionId), resolved)
  ) {
    return "own";
  }
  return "deny";
}

/**
 * @description Whether a path is inside the attachment tree
 * @param {string} attachmentsRoot - attachment blob root.
 * @param {string} target - absolute path to test.
 * @return {boolean} true inside the attachment root, including its own folder.
 * @function isInsideAttachmentRoot
 * @category Attachment
 */
export function isInsideAttachmentRoot(
  attachmentsRoot: string,
  target: string
): boolean {
  return isInside(attachmentsRoot, target);
}
