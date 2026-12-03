import { CanonicalError, canonicalize } from "./canonical.js";
import { ARGS_DOMAIN, domainBytes, RECEIPT_DOMAIN, sha256Hex, sign, verify, type KeyPair } from "./crypto.js";
import { amountToString, formatAmount, parseAmount } from "./money.js";
import {
  verifyCall,
  type CallRequest,
  type PolicyDecision,
  type ReasonCode,
  type SignedMandate,
} from "./policy.js";
import { isUtcTimestamp } from "./time.js";

/** 64 zero hex chars. The prevHash of the first receipt. */
export const GENESIS_HASH = "0".repeat(64);

export interface ReceiptBody {
  seq: number;
  prevHash: string;
  mandateId: string;
  agentId: string;
  tool: string;
  argsDigest: string;
  amount: string;
  currency: string;
  counterparty: string;
  decision: "ALLOW" | "DENY";
  reasonCode: ReasonCode;
  timestamp: string;
}

/**
 * Authorization receipt. The name is historical.
 *
 * `decision: "ALLOW"` means the ledger key signed an authorization decision.
 * It does not mean the tool handler ran, succeeded, or that a payment settled.
 * The ledger appends this receipt before the handler is invoked. If the handler
 * throws, the ALLOW receipt stays on the chain.
 */
export interface ExecutionReceipt extends ReceiptBody {
  receiptHash: string;
  signature: string;
}

export interface Authorization {
  decision: PolicyDecision;
  receipt: ExecutionReceipt;
  /** Wall time spent inside signature and policy checks, excluding receipt signing. */
  verifyMs: number;
}

export type ChainFailure =
  | "HASH_MISMATCH"
  | "LINK_MISMATCH"
  | "INVALID_SIGNATURE"
  | "SEQ_MISMATCH"
  | "HEAD_MISMATCH";

export interface ChainVerification {
  valid: boolean;
  checked: number;
  head: string | null;
  brokenAt: number | null;
  reason: "OK" | ChainFailure;
  expectedHash: string | null;
  storedHash: string | null;
}

export interface LedgerAuthorizeInput {
  mandate: SignedMandate;
  call: CallRequest;
  isRevoked: (mandateId: string) => boolean | Promise<boolean>;
}

export interface LedgerOptions {
  /**
   * Trusted authorization clock. Read once per `authorize` call when the
   * call does not already carry `now`. The same `Date` is used for policy
   * expiry and for `receipt.timestamp`.
   */
  clock?: () => Date;
}

/**
 * Append-only authorization log. Every allow and every deny is signed and
 * linked to the previous receipt by SHA-256. Appends are serialized so
 * sequence numbers and spend checks stay consistent under concurrent calls
 * in this process. Spend tracked here is this instance's memory only.
 */
export class ExecutionLedger {
  private readonly receipts: ExecutionReceipt[] = [];
  private tail: Promise<void> = Promise.resolve();

  constructor(
    private readonly keys: KeyPair,
    private readonly options: LedgerOptions = {},
  ) {}

  get publicKey(): string {
    return this.keys.publicKey;
  }

  list(): readonly ExecutionReceipt[] {
    return this.receipts;
  }

  spent(mandateId: string, currency?: string): string {
    let total = 0n;
    let resolved = currency ?? "";
    for (const receipt of this.receipts) {
      if (receipt.decision !== "ALLOW" || receipt.mandateId !== mandateId) continue;
      if (currency && receipt.currency !== currency) continue;
      if (!resolved) resolved = receipt.currency;
      if (receipt.currency !== resolved) continue;
      total += parseAmount(receipt.amount, resolved);
    }
    if (!resolved) return "0.00";
    return formatAmount(total, resolved);
  }

  authorize(input: LedgerAuthorizeInput): Promise<Authorization> {
    const run = this.tail.then(() => this.authorizeUnlocked(input));
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async authorizeUnlocked(input: LedgerAuthorizeInput): Promise<Authorization> {
    const evaluatedAt = authorizationInstant(input.call, this.options.clock);
    const call: CallRequest = input.call.now === evaluatedAt ? input.call : { ...input.call, now: evaluatedAt };
    const mandateId = input.mandate.mandate?.mandateId ?? "";
    const currency = input.mandate.mandate?.spendCap?.currency;
    const spent = this.spent(mandateId, currency);
    const started = performance.now();
    const decision = await verifyCall(input.mandate, call, {
      publicKey: this.keys.publicKey,
      isRevoked: input.isRevoked,
      getSpent: () => spent,
    });
    const verifyMs = performance.now() - started;
    const digested = await digestArgsForReceipt(call.args);
    const recorded = digested.representable ? decision : malformedIfAllowed(decision);
    const receipt = await this.appendUnlocked(input, call, recorded, digested.digest, evaluatedAt);
    return { decision: recorded, receipt, verifyMs };
  }

  private async appendUnlocked(
    input: LedgerAuthorizeInput,
    call: CallRequest,
    decision: PolicyDecision,
    argsDigest: string,
    evaluatedAt: Date,
  ): Promise<ExecutionReceipt> {
    const previous = this.receipts.at(-1);
    const mandateCurrency = input.mandate.mandate?.spendCap?.currency;
    const body: ReceiptBody = {
      seq: this.receipts.length,
      prevHash: previous?.receiptHash ?? GENESIS_HASH,
      mandateId: decision.mandateId || input.mandate.mandate?.mandateId || "unknown",
      agentId: call.caller?.subject || input.mandate.mandate?.subject || "unknown",
      tool: call.tool || "unknown",
      argsDigest,
      amount: recordedAmount(call, mandateCurrency),
      currency: recordedCurrency(call, mandateCurrency),
      counterparty: typeof call.counterparty === "string" ? call.counterparty.trim() : "",
      decision: decision.decision,
      reasonCode: decision.reasonCode,
      timestamp: evaluatedAt.toISOString(),
    };
    const preimage = receiptPreimage(body);
    const receiptHash = await sha256Hex(preimage);
    const signature = await sign(this.keys, preimage);
    const receipt: ExecutionReceipt = { ...body, receiptHash, signature };
    this.receipts.push(receipt);
    return receipt;
  }
}

function authorizationInstant(call: CallRequest, clock: (() => Date) | undefined): Date {
  const instant = call.now ?? clock?.() ?? new Date();
  if (Number.isNaN(instant.getTime())) {
    throw new Error("Authorization clock did not return a valid Date.");
  }
  return instant;
}

/**
 * SHA-256, lowercase hex, of UTF-8(`dsn.v0.1.args` + "\n" + RFC 8785 JSON).
 * `undefined` args are digested as JSON null. This digest does not mean the handler saw the args.
 */
export async function digestArgs(args: unknown): Promise<string> {
  return sha256Hex(domainBytes(ARGS_DOMAIN, canonicalize(args ?? null)));
}

/** Stable digest used when arguments cannot be canonicalized. Distinct from `dsn.v0.1.args`. */
async function unrepresentableArgsDigest(): Promise<string> {
  return sha256Hex(domainBytes("dsn.v0.1.args.unrepresentable", "null"));
}

async function digestArgsForReceipt(args: unknown): Promise<{ digest: string; representable: boolean }> {
  try {
    return { digest: await digestArgs(args), representable: true };
  } catch (error) {
    if (!(error instanceof CanonicalError)) throw error;
    return { digest: await unrepresentableArgsDigest(), representable: false };
  }
}

function malformedIfAllowed(decision: PolicyDecision): PolicyDecision {
  if (decision.decision === "DENY") return decision;
  return {
    decision: "DENY",
    reasonCode: "MALFORMED",
    mandateId: decision.mandateId,
    remaining: null,
    currency: decision.currency,
  };
}

export function receiptPreimage(body: ReceiptBody): Uint8Array {
  return domainBytes(RECEIPT_DOMAIN, canonicalize(bodyOf(body)));
}

/**
 * Cryptographic integrity of the supplied receipts: each hash, the prevHash
 * link, the sequence, and the Ed25519 signature. A valid result does not prove
 * the log is complete. Pass `expectedHead` from outside this array to detect
 * a truncated tail. The last hash inside the array is not that check.
 *
 * `expectedHead` is a separate completeness question. Chain integrity is
 * reported first; a broken link does not become `HEAD_MISMATCH`.
 */
export async function verifyLedgerChain(
  receipts: readonly ExecutionReceipt[],
  publicKey: string,
  options?: { expectedHead?: string },
): Promise<ChainVerification> {
  let previousHash = GENESIS_HASH;
  for (let index = 0; index < receipts.length; index += 1) {
    const receipt = receipts[index];
    if (!receipt) {
      return broken(index, "HASH_MISMATCH", receipts, null, null);
    }
    if (!isReceiptShape(receipt)) {
      return broken(index, "HASH_MISMATCH", receipts, null, receipt.receiptHash);
    }
    if (receipt.seq !== index) {
      return broken(index, "SEQ_MISMATCH", receipts, null, receipt.receiptHash);
    }
    if (receipt.prevHash !== previousHash) {
      return broken(index, "LINK_MISMATCH", receipts, previousHash, receipt.prevHash);
    }
    const preimage = receiptPreimage(bodyOf(receipt));
    const expectedHash = await sha256Hex(preimage);
    if (expectedHash !== receipt.receiptHash) {
      return broken(index, "HASH_MISMATCH", receipts, expectedHash, receipt.receiptHash);
    }
    const signatureOk = await verify(publicKey, preimage, receipt.signature);
    if (!signatureOk) {
      return broken(index, "INVALID_SIGNATURE", receipts, expectedHash, receipt.receiptHash);
    }
    previousHash = receipt.receiptHash;
  }

  const head = receipts.at(-1)?.receiptHash ?? null;
  if (options?.expectedHead !== undefined && options.expectedHead !== (head ?? "")) {
    return {
      valid: false,
      checked: receipts.length,
      head,
      brokenAt: receipts.length > 0 ? receipts.length - 1 : null,
      reason: "HEAD_MISMATCH",
      expectedHash: options.expectedHead,
      storedHash: head,
    };
  }

  return {
    valid: true,
    checked: receipts.length,
    head,
    brokenAt: null,
    reason: "OK",
    expectedHash: head,
    storedHash: head,
  };
}

function bodyOf(receipt: ReceiptBody): ReceiptBody {
  return {
    seq: receipt.seq,
    prevHash: receipt.prevHash,
    mandateId: receipt.mandateId,
    agentId: receipt.agentId,
    tool: receipt.tool,
    argsDigest: receipt.argsDigest,
    amount: receipt.amount,
    currency: receipt.currency,
    counterparty: receipt.counterparty,
    decision: receipt.decision,
    reasonCode: receipt.reasonCode,
    timestamp: receipt.timestamp,
  };
}

function broken(
  index: number,
  reason: ChainFailure,
  receipts: readonly ExecutionReceipt[],
  expectedHash: string | null,
  storedHash: string | null,
): ChainVerification {
  return {
    valid: false,
    checked: index,
    head: receipts.at(-1)?.receiptHash ?? null,
    brokenAt: index,
    reason,
    expectedHash,
    storedHash,
  };
}

const RECEIPT_FIELDS = new Set([
  "seq",
  "prevHash",
  "mandateId",
  "agentId",
  "tool",
  "argsDigest",
  "amount",
  "currency",
  "counterparty",
  "decision",
  "reasonCode",
  "timestamp",
  "receiptHash",
  "signature",
]);

function isReceiptShape(receipt: ExecutionReceipt): boolean {
  if (Object.keys(receipt).some((key) => !RECEIPT_FIELDS.has(key))) return false;
  if (receipt.decision !== "ALLOW" && receipt.decision !== "DENY") return false;
  return isUtcTimestamp(receipt.timestamp);
}

/**
 * Demo receipts may record an unparseable amount as `0.00` so the chain can
 * still be signed. Money receipts never invent `0.00` or a fallback currency:
 * a missing amount or currency is stored as an empty string.
 */
function recordedAmount(call: CallRequest, mandateCurrency: string | undefined): string {
  if (call.money) {
    if (typeof call.amount !== "string") return "";
    const currency = recordedCurrency(call, mandateCurrency);
    if (!currency) return call.amount.slice(0, 64);
    try {
      return formatAmount(parseAmount(call.amount, currency), currency);
    } catch {
      return call.amount.slice(0, 64);
    }
  }
  try {
    return formatAmount(parseAmount(amountToString(call.amount), mandateCurrency || "USD"), mandateCurrency || "USD");
  } catch {
    return "0.00";
  }
}

function recordedCurrency(call: CallRequest, mandateCurrency: string | undefined): string {
  const provided = typeof call.currency === "string" ? call.currency.trim() : "";
  if (call.money) return provided;
  return provided || mandateCurrency || "UNK";
}
