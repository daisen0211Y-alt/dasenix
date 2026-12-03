/**
 * Demo script for DSN v0.1.
 *
 *   npm run example
 *
 * Receipts are authorization decisions. An ALLOW receipt means the ledger key
 * authorized the call. It does not mean the handler succeeded or that money moved.
 * The receipt is written before the handler runs, and it stays if the handler throws.
 *
 * `withMoneyGuard` is the production money path: the host supplies the
 * authenticated caller, and amount, currency, and recipient are required.
 * `withMandateGuard` below is the demo path for a non-money tool. A missing
 * amount there is treated as zero. Do not use it to move money.
 */
import { MandateDeniedError, MandateSession, verifyLedgerChain, withMandateGuard, withMoneyGuard } from "@dasenix/mcp";

const session = await MandateSession.issue({
  issuer: "Northwind Treasury",
  subject: "agent:ap-clerk-07",
  audience: "api://treasury",
  tenant: "northwind",
  allowedTools: ["payments.transfer", "payments.refund", "crm.read_customer"],
  spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
  allowedCounterparties: ["vendor:alpine-parts", "vendor:northwind-logistics"],
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
});

/**
 * In production this object comes from the host authenticator.
 * It is not copied from `mandate.subject`.
 */
const caller = {
  subject: "agent:ap-clerk-07",
  audience: "api://treasury",
  tenant: "northwind",
};

const recorded: { code: string; ms: number }[] = [];
const remember = (event: { decision: { reasonCode: string }; verifyMs: number }): void => {
  recorded.push({ code: event.decision.reasonCode, ms: event.verifyMs });
};

interface TransferArgs {
  amount: string;
  currency: string;
  to: string;
}

const transfer = withMoneyGuard(
  "payments.transfer",
  async (command) => ({
    transferId: `tr_${command.recipient.split(":").at(-1)}`,
    amount: command.amount,
    currency: command.currency,
  }),
  {
    session,
    caller,
    amount: (args: TransferArgs) => args.amount,
    currency: (args: TransferArgs) => args.currency,
    counterparty: (args: TransferArgs) => args.to,
    onRecorded: remember,
  },
);

const unsettled = withMoneyGuard(
  "payments.transfer",
  async () => {
    throw new Error("settlement gateway down");
  },
  {
    session,
    caller,
    amount: () => "1.00",
    currency: () => "USD",
    counterparty: () => "vendor:alpine-parts",
    onRecorded: remember,
  },
);

const dropTable = withMandateGuard("db.drop_table", async () => ({ dropped: true }), {
  session,
  amount: () => "0.00",
  onRecorded: remember,
});

console.log(`Dasenix  ${session.mandate.mandate.mandateId}`);
console.log(`Agent    ${session.mandate.mandate.subject}`);
console.log(`Key      ${session.publicKey}`);
console.log("");

await attempt("payments.transfer   120.00 USD  vendor:alpine-parts", () =>
  transfer({ amount: "120.00", currency: "USD", to: "vendor:alpine-parts" }),
);
await attempt("payments.transfer   900.00 USD  vendor:alpine-parts", () =>
  transfer({ amount: "900.00", currency: "USD", to: "vendor:alpine-parts" }),
);
await attempt("db.drop_table         demo non-money guard", () => dropTable({}));
await attempt("payments.transfer     1.00 USD  handler throws", () => unsettled({}));

session.revoke();
await attempt("payments.transfer    50.00 USD  after kill switch", () =>
  transfer({ amount: "50.00", currency: "USD", to: "vendor:alpine-parts" }),
);

const intact = await verifyLedgerChain(session.receipts(), session.publicKey);
console.log("");
console.log(`CHAIN   ${intact.valid ? "valid" : "INVALID"}   receipts=${intact.checked}   head=${intact.head ?? "—"}`);
console.log("HEAD    integrity of this array only. Pass expectedHead to test whether it ends at a trusted head.");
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
const unsettledReceipt = session.receipts()[3];
if (unsettledReceipt?.decision !== "ALLOW") {
  throw new Error("Handler failure removed the authorization receipt.");
}
if (session.spent() !== "121.00") throw new Error(`Spend did not follow authorization decisions: ${session.spent()}`);

function attempt(label: string, run: () => Promise<unknown>): Promise<void> {
  const before = recorded.length;
  return run().then(
    () => print("ALLOW", label, before),
    (error: unknown) => {
      if (error instanceof MandateDeniedError) {
        print("DENY ", label, before);
        return;
      }
      if (error instanceof Error && error.message === "settlement gateway down") {
        print("ALLOW", `${label}   receipt kept`, before);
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
