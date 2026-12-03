import { describe, expect, it } from "vitest";
import { CanonicalError, canonicalize } from "./canonical.js";
import {
  domainBytes,
  generateKeyPair,
  MANDATE_DOMAIN,
  RECEIPT_DOMAIN,
  sha256Hex,
  verify,
} from "./crypto.js";
import {
  ExecutionLedger,
  receiptPreimage,
  verifyLedgerChain,
  type ExecutionReceipt,
} from "./ledger.js";
import { issueMandate, type MandateDraft } from "./mandate.js";
import { mandateSigningBytes, verifyCall, verifyMandateSignature, type SignedMandate } from "./policy.js";
import type { KeyPair } from "./crypto.js";

const decoder = new TextDecoder();

function draft(overrides: Partial<MandateDraft> = {}): MandateDraft {
  return {
    issuer: "Northwind Treasury",
    subject: "agent:ap-clerk-07",
    allowedTools: ["payments.transfer", "crm.read_customer"],
    spendCap: { maxPerCall: "10.00", maxTotal: "20.00", currency: "USD" },
    allowedCounterparties: ["vendor:alpine-parts"],
    expiresAt: "2032-01-01T00:00:00.000Z",
    policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
    ...overrides,
  };
}

async function issued(overrides: Partial<MandateDraft> = {}) {
  const keys = await generateKeyPair();
  const signed = await issueMandate(draft(overrides), keys);
  return { keys, signed };
}

function pay(amount: string | number, extra: { currency?: string; now?: Date; tool?: string } = {}) {
  return {
    tool: extra.tool ?? "payments.transfer",
    amount,
    currency: extra.currency ?? "USD",
    counterparty: "vendor:alpine-parts",
    ...(extra.now ? { now: extra.now } : {}),
  };
}

function options(keys: KeyPair, spent = "0.00", revoked = false) {
  return {
    publicKey: keys.publicKey,
    isRevoked: () => revoked,
    getSpent: () => spent,
  };
}

async function chainOf(count = 3) {
  const { keys, signed } = await issued({
    spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
  });
  const ledger = new ExecutionLedger(keys);
  for (let index = 0; index < count; index += 1) {
    await ledger.authorize({
      mandate: signed,
      call: pay(`${index + 1}.00`),
      isRevoked: () => false,
    });
  }
  const receipts = ledger.list().map((receipt) => ({ ...receipt }));
  return { keys, signed, receipts };
}

function clone(receipts: readonly ExecutionReceipt[]): ExecutionReceipt[] {
  return receipts.map((receipt) => ({ ...receipt }));
}

describe("canonical JSON", () => {
  it("is invariant under object key order, including nested objects", async () => {
    const left = {
      z: 1,
      a: { b: 2, a: { d: true, c: null } },
      m: "northwind",
      list: [{ z: 1, a: 2 }],
    };
    const right = {
      list: [{ a: 2, z: 1 }],
      m: "northwind",
      a: { a: { c: null, d: true }, b: 2 },
      z: 1,
    };
    expect(canonicalize(left)).toBe(canonicalize(right));
    expect(canonicalize({ amount: "10.00", memo: undefined, id: "x" })).toBe(
      canonicalize({ id: "x", amount: "10.00" }),
    );

    const { digestArgs } = await import("./ledger.js");
    expect(await digestArgs(left)).toBe(await digestArgs(right));
  });

  it("preserves array order and rejects non-finite numbers", () => {
    expect(canonicalize(["a", "b"])).not.toBe(canonicalize(["b", "a"]));
    expect(canonicalize({ tags: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"] })).not.toBe(
      canonicalize({ tags: ["INTERNAL_TREASURY", "EU_AI_ACT_ART14"] }),
    );
    expect(() => canonicalize(Number.NaN)).toThrow(CanonicalError);
    expect(() => canonicalize(Number.POSITIVE_INFINITY)).toThrow(CanonicalError);
    expect(() => canonicalize({ amount: Number.NEGATIVE_INFINITY })).toThrow(CanonicalError);
  });

  it("keeps a mandate signature valid when keys are reordered and invalid when an array changes", async () => {
    const { keys, signed } = await issued();
    const reordered: SignedMandate = {
      signature: signed.signature,
      publicKey: signed.publicKey,
      mandate: {
        policyMeta: [...signed.mandate.policyMeta],
        expiresAt: signed.mandate.expiresAt,
        allowedCounterparties: [...signed.mandate.allowedCounterparties],
        spendCap: {
          currency: signed.mandate.spendCap.currency,
          maxTotal: signed.mandate.spendCap.maxTotal,
          maxPerCall: signed.mandate.spendCap.maxPerCall,
        },
        allowedTools: [...signed.mandate.allowedTools],
        subject: signed.mandate.subject,
        issuer: signed.mandate.issuer,
        mandateId: signed.mandate.mandateId,
      },
    };
    expect(canonicalize(reordered.mandate)).toBe(canonicalize(signed.mandate));
    expect(await verifyMandateSignature(reordered)).toBe(true);
    expect(
      await verify(keys.publicKey, await mandateSigningBytes(reordered.mandate), signed.signature),
    ).toBe(true);

    const retagged = {
      ...signed,
      mandate: { ...signed.mandate, policyMeta: [...signed.mandate.policyMeta].reverse() },
    };
    expect(await verifyMandateSignature(retagged)).toBe(false);
  });
});

describe("domain separation", () => {
  it("never accepts a dsn.v0.1.mandate signature as dsn.v0.1.receipt", async () => {
    const { keys, signed } = await issued();
    const mandateBytes = await mandateSigningBytes(signed.mandate);
    const canonical = decoder.decode(mandateBytes).slice(`${MANDATE_DOMAIN}\n`.length);
    expect(decoder.decode(mandateBytes).startsWith(`${MANDATE_DOMAIN}\n`)).toBe(true);
    expect(await verify(keys.publicKey, mandateBytes, signed.signature)).toBe(true);
    expect(await verify(keys.publicKey, domainBytes(RECEIPT_DOMAIN, canonical), signed.signature)).toBe(false);
    expect(MANDATE_DOMAIN).toBe("dsn.v0.1.mandate");
    expect(RECEIPT_DOMAIN).toBe("dsn.v0.1.receipt");
  });

  it("never accepts a dsn.v0.1.receipt signature as dsn.v0.1.mandate", async () => {
    const { keys, receipts } = await chainOf(1);
    const receipt = receipts[0];
    expect(receipt).toBeDefined();
    if (!receipt) return;

    const receiptBytes = receiptPreimage(receipt);
    const canonical = decoder.decode(receiptBytes).slice(`${RECEIPT_DOMAIN}\n`.length);
    expect(decoder.decode(receiptBytes).startsWith(`${RECEIPT_DOMAIN}\n`)).toBe(true);
    expect(await verify(keys.publicKey, receiptBytes, receipt.signature)).toBe(true);
    expect(await verify(keys.publicKey, domainBytes(MANDATE_DOMAIN, canonical), receipt.signature)).toBe(false);
  });
});

describe("spend cap boundaries", () => {
  it("allows a call at the exact per-call limit", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const decision = await ledger.authorize({
      mandate: signed,
      call: pay("10.00"),
      isRevoked: () => false,
    });
    expect(decision.decision).toMatchObject({ decision: "ALLOW", reasonCode: "VALID", remaining: "10.00" });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("10.00");
  });

  it("denies one cent over the per-call limit and does not count it", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const over = await ledger.authorize({
      mandate: signed,
      call: pay("10.01"),
      isRevoked: () => false,
    });
    expect(over.decision).toMatchObject({
      decision: "DENY",
      reasonCode: "EXCEEDS_PER_CALL_CAP",
      remaining: "20.00",
    });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("0.00");
  });

  it("allows cumulative spend that lands on the exact total cap", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const authorize = (amount: string) =>
      ledger.authorize({ mandate: signed, call: pay(amount), isRevoked: () => false });

    expect((await authorize("10.00")).decision).toMatchObject({ decision: "ALLOW", remaining: "10.00" });
    expect((await authorize("10.00")).decision).toMatchObject({ decision: "ALLOW", remaining: "0.00" });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("20.00");
  });

  it("denies the next call once the cumulative cap is exhausted", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const authorize = (amount: string) =>
      ledger.authorize({ mandate: signed, call: pay(amount), isRevoked: () => false });

    await authorize("10.00");
    await authorize("10.00");
    const next = await authorize("0.01");
    expect(next.decision).toMatchObject({
      decision: "DENY",
      reasonCode: "EXCEEDS_TOTAL_CAP",
      remaining: "0.00",
    });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("20.00");
  });
});

describe("adversarial spend inputs", () => {
  it("denies arguments that cannot be canonicalized and still chains the receipt", async () => {
    const { keys, signed } = await issued({
      spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
    });
    const ledger = new ExecutionLedger(keys);
    const decision = await ledger.authorize({
      mandate: signed,
      call: { ...pay("1.00"), args: { memo: Number.NaN } },
      isRevoked: () => false,
    });
    expect(decision.decision).toMatchObject({ decision: "DENY", reasonCode: "MALFORMED" });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("0.00");
    expect(await verifyLedgerChain(ledger.list(), keys.publicKey)).toMatchObject({
      valid: true,
      reason: "OK",
      checked: 1,
    });
  });

  it("denies NaN and does not advance spend", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const decision = await ledger.authorize({
      mandate: signed,
      call: pay(Number.NaN),
      isRevoked: () => false,
    });
    expect(decision.decision).toMatchObject({ decision: "DENY", reasonCode: "MALFORMED" });
    expect((await verifyCall(signed, pay("NaN"), options(keys))).reasonCode).toBe("MALFORMED");
    expect(ledger.spent(signed.mandate.mandateId)).toBe("0.00");
  });

  it("denies Infinity", async () => {
    const { keys, signed } = await issued();
    expect((await verifyCall(signed, pay(Number.POSITIVE_INFINITY), options(keys))).reasonCode).toBe("MALFORMED");
    expect((await verifyCall(signed, pay(Number.NEGATIVE_INFINITY), options(keys))).reasonCode).toBe("MALFORMED");
    expect((await verifyCall(signed, pay("Infinity"), options(keys))).reasonCode).toBe("MALFORMED");
  });

  it("denies negative amounts", async () => {
    const { keys, signed } = await issued();
    expect((await verifyCall(signed, pay("-0.01"), options(keys))).reasonCode).toBe("MALFORMED");
    expect((await verifyCall(signed, pay(-1), options(keys))).reasonCode).toBe("MALFORMED");
    expect((await verifyCall(signed, pay("-10.00"), options(keys))).reasonCode).toBe("MALFORMED");
  });

  it("denies a currency other than the mandate currency", async () => {
    const { keys, signed } = await issued();
    expect((await verifyCall(signed, pay("1.00", { currency: "EUR" }), options(keys))).reasonCode).toBe(
      "CURRENCY_MISMATCH",
    );
    expect((await verifyCall(signed, pay("1.00", { currency: "usd" }), options(keys))).reasonCode).toBe(
      "CURRENCY_MISMATCH",
    );
    expect((await verifyCall(signed, pay("1.00", { currency: "USD" }), options(keys))).decision).toBe("ALLOW");
  });
});

describe("expiry and kill switch", () => {
  it("rejects a mandate at the exact expiry instant and allows the millisecond before", async () => {
    const expiresAt = new Date("2031-06-15T00:00:00.000Z");
    const { keys, signed } = await issued({ expiresAt: expiresAt.toISOString() });
    const before = await verifyCall(signed, pay("1.00", { now: new Date(expiresAt.getTime() - 1) }), options(keys));
    const at = await verifyCall(signed, pay("1.00", { now: expiresAt }), options(keys));
    const after = await verifyCall(signed, pay("1.00", { now: new Date(expiresAt.getTime() + 1) }), options(keys));
    expect(before.decision).toBe("ALLOW");
    expect(at.reasonCode).toBe("EXPIRED");
    expect(after.reasonCode).toBe("EXPIRED");
  });

  it("rejects a revoked mandate immediately and denies every later call", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    let revoked = false;
    const authorize = () =>
      ledger.authorize({
        mandate: signed,
        call: pay("1.00"),
        isRevoked: () => revoked,
      });

    expect((await authorize()).decision.decision).toBe("ALLOW");
    revoked = true;
    expect((await authorize()).decision).toMatchObject({ decision: "DENY", reasonCode: "REVOKED" });
    expect((await authorize()).decision).toMatchObject({ decision: "DENY", reasonCode: "REVOKED" });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("1.00");
    expect(await verifyLedgerChain(ledger.list(), keys.publicKey)).toMatchObject({
      valid: true,
      reason: "OK",
      checked: 3,
    });
  });
});

describe("hash-chain integrity", () => {
  it("reports HASH_MISMATCH when a receipt payload is tampered", async () => {
    const { keys, receipts } = await chainOf();
    const tampered = clone(receipts);
    const first = tampered[0];
    expect(first).toBeDefined();
    if (!first) return;
    tampered[0] = { ...first, amount: "999999.00" };

    const verdict = await verifyLedgerChain(tampered, keys.publicKey);
    expect(verdict).toMatchObject({ valid: false, reason: "HASH_MISMATCH", brokenAt: 0 });
    expect(verdict.expectedHash).not.toBe(verdict.storedHash);
  });

  it("reports HASH_MISMATCH when a receipt timestamp is tampered", async () => {
    const { keys, receipts } = await chainOf();
    const tampered = clone(receipts);
    const first = tampered[0];
    expect(first).toBeDefined();
    if (!first) return;
    tampered[0] = { ...first, timestamp: "1999-01-01T00:00:00.000Z" };
    expect(await verifyLedgerChain(tampered, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "HASH_MISMATCH",
      brokenAt: 0,
    });
  });

  it("reports HASH_MISMATCH when a receipt decision is tampered", async () => {
    const { keys, receipts } = await chainOf();
    const tampered = clone(receipts);
    const first = tampered[0];
    expect(first).toBeDefined();
    if (!first) return;
    tampered[0] = { ...first, decision: "DENY", reasonCode: "REVOKED" };
    expect(await verifyLedgerChain(tampered, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "HASH_MISMATCH",
      brokenAt: 0,
    });
  });

  it("reports HASH_MISMATCH when a middle receipt is modified", async () => {
    const { keys, receipts } = await chainOf();
    const tampered = clone(receipts);
    const middle = tampered[1];
    expect(middle).toBeDefined();
    if (!middle) return;
    tampered[1] = { ...middle, amount: "0.01", tool: "payments.refund" };
    expect(await verifyLedgerChain(tampered, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "HASH_MISMATCH",
      brokenAt: 1,
    });
  });

  it("reports INVALID_SIGNATURE when a middle receipt is rewritten without a new signature", async () => {
    const { keys, receipts } = await chainOf();
    const tampered = clone(receipts);
    const middle = tampered[1];
    expect(middle).toBeDefined();
    if (!middle) return;
    const rewritten = { ...middle, amount: "0.01" };
    tampered[1] = { ...rewritten, receiptHash: await sha256Hex(receiptPreimage(rewritten)) };
    expect(await verifyLedgerChain(tampered, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "INVALID_SIGNATURE",
      brokenAt: 1,
    });
  });

  it("reports SEQ_MISMATCH when receipts are reordered", async () => {
    const { keys, receipts } = await chainOf();
    const reordered = [receipts[2], receipts[0], receipts[1]].filter(
      (receipt): receipt is ExecutionReceipt => Boolean(receipt),
    );
    expect(await verifyLedgerChain(reordered, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "SEQ_MISMATCH",
      brokenAt: 0,
    });
  });

  it("reports SEQ_MISMATCH when sequence numbers are rewritten", async () => {
    const { keys, receipts } = await chainOf();
    const tampered = clone(receipts);
    const middle = tampered[1];
    expect(middle).toBeDefined();
    if (!middle) return;
    tampered[1] = { ...middle, seq: 9 };
    expect(await verifyLedgerChain(tampered, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "SEQ_MISMATCH",
      brokenAt: 1,
    });
  });

  it("reports SEQ_MISMATCH when a middle receipt is removed", async () => {
    const { keys, receipts } = await chainOf();
    const truncated = [receipts[0], receipts[2]].filter((receipt): receipt is ExecutionReceipt => Boolean(receipt));
    expect(await verifyLedgerChain(truncated, keys.publicKey)).toMatchObject({
      valid: false,
      reason: "SEQ_MISMATCH",
      brokenAt: 1,
    });
  });

  it("reports HEAD_MISMATCH when the tail is truncated against a known head", async () => {
    const { keys, receipts } = await chainOf();
    const head = receipts.at(-1)?.receiptHash ?? "";
    const truncated = receipts.slice(0, -1);
    expect(await verifyLedgerChain(truncated, keys.publicKey, { expectedHead: head })).toMatchObject({
      valid: false,
      reason: "HEAD_MISMATCH",
      expectedHash: head,
      storedHash: truncated.at(-1)?.receiptHash,
    });
  });
});
