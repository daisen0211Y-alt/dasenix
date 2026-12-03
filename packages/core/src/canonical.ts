export class CanonicalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanonicalError";
  }
}

/**
 * Deterministic JSON: object keys sorted, no insignificant whitespace.
 * Undefined object fields are omitted. Unsupported types throw so a digest
 * cannot silently change shape between signer and verifier.
 */
export function canonicalize(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function normalize(value: unknown): unknown {
  if (value === null) return null;
  const kind = typeof value;
  if (kind === "string" || kind === "boolean") return value;
  if (kind === "number") {
    if (!Number.isFinite(value)) throw new CanonicalError("Non-finite numbers cannot be signed.");
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => normalize(item));
  if (kind === "object") {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const child = source[key];
      if (child === undefined) continue;
      sorted[key] = normalize(child);
    }
    return sorted;
  }
  throw new CanonicalError(`Cannot canonicalize ${kind}.`);
}
