import { canonicalize } from "./canonical.js";
import { domainBytes, MANDATE_DOMAIN, verify } from "./crypto.js";
import { counterpartyAllowed, toolInScope } from "./match.js";
import { amountToString, currencyScale, formatAmount, parseAmount } from "./money.js";
import { parseUtcTimestamp } from "./time.js";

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
  "CALLER_MISMATCH",
  "MALFORMED",
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];
export type DenyReason = Exclude<ReasonCode, "VALID">;

export interface SpendCap {
  /** Major units, decimal string. Inclusive ceiling for a single call. */
  maxPerCall: string;
  /** Major units, decimal string. Inclusive ceiling for the sum of allowed calls. */
  maxTotal: string;
  /** ISO currency code whose minor-unit scale is known to this profile. */
  currency: string;
}

export interface Mandate {
  mandateId: string;
  /** Company or human principal granting authority. */
  issuer: string;
  /** Agent the mandate authorizes. Compared with the host-authenticated caller, not used as the caller. */
  subject: string;
  /** Exact tool names or globs (`payments.*`). */
  allowedTools: string[];
  spendCap: SpendCap;
  /** Exact names or globs. Empty means any counterparty. */
  allowedCounterparties: string[];
  /**
   * Exclusive expiry, RFC 3339 UTC (`YYYY-MM-DDTHH:MM:SS(.sss)?Z`).
   * The mandate is dead at this instant (`now >= expiresAt`).
   * The comparison uses authorization time, not tool-handler completion time.
   */
  expiresAt: string;
  /** Attested policy tags, for example EU_AI_ACT_ART14. Bound into the signature. */
  policyMeta: string[];
  /** When present, the host caller must present the same audience. Bound into the signature. */
  audience?: string;
  /** When present, the host caller must present the same tenant. Bound into the signature. */
  tenant?: string;
}

export interface SignedMandate {
  mandate: Mandate;
  /** Issuer public key that must be pinned by the verifier. Base64url, raw 32 bytes. */
  publicKey: string;
  /** Ed25519 signature over the domain-separated canonical mandate. Base64url, 64 bytes. */
  signature: string;
}

/**
 * Identity the host application authenticated.
 * Production money calls must supply this. It is not read from the mandate.
 */
export interface CallerContext {
  subject: string;
  audience?: string;
  tenant?: string;
}

export interface CallRequest {
  tool: string;
  args?: unknown;
  /**
   * Decimal string on the money path. Numbers are rejected.
   * On the demo path, `undefined` is treated as zero. Do not use that for payments.
   */
  amount?: string | number;
  currency?: string;
  counterparty?: string;
  /**
   * Authorization clock. The ledger samples this once and stamps the receipt with it.
   * Expiry is compared to this instant, not to when the handler returns.
   */
  now?: Date;
  /** Host-authenticated caller. Required when `money` is true. */
  caller?: CallerContext;
  /**
   * Production money-operation path. Amount, currency, and counterparty are required
   * strings. Nothing is defaulted to zero or to the mandate currency.
   */
  money?: boolean;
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

const MANDATE_FIELDS = new Set([
  "mandateId",
  "issuer",
  "subject",
  "allowedTools",
  "spendCap",
  "allowedCounterparties",
  "expiresAt",
  "policyMeta",
  "audience",
  "tenant",
]);

const SPEND_FIELDS = new Set(["maxPerCall", "maxTotal", "currency"]);

/**
 * Bytes that an Ed25519 signature covers for a mandate:
 * UTF-8(`dsn.v0.1.mandate` + "\n" + RFC 8785 JSON of the mandate object).
 * Only `dsn.v0.1` is accepted. A `dsn.v0.2` label is not a mandate signature.
 */
export async function mandateSigningBytes(mandate: Mandate): Promise<Uint8Array> {
  return domainBytes(MANDATE_DOMAIN, canonicalize(mandateDocument(mandate)));
}

export async function verifyMandateSignature(signed: SignedMandate): Promise<boolean> {
  if (!isMandateShape(signed.mandate) || !signed.publicKey || !signed.signature) return false;
  return verify(signed.publicKey, await mandateSigningBytes(signed.mandate), signed.signature);
}

/**
 * Fail-closed policy check. Order is fixed:
 * signature against the pinned key, shape, caller binding, kill switch, expiry,
 * tool, amount, counterparty, currency, per-call cap, then cumulative cap.
 * Signature failure wins over every other reason so untrusted fields are ignored.
 * Revocation wins over expiry so an armed kill switch stays visible.
 * Expiry is exclusive (`now >= expiresAt`) and uses the authorization clock.
 *
 * When `call.money` is set, the caller, amount, currency, and recipient are
 * required. Omitted currency is `MALFORMED`, not the mandate currency.
 * Without `call.money`, a missing caller is not checked and a missing amount
 * is the demo zero. That path is not a production money control.
 */
export async function verifyCall(
  signed: SignedMandate,
  call: CallRequest,
  options: VerifierOptions,
): Promise<PolicyDecision> {
  const evaluatedAt = detachEpoch(call.now);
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

  if (callerMismatch(signed.mandate, call)) {
    return deny("CALLER_MISMATCH", mandateId, { currency: parsed.currency });
  }

  if (await options.isRevoked(mandateId)) {
    return deny("REVOKED", mandateId, { currency: parsed.currency });
  }

  if (evaluatedAt === null || evaluatedAt >= parsed.expiresAt) {
    return deny(evaluatedAt === null ? "MALFORMED" : "EXPIRED", mandateId, { currency: parsed.currency });
  }

  if (!toolInScope(signed.mandate.allowedTools, call.tool)) {
    return deny("TOOL_OUT_OF_SCOPE", mandateId, { currency: parsed.currency });
  }

  let amount: bigint;
  try {
    amount = parseCallAmount(call, parsed.currency);
  } catch {
    return deny("MALFORMED", mandateId, { currency: parsed.currency });
  }

  const counterparty = typeof call.counterparty === "string" ? call.counterparty.trim() : "";
  if (call.money && counterparty.length === 0) {
    return deny("MALFORMED", mandateId, { currency: parsed.currency });
  }
  if ((amount > 0n || counterparty.length > 0) && !counterpartyAllowed(signed.mandate.allowedCounterparties, counterparty)) {
    return deny("COUNTERPARTY_NOT_ALLOWED", mandateId, { currency: parsed.currency });
  }

  const providedCurrency = typeof call.currency === "string" ? call.currency.trim() : "";
  if (call.money && providedCurrency.length === 0) {
    return deny("MALFORMED", mandateId, { currency: parsed.currency });
  }
  const currency = call.money ? providedCurrency : providedCurrency || parsed.currency;
  if (currency !== parsed.currency) {
    return deny("CURRENCY_MISMATCH", mandateId, { currency: parsed.currency });
  }

  let spent: bigint;
  try {
    spent = parseAmount(await options.getSpent(mandateId), parsed.currency);
  } catch {
    return deny("MALFORMED", mandateId, { currency: parsed.currency });
  }

  const remainingBefore = parsed.maxTotal > spent ? parsed.maxTotal - spent : 0n;
  const remainingLabel = formatAmount(remainingBefore, parsed.currency);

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
    remaining: formatAmount(parsed.maxTotal - spent - amount, parsed.currency),
    currency: parsed.currency,
  };
}

/**
 * The mandate object that is signed. Optional audience and tenant are included
 * only when the issuer set them. Unknown properties are not part of the profile.
 */
export function mandateDocument(mandate: Mandate): Mandate {
  const document: Mandate = {
    mandateId: mandate.mandateId,
    issuer: mandate.issuer,
    subject: mandate.subject,
    allowedTools: [...mandate.allowedTools],
    spendCap: {
      maxPerCall: mandate.spendCap.maxPerCall,
      maxTotal: mandate.spendCap.maxTotal,
      currency: mandate.spendCap.currency,
    },
    allowedCounterparties: [...mandate.allowedCounterparties],
    expiresAt: mandate.expiresAt,
    policyMeta: [...mandate.policyMeta],
  };
  if (mandate.audience !== undefined) document.audience = mandate.audience;
  if (mandate.tenant !== undefined) document.tenant = mandate.tenant;
  return document;
}

function parseCallAmount(call: CallRequest, currency: string): bigint {
  if (typeof call.amount === "number") {
    throw new Error("Amount must be a decimal string.");
  }
  if (call.money) {
    if (typeof call.amount !== "string") throw new Error("Amount is required.");
    return parseAmount(call.amount, currency);
  }
  return parseAmount(amountToString(call.amount), currency);
}

/** Copy the clock to epoch milliseconds before any await. Later `Date` mutation cannot move this instant. */
function detachEpoch(now: Date | undefined): number | null {
  const epoch = (now ?? new Date()).getTime();
  return Number.isNaN(epoch) ? null : epoch;
}

function callerMismatch(mandate: Mandate, call: CallRequest): boolean {
  const caller = call.caller;
  if (!call.money && caller === undefined) return false;
  if (!caller || typeof caller.subject !== "string" || caller.subject.length === 0) return true;
  if (caller.subject !== mandate.subject) return true;
  if (mandate.audience !== undefined && caller.audience !== mandate.audience) return true;
  if (mandate.tenant !== undefined && caller.tenant !== mandate.tenant) return true;
  return false;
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
  if (unknownFields(mandate, MANDATE_FIELDS)) return { ok: false };
  if (unknownFields(mandate.spendCap, SPEND_FIELDS)) return { ok: false };
  if (!bounded(mandate.mandateId, 8, 80)) return { ok: false };
  if (!bounded(mandate.issuer, 1, 200)) return { ok: false };
  if (!bounded(mandate.subject, 1, 200)) return { ok: false };
  if (mandate.audience !== undefined && !bounded(mandate.audience, 1, 200)) return { ok: false };
  if (mandate.tenant !== undefined && !bounded(mandate.tenant, 1, 200)) return { ok: false };
  if (!Array.isArray(mandate.allowedTools) || mandate.allowedTools.length > 64) return { ok: false };
  if (!mandate.allowedTools.every((tool) => typeof tool === "string")) return { ok: false };
  if (!Array.isArray(mandate.allowedCounterparties) || mandate.allowedCounterparties.length > 64) return { ok: false };
  if (!mandate.allowedCounterparties.every((name) => typeof name === "string")) return { ok: false };
  if (!Array.isArray(mandate.policyMeta) || mandate.policyMeta.length > 32) return { ok: false };
  if (!mandate.policyMeta.every((tag) => typeof tag === "string" && tag.length <= 64)) return { ok: false };

  let expiresAt: number;
  try {
    expiresAt = parseUtcTimestamp(mandate.expiresAt);
  } catch {
    return { ok: false };
  }
  if (!mandate.spendCap || typeof mandate.spendCap !== "object") return { ok: false };
  if (currencyScale(mandate.spendCap.currency ?? "") === null) return { ok: false };

  try {
    const maxPerCall = parseAmount(mandate.spendCap.maxPerCall, mandate.spendCap.currency);
    const maxTotal = parseAmount(mandate.spendCap.maxTotal, mandate.spendCap.currency);
    if (maxPerCall > maxTotal) return { ok: false };
    return { ok: true, expiresAt, maxPerCall, maxTotal, currency: mandate.spendCap.currency };
  } catch {
    return { ok: false };
  }
}

function unknownFields(value: object, allowed: Set<string>): boolean {
  return Object.keys(value).some((key) => !allowed.has(key));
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
