import { describe, expect, it } from "vitest";
import { verifyLedgerChain } from "@dasenix/core";
import { withMoneyGuard, type MoneyCommand } from "./guard.js";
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

  it("executes the frozen authorized command and ignores observer mutation", async () => {
    const authority = await session();
    const input = { amount: "10.5", currency: "USD", to: "vendor:alpine-parts", memo: "invoice 441" };
    let command: MoneyCommand<typeof input> | undefined;
    let observedReceipt: { amount: string; counterparty: string } | undefined;
    const transfer = withMoneyGuard<typeof input, { amount: string; currency: string; recipient: string }>(
      "payments.transfer",
      async (authorized) => {
        command = authorized;
        return {
          amount: authorized.amount,
          currency: authorized.currency,
          recipient: authorized.recipient,
        };
      },
      {
        session: authority,
        caller: { ...caller },
        amount: (args) => args.amount,
        currency: (args) => args.currency,
        counterparty: (args) => args.to,
        onRecorded: (event) => {
          observedReceipt = event.receipt;
          input.amount = "999.00";
          input.to = "vendor:mutated";
          const mutableArgs = event.args as { amount?: string; to?: string; memo?: string };
          const mutableReceipt = event.receipt as { amount: string; counterparty: string };
          expect(Object.isFrozen(event.args)).toBe(true);
          expect(Object.isFrozen(event.receipt)).toBe(true);
          expect(Object.isFrozen(event.decision)).toBe(true);
          expect(() => {
            mutableArgs.amount = "1.00";
          }).toThrow(TypeError);
          expect(() => {
            mutableReceipt.amount = "1.00";
          }).toThrow(TypeError);
          expect(() => {
            (event.decision as { decision: string }).decision = "DENY";
          }).toThrow(TypeError);
        },
      },
    );

    await expect(transfer(input)).resolves.toEqual({
      amount: "10.50",
      currency: "USD",
      recipient: "vendor:alpine-parts",
    });
    expect(command?.amount).toBe("10.50");
    expect(command?.currency).toBe("USD");
    expect(command?.recipient).toBe("vendor:alpine-parts");
    expect(command?.caller.subject).toBe(caller.subject);
    expect(Object.isFrozen(command)).toBe(true);
    expect(Object.isFrozen(command?.args)).toBe(true);
    expect(command?.args).not.toBe(input);
    expect(command?.args.amount).toBe("10.5");
    expect(command?.args.to).toBe("vendor:alpine-parts");

    const stored = authority.receipts()[0];
    expect(stored).toMatchObject({
      amount: "10.50",
      currency: "USD",
      counterparty: "vendor:alpine-parts",
      decision: "ALLOW",
    });
    expect(stored).not.toBe(observedReceipt);
    expect(() => {
      if (stored) (stored as { amount: string }).amount = "0.01";
    }).toThrow(TypeError);
    expect(authority.receipts()[0]?.amount).toBe("10.50");
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({ valid: true, checked: 1 });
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
