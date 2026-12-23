export const CREDENTIAL_REFERENCE_PREFIX = "${credential:";
export const CREDENTIAL_REFERENCE_PATTERN = /\$\{credential:([^}]*)\}/g;

export function isCredentialReference(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return /^\$\{credential:[^}]*\}$/.test(value.trim());
}

export function containsCredentialReference(value: unknown): value is string {
  return typeof value === "string" && value.includes(CREDENTIAL_REFERENCE_PREFIX);
}

export function extractCredentialReferences(value: string): string[] {
  if (typeof value !== "string") return [];
  const references: string[] = [];
  const pattern = new RegExp(CREDENTIAL_REFERENCE_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    const reference = match[1].trim();
    if (reference.length > 0 && !references.includes(reference)) {
      references.push(reference);
    }
  }
  return references;
}
