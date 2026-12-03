import { CanonicalError, canonicalize } from "./canonical.js";
import { domainBytes, RECEIPT_DOMAIN, sha256Hex, sign, verify, type KeyPair } from "./crypto.js";
import { amountToString, formatMinor, parseMinor } from "./money.js";
import {
  verifyCall,
  type CallRequest,
  type PolicyDecision,
  type ReasonCode,
  type SignedMandate,
} from "./policy.js";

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

/**
 * Append-only execution log. Every allow and every deny is signed and linked
 * to the previous receipt by SHA-256. Appends are serialized so sequence
 * numbers and spend checks stay consistent under concurrent calls.
 */
export class ExecutionLedger {
  private readonly receipts: ExecutionReceipt[] = [];
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly keys: KeyPair) {}

  get publicKey(): string {
    return this.keys.publicKey;
  }

  list(): readonly ExecutionReceipt[] {
    return this.receipts;
  }

  spent(mandateId: string, currency?: string): string {
    let total = 0n;
    for (const receipt of this.receipts) {
      if (receipt.decision !== "ALLOW" || receipt.mandateId !== mandateId) continue;
      if (currency && receipt.currency !== currency) continue;
      total += parseMinor(receipt.amount);
    }
    return formatMinor(total);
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
    const mandateId = input.mandate.mandate?.mandateId ?? "";
    const currency = input.mandate.mandate?.spendCap?.currency;
    const spent = this.spent(mandateId, currency);
    const started = performance.now();
    const decision = await verifyCall(input.mandate, input.call, {
      publicKey: this.keys.publicKey,
      isRevoked: input.isRevoked,
      getSpent: () => spent,
    });
    const verifyMs = performance.now() - started;
    const digested = await digestArgsForReceipt(input.call.args);
    const recorded = digested.representable ? decision : malformedIfAllowed(decision);
    const receipt = await this.appendUnlocked(input, recorded, digested.digest);
    return { decision: recorded, receipt, verifyMs };
  }

  private async appendUnlocked(
    input: LedgerAuthorizeInput,
    decision: PolicyDecision,
    argsDigest: string,
  ): Promise<ExecutionReceipt> {
    const previous = this.receipts.at(-1);
    const amount = safeAmount(input.call.amount);
    const body: ReceiptBody = {
      seq: this.receipts.length,
      prevHash: previous?.receiptHash ?? GENESIS_HASH,
      mandateId: decision.mandateId || input.mandate.mandate?.mandateId || "unknown",
      agentId: input.mandate.mandate?.subject || "unknown",
      tool: input.call.tool || "unknown",
      argsDigest,
      amount,
      currency: input.call.currency?.trim() || input.mandate.mandate?.spendCap?.currency || "UNK",
      counterparty: input.call.counterparty?.trim() ?? "",
      decision: decision.decision,
      reasonCode: decision.reasonCode,
      timestamp: (input.call.now ?? new Date()).toISOString(),
    };
    const preimage = receiptPreimage(body);
    const receiptHash = await sha256Hex(preimage);
    const signature = await sign(this.keys, preimage);
    const receipt: ExecutionReceipt = { ...body, receiptHash, signature };
    this.receipts.push(receipt);
    return receipt;
  }
}

export async function digestArgs(args: unknown): Promise<string> {
  return sha256Hex(domainBytes("dsn.v0.1.args", canonicalize(args ?? null)));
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
 * Independent verifier. Recomputes every hash, checks the prevHash link,
 * and checks the Ed25519 signature against the pinned ledger key.
 * A single mutated field, a reordered record, or a forged signature fails the chain.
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

function safeAmount(amount: string | number | undefined): string {
  try {
    return formatMinor(parseMinor(amountToString(amount)));
  } catch {
    return "0.00";
  }
}
