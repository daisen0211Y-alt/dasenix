import { asBuffer, base64UrlToBytes, bytesToBase64Url, bytesToHex, utf8 } from "./bytes.js";

/**
 * The only signing profile this verifier accepts.
 * There is no version negotiation. Any other version is rejected.
 */
export const SIGNING_PROFILE_VERSION = "v0.1";

export type SigningKind = "mandate" | "receipt" | "args";

/**
 * Domain label `dsn.v0.1.<kind>`.
 * Throws for any version other than {@link SIGNING_PROFILE_VERSION}.
 */
export function signingDomain(kind: SigningKind | string, version: string = SIGNING_PROFILE_VERSION): string {
  if (version !== SIGNING_PROFILE_VERSION) {
    throw new Error(`Unknown DSN signing profile version: ${version}`);
  }
  if (kind !== "mandate" && kind !== "receipt" && kind !== "args") {
    throw new Error(`Unknown DSN signing profile label: ${String(kind)}`);
  }
  return `dsn.${version}.${kind}`;
}

/** Domain separation so a DSN v0.1 mandate signature can never be replayed as a receipt, or the reverse. */
export const MANDATE_DOMAIN = signingDomain("mandate");
export const RECEIPT_DOMAIN = signingDomain("receipt");
export const ARGS_DOMAIN = signingDomain("args");

const ED25519 = { name: "Ed25519" };

type Subtle = typeof globalThis.crypto.subtle;
type WebKey = Awaited<ReturnType<Subtle["importKey"]>>;

export interface KeyPair {
  /** Raw Ed25519 public key, base64url, 32 bytes. */
  publicKey: string;
  /** Ed25519 seed, base64url, 32 bytes. Treat as a secret. */
  privateKey: string;
}

const publicKeyCache = new Map<string, Promise<WebKey>>();
const privateKeyCache = new Map<string, Promise<WebKey>>();

function subtle(): Subtle {
  const candidate = globalThis.crypto?.subtle;
  if (!candidate) {
    throw new Error("WebCrypto is unavailable. Dasenix requires Node.js 20+ or a modern browser.");
  }
  return candidate;
}

/**
 * Signing input: UTF-8(`domain` + U+000A + canonical JSON).
 * The signature and the SHA-256 digest are both over these bytes, not over the digest.
 * Keys and signatures are base64url without padding. Digests are lowercase hex.
 */
export function domainBytes(domain: string, canonical: string): Uint8Array {
  if (
    domain !== MANDATE_DOMAIN &&
    domain !== RECEIPT_DOMAIN &&
    domain !== ARGS_DOMAIN &&
    domain !== "dsn.v0.1.args.unrepresentable"
  ) {
    throw new Error(`Unknown DSN signing profile domain: ${domain}`);
  }
  return utf8(`${domain}\n${canonical}`);
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const digest = await subtle().digest("SHA-256", asBuffer(data));
  return new Uint8Array(digest);
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  return bytesToHex(await sha256(data));
}

export async function generateKeyPair(): Promise<KeyPair> {
  try {
    const generated = await subtle().generateKey(ED25519, true, ["sign", "verify"]);
    if (!("privateKey" in generated)) {
      throw new Error("Ed25519 generation did not return a key pair.");
    }
    const jwk = await subtle().exportKey("jwk", generated.privateKey);
    if (typeof jwk.x !== "string" || typeof jwk.d !== "string") {
      throw new Error("Ed25519 export did not include a public key and seed.");
    }
    return { publicKey: jwk.x, privateKey: jwk.d };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    throw new Error(`Ed25519 key generation failed (${message}). Use Node.js 20+ or a browser with Ed25519 WebCrypto.`);
  }
}

export async function sign(keys: KeyPair, message: Uint8Array): Promise<string> {
  const key = await importPrivate(keys);
  const signature = await subtle().sign(ED25519, key, asBuffer(message));
  return bytesToBase64Url(new Uint8Array(signature));
}

export async function verify(publicKey: string, message: Uint8Array, signature: string): Promise<boolean> {
  try {
    const key = await importPublic(publicKey);
    const signatureBytes = base64UrlToBytes(signature);
    if (signatureBytes.byteLength !== 64) return false;
    return await subtle().verify(ED25519, key, asBuffer(signatureBytes), asBuffer(message));
  } catch {
    return false;
  }
}

/** Short, non-secret identifier for a public key. Not a substitute for pinning the full key. */
export async function fingerprint(publicKey: string): Promise<string> {
  const hex = await sha256Hex(utf8(publicKey));
  return `ed25519:${hex.slice(0, 8)}${hex.slice(8, 12)}`;
}

async function importPublic(publicKey: string): Promise<WebKey> {
  const cached = publicKeyCache.get(publicKey);
  if (cached) return cached;
  const pending = subtle()
    .importKey("raw", asBuffer(base64UrlToBytes(publicKey)), ED25519, false, ["verify"])
    .catch((error: unknown) => {
      publicKeyCache.delete(publicKey);
      throw error;
    });
  publicKeyCache.set(publicKey, pending);
  return pending;
}

async function importPrivate(keys: KeyPair): Promise<WebKey> {
  const cacheKey = `${keys.publicKey}.${keys.privateKey}`;
  const cached = privateKeyCache.get(cacheKey);
  if (cached) return cached;
  const pending = subtle()
    .importKey(
      "jwk",
      { kty: "OKP", crv: "Ed25519", x: keys.publicKey, d: keys.privateKey, ext: false },
      ED25519,
      false,
      ["sign"],
    )
    .catch((error: unknown) => {
      privateKeyCache.delete(cacheKey);
      throw error;
    });
  privateKeyCache.set(cacheKey, pending);
  return pending;
}
