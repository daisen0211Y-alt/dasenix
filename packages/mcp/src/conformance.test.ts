import { describe, expect, it } from "vitest";
import { verifyLedgerChain } from "@dasenix/core";
import { MandateDeniedError, withMandateGuard } from "./guard.js";
import { MandateSession } from "./session.js";

async function session(overrides: { maxPerCall?: string; maxTotal?: string; expiresAt?: string } = {}) {
  return MandateSession.issue({
    issuer: "Northwind Treasury",
    subject: "agent:ap-clerk-07",
    allowedTools: ["payments.transfer"],
    spendCap: {
      maxPerCall: overrides.maxPerCall ?? "10.00",
      maxTotal: overrides.maxTotal ?? "20.00",
      currency: "USD",
    },
    allowedCounterparties: ["vendor:alpine-parts"],
    expiresAt: overrides.expiresAt ?? new Date(Date.now() + 86_400_000).toISOString(),
    policyMeta: ["INTERNAL_TREASURY"],
  });
}

function transfer(authority: MandateSession, extra: { currency?: (amount: string) => string; now?: () => Date } = {}) {
  let invocations = 0;
  const guarded = withMandateGuard(
    "payments.transfer",
    async (args: { amount: string | number; to: string }) => {
      invocations += 1;
      return { ok: true as const, amount: args.amount };
    },
    {
      session: authority,
      amount: (args) => args.amount,
      counterparty: (args) => args.to,
      ...(extra.currency ? { currency: (args: { amount: string | number }) => extra.currency?.(String(args.amount)) } : {}),
      ...(extra.now ? { now: extra.now } : {}),
    },
  );
  return { guarded, invocations: () => invocations };
}

describe("MCP guard conformance", () => {
  it("allows the exact per-call limit and denies one cent over it", async () => {
    const authority = await session();
    const { guarded, invocations } = transfer(authority);

    await expect(guarded({ amount: "10.00", to: "vendor:alpine-parts" })).resolves.toMatchObject({ ok: true });
    await expect(guarded({ amount: "10.01", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      name: "MandateDeniedError",
      reasonCode: "EXCEEDS_PER_CALL_CAP",
    });
    expect(invocations()).toBe(1);
    expect(authority.spent()).toBe("10.00");
  });

  it("allows the cumulative boundary and denies the following call", async () => {
    const authority = await session();
    const { guarded, invocations } = transfer(authority);
    await guarded({ amount: "10.00", to: "vendor:alpine-parts" });
    await guarded({ amount: "10.00", to: "vendor:alpine-parts" });
    await expect(guarded({ amount: "0.01", to: "vendor:alpine-parts" })).rejects.toBeInstanceOf(MandateDeniedError);
    await expect(guarded({ amount: "0.01", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      reasonCode: "EXCEEDS_TOTAL_CAP",
    });
    expect(invocations()).toBe(2);
    expect(authority.spent()).toBe("20.00");
  });

  it("denies NaN, Infinity, and negative amounts before the handler runs", async () => {
    const authority = await session();
    const { guarded, invocations } = transfer(authority);
    for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, "-5.00"] as const) {
      await expect(guarded({ amount, to: "vendor:alpine-parts" })).rejects.toMatchObject({ reasonCode: "MALFORMED" });
    }
    expect(invocations()).toBe(0);
    expect(authority.spent()).toBe("0.00");
    expect(authority.receipts()).toHaveLength(5);
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({
      valid: true,
      reason: "OK",
      checked: 5,
    });
  });

  it("denies a currency the mandate does not authorize", async () => {
    const authority = await session();
    const { guarded, invocations } = transfer(authority, { currency: () => "EUR" });
    await expect(guarded({ amount: "1.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      reasonCode: "CURRENCY_MISMATCH",
    });
    expect(invocations()).toBe(0);
    expect(authority.spent()).toBe("0.00");
  });

  it("denies every call after the kill switch, including a later in-policy call", async () => {
    const authority = await session();
    const { guarded, invocations } = transfer(authority);
    await guarded({ amount: "1.00", to: "vendor:alpine-parts" });
    authority.revoke();
    await expect(guarded({ amount: "1.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({ reasonCode: "REVOKED" });
    await expect(guarded({ amount: "1.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({ reasonCode: "REVOKED" });
    expect(invocations()).toBe(1);
    expect(authority.spent()).toBe("1.00");
    expect(authority.isRevoked()).toBe(true);
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({
      valid: true,
      checked: 3,
      reason: "OK",
    });
  });

  it("rejects an expired mandate from the guard clock", async () => {
    const expiresAt = "2031-06-15T00:00:00.000Z";
    const authority = await session({ expiresAt });
    const { guarded, invocations } = transfer(authority, {
      now: () => new Date(expiresAt),
    });
    await expect(guarded({ amount: "1.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      reasonCode: "EXPIRED",
    });
    expect(invocations()).toBe(0);
  });
});
