import { describe, expect, it } from "vitest";
import { generateKeyPair } from "./crypto.js";
import { GENESIS_HASH, ExecutionLedger, verifyLedgerChain, type ExecutionReceipt } from "./ledger.js";
import { issueMandate } from "./mandate.js";
import type { CallRequest } from "./policy.js";

async function fixture() {
  const keys = await generateKeyPair();
  const signed = await issueMandate(
    {
      issuer: "Northwind Treasury",
      subject: "agent:ap-clerk-07",
      allowedTools: ["payments.transfer", "crm.read_customer"],
      spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
      allowedCounterparties: ["vendor:alpine-parts"],
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      policyMeta: ["INTERNAL_TREASURY"],
    },
    keys,
  );
  const ledger = new ExecutionLedger(keys);
  const authorize = (call: CallRequest) =>
    ledger.authorize({ mandate: signed, call, isRevoked: () => false });
  return { keys, signed, ledger, authorize };
}

describe("hash-chained ledger", () => {
  it("links every receipt to the previous hash and verifies as a third party", async () => {
    const { keys, ledger, authorize } = await fixture();
    await authorize({
      tool: "payments.transfer",
      amount: "120.00",
      currency: "USD",
      counterparty: "vendor:alpine-parts",
      args: { memo: "invoice 441", account: "secret-42" },
    });
    await authorize({ tool: "payments.transfer", amount: "900.00", currency: "USD", counterparty: "vendor:alpine-parts" });
    await authorize({ tool: "db.drop_table", amount: "0.00" });

    const receipts = ledger.list();
    expect(receipts.map((receipt) => receipt.reasonCode)).toEqual([
      "VALID",
      "EXCEEDS_PER_CALL_CAP",
      "TOOL_OUT_OF_SCOPE",
    ]);
    expect(receipts[0]?.prevHash).toBe(GENESIS_HASH);
    expect(receipts[1]?.prevHash).toBe(receipts[0]?.receiptHash);
    expect(receipts[2]?.prevHash).toBe(receipts[1]?.receiptHash);
    expect(JSON.stringify(receipts)).not.toContain("secret-42");

    const verification = await verifyLedgerChain(receipts, keys.publicKey);
    expect(verification).toMatchObject({ valid: true, reason: "OK", checked: 3, head: receipts[2]?.receiptHash });

    const wrongKey = await generateKeyPair();
    expect((await verifyLedgerChain(receipts, wrongKey.publicKey)).reason).toBe("INVALID_SIGNATURE");
  });

  it("detects a mutated amount, a broken link, a reordered log, and a truncated middle", async () => {
    const { keys, ledger, authorize } = await fixture();
    for (const amount of ["100.00", "200.00", "50.00"]) {
      await authorize({
        tool: "payments.transfer",
        amount,
        currency: "USD",
        counterparty: "vendor:alpine-parts",
      });
    }
    const original = ledger.list().map((receipt) => ({ ...receipt }));

    const mutated: ExecutionReceipt[] = original.map((receipt, index) =>
      index === 0 ? { ...receipt, amount: "999999.00" } : { ...receipt },
    );
    const amountBreak = await verifyLedgerChain(mutated, keys.publicKey);
    expect(amountBreak).toMatchObject({ valid: false, reason: "HASH_MISMATCH", brokenAt: 0 });
    expect(amountBreak.expectedHash).not.toBe(amountBreak.storedHash);

    const unlinked = original.map((receipt, index) =>
      index === 1 ? { ...receipt, prevHash: GENESIS_HASH } : { ...receipt },
    );
    expect((await verifyLedgerChain(unlinked, keys.publicKey)).reason).toBe("LINK_MISMATCH");

    const reordered = [original[1], original[0], original[2]].filter((receipt): receipt is ExecutionReceipt => Boolean(receipt));
    expect((await verifyLedgerChain(reordered, keys.publicKey)).reason).toBe("SEQ_MISMATCH");

    const deleted = [original[0], original[2]].filter((receipt): receipt is ExecutionReceipt => Boolean(receipt));
    expect((await verifyLedgerChain(deleted, keys.publicKey)).reason).toBe("SEQ_MISMATCH");

    const forged = original.map((receipt, index) => {
      if (index !== 2) return { ...receipt };
      const current = receipt.signature[0] ?? "A";
      const flipped = current === "A" ? "B" : "A";
      return { ...receipt, signature: `${flipped}${receipt.signature.slice(1)}` };
    });
    expect((await verifyLedgerChain(forged, keys.publicKey)).reason).toBe("INVALID_SIGNATURE");

    expect(await verifyLedgerChain(ledger.list(), keys.publicKey)).toMatchObject({ valid: true });
    expect(
      (await verifyLedgerChain(original, keys.publicKey, { expectedHead: "deadbeef" })).reason,
    ).toBe("HEAD_MISMATCH");
  });

  it("assigns contiguous sequence numbers under concurrent appends", async () => {
    const { keys, ledger, authorize } = await fixture();
    await Promise.all(
      Array.from({ length: 20 }, () => authorize({ tool: "crm.read_customer", amount: "0.00" })),
    );
    expect(ledger.list().map((receipt) => receipt.seq)).toEqual(Array.from({ length: 20 }, (_, index) => index));
    expect(await verifyLedgerChain(ledger.list(), keys.publicKey)).toMatchObject({ valid: true, checked: 20 });
    expect(ledger.spent("anything")).toBe("0.00");
  });

  it("treats an empty log as valid", async () => {
    const keys = await generateKeyPair();
    expect(await verifyLedgerChain([], keys.publicKey)).toMatchObject({
      valid: true,
      checked: 0,
      head: null,
      reason: "OK",
    });
  });
});
