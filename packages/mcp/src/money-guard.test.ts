import { describe, expect, it } from "vitest";
import { verifyLedgerChain } from "@dasenix/core";
import { withMoneyGuard } from "./guard.js";
import { MandateSession } from "./session.js";

async function session(overrides: { audience?: string; tenant?: string; currency?: string; maxPerCall?: string; maxTotal?: string } = {}) {
  return MandateSession.issue({
    issuer: "Northwind Treasury",
    subject: "agent:ap-clerk-07",
    allowedTools: ["payments.transfer"],
    spendCap: {
      maxPerCall: overrides.maxPerCall ?? "500.00",
      maxTotal: overrides.maxTotal ?? "1000.00",
      currency: overrides.currency ?? "USD",
    },
    allowedCounterparties: ["vendor:alpine-parts"],
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    policyMeta: ["INTERNAL_TREASURY"],
    ...(overrides.audience ? { audience: overrides.audience } : {}),
    ...(overrides.tenant ? { tenant: overrides.tenant } : {}),
  });
}

const caller = { subject: "agent:ap-clerk-07" };

describe("withMoneyGuard", () => {
  it("requires an explicit amount, currency, and recipient and does not invent zeros", async () => {
    const authority = await session();
    let invoked = false;
    const transfer = withMoneyGuard(
      "payments.transfer",
      async () => {
        invoked = true;
        return { ok: true as const };
      },
      {
        session: authority,
        caller,
        amount: () => undefined as unknown as string,
        currency: () => undefined as unknown as string,
        counterparty: () => undefined as unknown as string,
      },
    );

    await expect(transfer({})).rejects.toMatchObject({ reasonCode: "MALFORMED" });
    expect(invoked).toBe(false);
    expect(authority.receipts()[0]).toMatchObject({
      decision: "DENY",
      reasonCode: "MALFORMED",
      amount: "",
      currency: "",
      counterparty: "",
    });
    expect(authority.spent()).toBe("0.00");
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({ valid: true, checked: 1 });
  });

  it("rejects numbers, negatives, and over-precision instead of rounding them", async () => {
    const authority = await session();
    const transfer = withMoneyGuard(
      "payments.transfer",
      async () => ({ ok: true as const }),
      {
        session: authority,
        caller,
        amount: (args: { amount: string }) => args.amount,
        currency: () => "USD",
        counterparty: () => "vendor:alpine-parts",
      },
    );

    for (const amount of ["1.001", "-1.00", "NaN", "1e2", "Infinity"]) {
      await expect(transfer({ amount })).rejects.toMatchObject({ reasonCode: "MALFORMED" });
      expect(authority.receipts().at(-1)?.amount).toBe(amount);
    }
    await expect(transfer({ amount: 1.1 as unknown as string })).rejects.toMatchObject({ reasonCode: "MALFORMED" });
    expect(authority.receipts().at(-1)?.amount).toBe("");
    expect(authority.spent()).toBe("0.00");
  });

  it("checks the host caller against subject, audience, and tenant", async () => {
    const authority = await session({ audience: "api://treasury", tenant: "northwind" });
    const transfer = (next: { subject: string; audience?: string; tenant?: string }) =>
      withMoneyGuard(
        "payments.transfer",
        async () => ({ ok: true as const }),
        {
          session: authority,
          caller: next,
          amount: () => "10.00",
          currency: () => "USD",
          counterparty: () => "vendor:alpine-parts",
        },
      );

    await expect(transfer({ subject: "agent:other" })({})).rejects.toMatchObject({ reasonCode: "CALLER_MISMATCH" });
    expect(authority.receipts().at(-1)?.agentId).toBe("agent:other");
    await expect(transfer({ subject: caller.subject, audience: "api://other", tenant: "northwind" })({})).rejects.toMatchObject({
      reasonCode: "CALLER_MISMATCH",
    });
    await expect(transfer({ subject: caller.subject, audience: "api://treasury" })({})).rejects.toMatchObject({
      reasonCode: "CALLER_MISMATCH",
    });
    await expect(
      transfer({ subject: caller.subject, audience: "api://treasury", tenant: "northwind" })({}),
    ).resolves.toEqual({ ok: true });
    expect(authority.spent()).toBe("10.00");
  });

  it("accepts an explicit zero and a JPY amount only at that currency's scale", async () => {
    const usd = await session();
    const zero = withMoneyGuard("payments.transfer", async () => ({ ok: true as const }), {
      session: usd,
      caller,
      amount: () => "0.00",
      currency: () => "USD",
      counterparty: () => "vendor:alpine-parts",
    });
    await expect(zero({})).resolves.toEqual({ ok: true });

    const yen = await session({ currency: "JPY", maxPerCall: "500", maxTotal: "1000" });
    const pay = (amount: string) =>
      withMoneyGuard("payments.transfer", async () => ({ ok: true as const }), {
        session: yen,
        caller,
        amount: () => amount,
        currency: () => "JPY",
        counterparty: () => "vendor:alpine-parts",
      });
    await expect(pay("100.5")({})).rejects.toMatchObject({ reasonCode: "MALFORMED" });
    await expect(pay("100")({})).resolves.toEqual({ ok: true });
    expect(yen.spent()).toBe("100");
    expect(yen.receipts().at(-1)).toMatchObject({ amount: "100", currency: "JPY", decision: "ALLOW" });
  });

  it("leaves the ALLOW authorization receipt in place when settlement throws", async () => {
    const authority = await session();
    const now = new Date(Date.parse(authority.mandate.mandate.expiresAt) - 1000);
    const transfer = withMoneyGuard(
      "payments.transfer",
      async () => {
        throw new Error("settlement gateway down");
      },
      {
        session: authority,
        caller,
        amount: () => "15.00",
        currency: () => "USD",
        counterparty: () => "vendor:alpine-parts",
        now: () => now,
      },
    );
    await expect(transfer({})).rejects.toThrow(/settlement gateway down/);
    expect(authority.receipts()[0]).toMatchObject({
      decision: "ALLOW",
      reasonCode: "VALID",
      amount: "15.00",
      timestamp: now.toISOString(),
      agentId: caller.subject,
    });
    expect(authority.spent()).toBe("15.00");
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({ valid: true, checked: 1 });
  });
});
