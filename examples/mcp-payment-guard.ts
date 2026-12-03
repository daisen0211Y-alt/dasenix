/**
 * Runnable payment guard.
 *
 *   npm run example
 *
 * Dasenix payment guard for DSN v0.1.
 * withMandateGuard is the entire integration: validate the Ed25519 mandate,
 * block the handler on DENY, and append a signed hash-chained receipt either way.
 */
import { MandateDeniedError, MandateSession, verifyLedgerChain, withMandateGuard } from "@dasenix/mcp";

interface TransferArgs {
  amount: string;
  to: string;
}

const session = await MandateSession.issue({
  issuer: "Northwind Treasury",
  subject: "agent:ap-clerk-07",
  allowedTools: ["payments.transfer", "payments.refund", "crm.read_customer"],
  spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
  allowedCounterparties: ["vendor:alpine-parts", "vendor:northwind-logistics"],
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
});

const recorded: { code: string; ms: number }[] = [];
const remember = (event: { decision: { reasonCode: string }; verifyMs: number }): void => {
  recorded.push({ code: event.decision.reasonCode, ms: event.verifyMs });
};

const transfer = withMandateGuard(
  "payments.transfer",
  async (args: TransferArgs) => ({
    transferId: `tr_${args.to.split(":").at(-1)}`,
    amount: args.amount,
  }),
  {
    session,
    amount: (args) => args.amount,
    counterparty: (args) => args.to,
    onRecorded: remember,
  },
);

const dropTable = withMandateGuard("db.drop_table", async () => ({ dropped: true }), {
  session,
  onRecorded: remember,
});

console.log(`Dasenix  ${session.mandate.mandate.mandateId}`);
console.log(`Agent    ${session.mandate.mandate.subject}`);
console.log(`Key      ${session.publicKey}`);
console.log("");

await attempt("payments.transfer   120.00  vendor:alpine-parts", () =>
  transfer({ amount: "120.00", to: "vendor:alpine-parts" }),
);
await attempt("payments.transfer   900.00  vendor:alpine-parts", () =>
  transfer({ amount: "900.00", to: "vendor:alpine-parts" }),
);
await attempt("db.drop_table         0.00", () => dropTable({}));

session.revoke();
await attempt("payments.transfer    50.00  after kill switch", () =>
  transfer({ amount: "50.00", to: "vendor:alpine-parts" }),
);

const intact = await verifyLedgerChain(session.receipts(), session.publicKey);
console.log("");
console.log(`CHAIN   ${intact.valid ? "valid" : "INVALID"}   receipts=${intact.checked}   head=${intact.head ?? "—"}`);
if (!intact.valid) throw new Error(`Ledger failed verification: ${intact.reason}`);

const tampered = session.receipts().map((receipt, index) =>
  index === 0 ? { ...receipt, amount: "999999.00" } : receipt,
);
const caught = await verifyLedgerChain(tampered, session.publicKey);
console.log(`TAMPER  detected at seq ${String(caught.brokenAt)}  ${caught.reason}`);
if (caught.valid || caught.reason !== "HASH_MISMATCH" || caught.brokenAt !== 0) {
  throw new Error("Tamper detector did not catch the altered receipt.");
}

const stillIntact = await verifyLedgerChain(session.receipts(), session.publicKey);
if (!stillIntact.valid) throw new Error("Original ledger was mutated by the tamper demo.");
if (session.spent() !== "120.00") throw new Error(`Spend leaked on denied calls: ${session.spent()}`);

function attempt(label: string, run: () => Promise<unknown>): Promise<void> {
  const before = recorded.length;
  return run().then(
    () => print("ALLOW", label, before),
    (error: unknown) => {
      if (error instanceof MandateDeniedError) {
        print("DENY ", label, before);
        return;
      }
      throw error;
    },
  );
}

function print(verdict: string, label: string, index: number): void {
  const event = recorded[index];
  if (!event) throw new Error(`Missing receipt for ${label}`);
  console.log(`${verdict}   ${label}   ${event.code}   ${event.ms.toFixed(3)} ms`);
}
