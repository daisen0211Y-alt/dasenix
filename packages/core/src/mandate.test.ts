import { describe, expect, it } from "vitest";
import { canonicalize } from "./canonical.js";
import { domainBytes, fingerprint, generateKeyPair, sign, verify, MANDATE_DOMAIN } from "./crypto.js";
import { ExecutionLedger } from "./ledger.js";
import { issueMandate } from "./mandate.js";
import { matchPattern } from "./match.js";
import { normalizeAmount, parseMinor } from "./money.js";
import { verifyCall, verifyMandateSignature } from "./policy.js";
import type { MandateDraft as Draft } from "./mandate.js";
import { RevocationRegistry } from "./revocation.js";

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    issuer: "Northwind Treasury",
    subject: "agent:ap-clerk-07",
    allowedTools: ["payments.transfer", "payments.refund", "crm.read_customer"],
    spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
    allowedCounterparties: ["vendor:alpine-parts", "vendor:northwind-logistics"],
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
    ...overrides,
  };
}

async function issued(overrides: Partial<Draft> = {}) {
  const keys = await generateKeyPair();
  const signed = await issueMandate(draft(overrides), keys);
  const revocation = new RevocationRegistry();
  return { keys, signed, revocation };
}

function call(amount: string, extra: { tool?: string; counterparty?: string; currency?: string; now?: Date } = {}) {
  return {
    tool: extra.tool ?? "payments.transfer",
    amount,
    counterparty: extra.counterparty ?? "vendor:alpine-parts",
    currency: extra.currency ?? "USD",
    ...(extra.now ? { now: extra.now } : {}),
  };
}

describe("Ed25519", () => {
  it("signs and verifies a round trip, and rejects a different key or a flipped message", async () => {
    const keys = await generateKeyPair();
    const other = await generateKeyPair();
    const message = domainBytes(MANDATE_DOMAIN, "northwind");
    const signature = await sign(keys, message);
    // Flip a character that sits fully inside the 64 signature bytes.
    // The final base64url character can be padding and may not change the decoded key.
    const flipped = `A${signature.slice(1)}` === signature ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;

    expect(await verify(keys.publicKey, message, signature)).toBe(true);
    expect(await verify(other.publicKey, message, signature)).toBe(false);
    expect(await verify(keys.publicKey, domainBytes(MANDATE_DOMAIN, "northwind!"), signature)).toBe(false);
    expect(await verify(keys.publicKey, message, flipped)).toBe(false);
    expect(await fingerprint(keys.publicKey)).toMatch(/^ed25519:[0-9a-f]{12}$/u);
  });
});

describe("mandate signature", () => {
  it("covers canonical content, so key order does not matter and a mutated field does", async () => {
    const { keys, signed } = await issued();
    expect(await verifyMandateSignature(signed)).toBe(true);

    const shuffled = {
      policyMeta: [...signed.mandate.policyMeta],
      expiresAt: signed.mandate.expiresAt,
      allowedCounterparties: [...signed.mandate.allowedCounterparties],
      spendCap: {
        currency: signed.mandate.spendCap.currency,
        maxTotal: signed.mandate.spendCap.maxTotal,
        maxPerCall: signed.mandate.spendCap.maxPerCall,
      },
      subject: signed.mandate.subject,
      issuer: signed.mandate.issuer,
      allowedTools: [...signed.mandate.allowedTools],
      mandateId: signed.mandate.mandateId,
    };
    expect(canonicalize(shuffled)).toBe(canonicalize(signed.mandate));
    expect(await verify(keys.publicKey, domainBytes(MANDATE_DOMAIN, canonicalize(shuffled)), signed.signature)).toBe(true);

    const forged = { ...signed, mandate: { ...signed.mandate, subject: "agent:rogue" } };
    expect(await verifyMandateSignature(forged)).toBe(false);
  });

  it("rejects a mandate re-signed by an unpinned key", async () => {
    const { signed } = await issued();
    const attacker = await generateKeyPair();
    const resigned = await issueMandate(signed.mandate, attacker);
    const decision = await verifyCall(resigned, call("120.00"), {
      publicKey: signed.publicKey,
      isRevoked: () => false,
      getSpent: () => "0.00",
    });
    expect(decision).toMatchObject({ decision: "DENY", reasonCode: "INVALID_SIGNATURE" });
  });
});

describe("policy verifier", () => {
  it("allows an in-policy payment and reports the remaining cap", async () => {
    const { keys, signed, revocation } = await issued();
    const decision = await verifyCall(signed, call("120.00"), {
      publicKey: keys.publicKey,
      isRevoked: (id) => revocation.isRevoked(id),
      getSpent: () => "0.00",
    });
    expect(decision).toMatchObject({
      decision: "ALLOW",
      reasonCode: "VALID",
      remaining: "880.00",
      currency: "USD",
    });
  });

  it("matches exact tools and globs, and denies everything else", async () => {
    expect(matchPattern("payments.*", "payments.transfer")).toBe(true);
    expect(matchPattern("payments.*", "payments")).toBe(false);
    expect(matchPattern("db.*", "db.drop_table")).toBe(true);
    expect(matchPattern("*", "db.drop_table")).toBe(true);

    const { keys, signed, revocation } = await issued();
    const options = {
      publicKey: keys.publicKey,
      isRevoked: (id: string) => revocation.isRevoked(id),
      getSpent: () => "0.00",
    };
    expect((await verifyCall(signed, call("0.00", { tool: "crm.read_customer", counterparty: "" }), options)).reasonCode).toBe(
      "VALID",
    );
    expect((await verifyCall(signed, call("0.00", { tool: "db.drop_table", counterparty: "" }), options)).reasonCode).toBe(
      "TOOL_OUT_OF_SCOPE",
    );

    const globbed = await issued({ allowedTools: ["payments.*"] });
    const globOptions = {
      publicKey: globbed.keys.publicKey,
      isRevoked: () => false,
      getSpent: () => "0.00",
    };
    expect((await verifyCall(globbed.signed, call("10.00", { tool: "payments.refund" }), globOptions)).decision).toBe("ALLOW");
    expect((await verifyCall(globbed.signed, call("10.00", { tool: "payroll.run" }), globOptions)).reasonCode).toBe(
      "TOOL_OUT_OF_SCOPE",
    );
  });

  it("enforces the per-call cap without moving the cumulative spend", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const atCap = await ledger.authorize({
      mandate: signed,
      call: call("500.00"),
      isRevoked: () => false,
    });
    expect(atCap.decision).toMatchObject({ decision: "ALLOW", remaining: "500.00" });

    const over = await ledger.authorize({
      mandate: signed,
      call: call("500.01"),
      isRevoked: () => false,
    });
    expect(over.decision).toMatchObject({
      decision: "DENY",
      reasonCode: "EXCEEDS_PER_CALL_CAP",
      remaining: "500.00",
    });
    expect(ledger.spent(signed.mandate.mandateId)).toBe("500.00");
  });

  it("enforces the cumulative cap across calls and ignores denied amounts", async () => {
    const { keys, signed } = await issued();
    const ledger = new ExecutionLedger(keys);
    const authorize = (amount: string) =>
      ledger.authorize({ mandate: signed, call: call(amount), isRevoked: () => false });

    expect((await authorize("400.00")).decision).toMatchObject({ decision: "ALLOW", remaining: "600.00" });
    expect((await authorize("400.00")).decision).toMatchObject({ decision: "ALLOW", remaining: "200.00" });
    expect((await authorize("400.00")).decision).toMatchObject({
      decision: "DENY",
      reasonCode: "EXCEEDS_TOTAL_CAP",
      remaining: "200.00",
    });
    expect((await authorize("200.00")).decision).toMatchObject({ decision: "ALLOW", remaining: "0.00" });
    expect((await authorize("0.01")).decision.reasonCode).toBe("EXCEEDS_TOTAL_CAP");
    expect(ledger.spent(signed.mandate.mandateId)).toBe("1000.00");
  });

  it("denies an expired mandate at the exact expiry instant and allows the millisecond before", async () => {
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");
    const { keys, signed } = await issued({ expiresAt: expiresAt.toISOString() });
    const options = { publicKey: keys.publicKey, isRevoked: () => false, getSpent: () => "0.00" };
    expect(
      (await verifyCall(signed, call("10.00", { now: new Date(expiresAt.getTime() - 1) }), options)).decision,
    ).toBe("ALLOW");
    expect(
      (await verifyCall(signed, call("10.00", { now: expiresAt }), options)).reasonCode,
    ).toBe("EXPIRED");
  });

  it("stops every call after the kill switch, including in-policy ones", async () => {
    const { keys, signed, revocation } = await issued();
    revocation.revoke(signed.mandate.mandateId);
    const decision = await verifyCall(signed, call("120.00"), {
      publicKey: keys.publicKey,
      isRevoked: (id) => revocation.isRevoked(id),
      getSpent: () => "0.00",
    });
    expect(decision).toMatchObject({ decision: "DENY", reasonCode: "REVOKED" });
    revocation.restore(signed.mandate.mandateId);
    const restored = await verifyCall(signed, call("120.00"), {
      publicKey: keys.publicKey,
      isRevoked: (id) => revocation.isRevoked(id),
      getSpent: () => "0.00",
    });
    expect(restored.decision).toBe("ALLOW");
  });

  it("prefers revocation over expiry when both apply", async () => {
    const { keys, signed, revocation } = await issued({
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    revocation.revoke(signed.mandate.mandateId);
    const decision = await verifyCall(signed, call("10.00"), {
      publicKey: keys.publicKey,
      isRevoked: (id) => revocation.isRevoked(id),
      getSpent: () => "0.00",
    });
    expect(decision.reasonCode).toBe("REVOKED");
  });

  it("denies unknown counterparties, currency mismatches, and malformed amounts", async () => {
    const { keys, signed } = await issued();
    const options = { publicKey: keys.publicKey, isRevoked: () => false, getSpent: () => "0.00" };
    expect((await verifyCall(signed, call("80.00", { counterparty: "vendor:off-ledger" }), options)).reasonCode).toBe(
      "COUNTERPARTY_NOT_ALLOWED",
    );
    expect((await verifyCall(signed, call("80.00", { currency: "EUR" }), options)).reasonCode).toBe("CURRENCY_MISMATCH");
    expect((await verifyCall(signed, call("12.345"), options)).reasonCode).toBe("MALFORMED");
    expect((await verifyCall(signed, call("0.00", { tool: "crm.read_customer", counterparty: "" }), options)).decision).toBe(
      "ALLOW",
    );
  });

  it("rejects incoherent caps that were somehow signed", async () => {
    const { keys, signed } = await issued({
      spendCap: { maxPerCall: "50.00", maxTotal: "10.00", currency: "USD" },
    });
    const decision = await verifyCall(signed, call("1.00"), {
      publicKey: keys.publicKey,
      isRevoked: () => false,
      getSpent: () => "0.00",
    });
    expect(decision.reasonCode).toBe("MALFORMED");
  });
});

describe("amounts", () => {
  it("parses major units into cents and rejects exponents", () => {
    expect(parseMinor("120")).toBe(12000n);
    expect(parseMinor("0.5")).toBe(50n);
    expect(normalizeAmount("500.1")).toBe("500.10");
    expect(() => parseMinor("1e2")).toThrow();
    expect(() => parseMinor("-1.00")).toThrow();
    expect(() => normalizeAmount(1.1)).toThrow();
  });
});
