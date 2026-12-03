import { canonicalize } from "./canonical.js";
import { domainBytes, MANDATE_DOMAIN, verify } from "./crypto.js";
import { counterpartyAllowed, toolInScope } from "./match.js";
import { amountToString, formatMinor, parseMinor } from "./money.js";

export const REASON_CODES = [
  "VALID",
  "EXPIRED",
  "REVOKED",
  "TOOL_OUT_OF_SCOPE",
  "EXCEEDS_PER_CALL_CAP",
  "EXCEEDS_TOTAL_CAP",
  "INVALID_SIGNATURE",
  "COUNTERPARTY_NOT_ALLOWED",
  "CURRENCY_MISMATCH",
  "MALFORMED",
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];
export type DenyReason = Exclude<ReasonCode, "VALID">;

export interface SpendCap {
  /** Major units, decimal string. Inclusive ceiling for a single call. */
  maxPerCall: string;
  /** Major units, decimal string. Inclusive ceiling for the sum of allowed calls. */
  maxTotal: string;
  /** ISO-style currency code, for example USD. */
  currency: string;
}

export interface Mandate {
  mandateId: string;
  /** Company or human principal granting authority. */
  issuer: string;
  /** AI agent the mandate authorizes. */
  subject: string;
  /** Exact tool names or globs (`payments.*`). */
  allowedTools: string[];
  spendCap: SpendCap;
  /** Exact names or globs. Empty means any counterparty. */
  allowedCounterparties: string[];
  /** Exclusive expiry. The mandate is dead at this instant. */
  expiresAt: string;
  /** Attested policy tags, for example EU_AI_ACT_ART14. Bound into the signature. */
  policyMeta: string[];
}

export interface SignedMandate {
  mandate: Mandate;
  /** Issuer public key that must be pinned by the verifier. Base64url. */
  publicKey: string;
  /** Ed25519 signature over the domain-separated canonical mandate. Base64url. */
  signature: string;
}

export interface CallRequest {
  tool: string;
  args?: unknown;
  amount?: string | number;
  currency?: string;
  counterparty?: string;
  /** Evaluation clock. Defaults to the current time. */
  now?: Date;
}

export type PolicyDecision =
  | {
      decision: "ALLOW";
      reasonCode: "VALID";
      mandateId: string;
      remaining: string;
      currency: string;
    }
  | {
      decision: "DENY";
      reasonCode: DenyReason;
      mandateId: string;
      remaining: string | null;
      currency: string | null;
    };

export interface VerifierOptions {
  /** Pinned issuer key. Tokens signed by any other key are rejected. */
  publicKey: string;
  isRevoked: (mandateId: string) => boolean | Promise<boolean>;
  /** Cumulative allowed spend already posted for this mandate, in major units. */
  getSpent: (mandateId: string) => string | Promise<string>;
}

const CURRENCY = /^[A-Z][A-Z0-9]{2,7}$/u;

export async function mandateSigningBytes(mandate: Mandate): Promise<Uint8Array> {
  return domainBytes(MANDATE_DOMAIN, canonicalize(mandate));
}

export async function verifyMandateSignature(signed: SignedMandate): Promise<boolean> {
  if (!isMandateShape(signed.mandate) || !signed.publicKey || !signed.signature) return false;
  return verify(signed.publicKey, await mandateSigningBytes(signed.mandate), signed.signature);
}

/**
 * Fail-closed policy check. Order is fixed:
 * signature against the pinned key, shape, kill switch, expiry, tool, counterparty,
 * currency, per-call cap, then cumulative cap.
 * Signature failure wins over every other reason so untrusted fields are ignored.
 * Revocation wins over expiry so an armed kill switch stays visible.
 */
export async function verifyCall(
  signed: SignedMandate,
  call: CallRequest,
  options: VerifierOptions,
): Promise<PolicyDecision> {
  if (!signed || typeof signed !== "object" || !isMandateShape(signed.mandate)) {
    return deny("MALFORMED", "");
  }

  const mandateId = signed.mandate.mandateId;
  if (signed.publicKey !== options.publicKey) return deny("INVALID_SIGNATURE", mandateId);

  let signatureOk = false;
  try {
    signatureOk = await verifyMandateSignature(signed);
  } catch {
    signatureOk = false;
  }
  if (!signatureOk) return deny("INVALID_SIGNATURE", mandateId);

  const parsed = interpret(signed.mandate);
  if (!parsed.ok) return deny("MALFORMED", mandateId);

  if (await options.isRevoked(mandateId)) {
    return deny("REVOKED", mandateId, { currency: parsed.currency });
  }

  const now = call.now ?? new Date();
  if (Number.isNaN(now.getTime()) || now.getTime() >= parsed.expiresAt) {
    return deny("EXPIRED", mandateId, { currency: parsed.currency });
  }

  if (!toolInScope(signed.mandate.allowedTools, call.tool)) {
    return deny("TOOL_OUT_OF_SCOPE", mandateId, { currency: parsed.currency });
  }

  let amount: bigint;
  try {
    amount = parseMinor(amountToString(call.amount));
  } catch {
    return deny("MALFORMED", mandateId, { currency: parsed.currency });
  }

  const counterparty = call.counterparty?.trim() ?? "";
  if ((amount > 0n || counterparty.length > 0) && !counterpartyAllowed(signed.mandate.allowedCounterparties, counterparty)) {
    return deny("COUNTERPARTY_NOT_ALLOWED", mandateId, { currency: parsed.currency });
  }

  const currency = call.currency?.trim() || parsed.currency;
  if (currency !== parsed.currency) {
    return deny("CURRENCY_MISMATCH", mandateId, { currency: parsed.currency });
  }

  let spent: bigint;
  try {
    spent = parseMinor(await options.getSpent(mandateId));
  } catch {
    return deny("MALFORMED", mandateId, { currency: parsed.currency });
  }

  const remainingBefore = parsed.maxTotal > spent ? parsed.maxTotal - spent : 0n;
  const remainingLabel = formatMinor(remainingBefore);

  if (amount > parsed.maxPerCall) {
    return deny("EXCEEDS_PER_CALL_CAP", mandateId, { currency: parsed.currency, remaining: remainingLabel });
  }
  if (spent + amount > parsed.maxTotal) {
    return deny("EXCEEDS_TOTAL_CAP", mandateId, { currency: parsed.currency, remaining: remainingLabel });
  }

  return {
    decision: "ALLOW",
    reasonCode: "VALID",
    mandateId,
    remaining: formatMinor(parsed.maxTotal - spent - amount),
    currency: parsed.currency,
  };
}

function deny(
  reasonCode: DenyReason,
  mandateId: string,
  extra?: { currency?: string; remaining?: string },
): PolicyDecision {
  return {
    decision: "DENY",
    reasonCode,
    mandateId,
    remaining: extra?.remaining ?? null,
    currency: extra?.currency ?? null,
  };
}

interface Interpreted {
  ok: true;
  expiresAt: number;
  maxPerCall: bigint;
  maxTotal: bigint;
  currency: string;
}

function interpret(mandate: Mandate): Interpreted | { ok: false } {
  if (!bounded(mandate.mandateId, 8, 80)) return { ok: false };
  if (!bounded(mandate.issuer, 1, 200)) return { ok: false };
  if (!bounded(mandate.subject, 1, 200)) return { ok: false };
  if (!Array.isArray(mandate.allowedTools) || mandate.allowedTools.length > 64) return { ok: false };
  if (!mandate.allowedTools.every((tool) => typeof tool === "string")) return { ok: false };
  if (!Array.isArray(mandate.allowedCounterparties) || mandate.allowedCounterparties.length > 64) return { ok: false };
  if (!mandate.allowedCounterparties.every((name) => typeof name === "string")) return { ok: false };
  if (!Array.isArray(mandate.policyMeta) || mandate.policyMeta.length > 32) return { ok: false };
  if (!mandate.policyMeta.every((tag) => typeof tag === "string" && tag.length <= 64)) return { ok: false };

  const expiresAt = Date.parse(mandate.expiresAt);
  if (Number.isNaN(expiresAt)) return { ok: false };
  if (!mandate.spendCap || typeof mandate.spendCap !== "object") return { ok: false };
  if (!CURRENCY.test(mandate.spendCap.currency ?? "")) return { ok: false };

  try {
    const maxPerCall = parseMinor(mandate.spendCap.maxPerCall);
    const maxTotal = parseMinor(mandate.spendCap.maxTotal);
    if (maxPerCall > maxTotal) return { ok: false };
    return { ok: true, expiresAt, maxPerCall, maxTotal, currency: mandate.spendCap.currency };
  } catch {
    return { ok: false };
  }
}

function bounded(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

function isMandateShape(value: unknown): value is Mandate {
  if (!value || typeof value !== "object") return false;
  const mandate = value as Partial<Mandate>;
  return (
    typeof mandate.mandateId === "string" &&
    typeof mandate.issuer === "string" &&
    typeof mandate.subject === "string" &&
    Array.isArray(mandate.allowedTools) &&
    typeof mandate.spendCap === "object" &&
    mandate.spendCap !== null &&
    Array.isArray(mandate.allowedCounterparties) &&
    typeof mandate.expiresAt === "string" &&
    Array.isArray(mandate.policyMeta)
  );
}
