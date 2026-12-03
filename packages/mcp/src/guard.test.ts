import { describe, expect, it } from "vitest";
import { verifyLedgerChain } from "@dasenix/core";
import { MandateDeniedError, withMandateGuard } from "./guard.js";
import { MandateSession } from "./session.js";

async function session() {
  return MandateSession.issue({
    issuer: "Northwind Treasury",
    subject: "agent:ap-clerk-07",
    allowedTools: ["payments.transfer", "payments.refund", "crm.read_customer"],
    spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
    allowedCounterparties: ["vendor:alpine-parts", "vendor:northwind-logistics"],
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
  });
}

describe("withMandateGuard", () => {
  it("runs the handler on ALLOW and never runs it on DENY, writing a receipt either way", async () => {
    const authority = await session();
    let invocations = 0;
    const transfer = withMandateGuard(
      "payments.transfer",
      async (args: { amount: string; to: string }) => {
        invocations += 1;
        return { ok: true as const, amount: args.amount };
      },
      {
        session: authority,
        amount: (args) => args.amount,
        counterparty: (args) => args.to,
      },
    );

    await expect(transfer({ amount: "120.00", to: "vendor:alpine-parts" })).resolves.toEqual({
      ok: true,
      amount: "120.00",
    });
    await expect(transfer({ amount: "900.00", to: "vendor:alpine-parts" })).rejects.toBeInstanceOf(MandateDeniedError);
    expect(invocations).toBe(1);

    const denied = await transfer({ amount: "900.00", to: "vendor:alpine-parts" }).catch((error: unknown) => error);
    expect(denied).toMatchObject({ reasonCode: "EXCEEDS_PER_CALL_CAP" });
    expect(invocations).toBe(1);
    expect(authority.spent()).toBe("120.00");
    expect(authority.receipts().map((receipt) => receipt.decision)).toEqual(["ALLOW", "DENY", "DENY"]);
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({ valid: true, checked: 3 });
  });

  it("blocks out-of-scope tools, the kill switch, and spend past the cumulative cap", async () => {
    const authority = await session();
    let dropped = false;
    const dropTable = withMandateGuard(
      "db.drop_table",
      async () => {
        dropped = true;
        return { dropped: true };
      },
      { session: authority },
    );
    const transfer = withMandateGuard(
      "payments.transfer",
      async (args: { amount: string; to: string }) => args,
      {
        session: authority,
        amount: (args) => args.amount,
        counterparty: (args) => args.to,
      },
    );

    await expect(dropTable({})).rejects.toMatchObject({ reasonCode: "TOOL_OUT_OF_SCOPE" });
    expect(dropped).toBe(false);

    await transfer({ amount: "400.00", to: "vendor:alpine-parts" });
    await transfer({ amount: "400.00", to: "vendor:northwind-logistics" });
    await expect(transfer({ amount: "400.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      reasonCode: "EXCEEDS_TOTAL_CAP",
    });
    expect(authority.spent()).toBe("800.00");

    authority.revoke();
    await expect(transfer({ amount: "10.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      reasonCode: "REVOKED",
    });
    expect(authority.spent()).toBe("800.00");

    const tampered = authority.receipts().map((receipt, index) =>
      index === 1 ? { ...receipt, tool: "payments.refund" } : receipt,
    );
    const verdict = await verifyLedgerChain(tampered, authority.publicKey);
    expect(verdict.valid).toBe(false);
    expect(verdict.brokenAt).toBe(1);
    expect(verdict.reason).toBe("HASH_MISMATCH");
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({ valid: true });
  });

  it("keeps the ALLOW authorization receipt when the tool handler throws", async () => {
    const authority = await session();
    const now = new Date(Date.parse(authority.mandate.mandate.expiresAt) - 1000);
    const transfer = withMandateGuard(
      "payments.transfer",
      async () => {
        throw new Error("settlement gateway down");
      },
      {
        session: authority,
        amount: (args: { amount: string; to: string }) => args.amount,
        counterparty: (args: { amount: string; to: string }) => args.to,
        now: () => now,
      },
    );

    await expect(transfer({ amount: "10.00", to: "vendor:alpine-parts" })).rejects.toThrow(/settlement gateway down/);
    const receipt = authority.receipts()[0];
    expect(receipt).toMatchObject({
      decision: "ALLOW",
      reasonCode: "VALID",
      amount: "10.00",
      currency: "USD",
      timestamp: now.toISOString(),
    });
    expect(receipt && "handlerResult" in receipt).toBe(false);
    expect(authority.spent()).toBe("10.00");
    expect(await verifyLedgerChain(authority.receipts(), authority.publicKey)).toMatchObject({
      valid: true,
      reason: "OK",
      checked: 1,
    });
  });

  it("evaluates expiry from the caller clock without changing the signed mandate", async () => {
    const authority = await session();
    const transfer = withMandateGuard(
      "payments.transfer",
      async (args: { amount: string; to: string }) => args,
      {
        session: authority,
        amount: (args) => args.amount,
        counterparty: (args) => args.to,
        now: () => new Date(Date.parse(authority.mandate.mandate.expiresAt) + 1000),
      },
    );
    await expect(transfer({ amount: "10.00", to: "vendor:alpine-parts" })).rejects.toMatchObject({
      reasonCode: "EXPIRED",
    });
  });
});
