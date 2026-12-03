export const TOOL_PRESETS = [
  { id: "payments.transfer", destructive: false },
  { id: "payments.refund", destructive: false },
  { id: "crm.read_customer", destructive: false },
  { id: "email.send", destructive: false },
  { id: "db.query", destructive: false },
  { id: "db.drop_table", destructive: true },
] as const;

export const POLICY_PRESETS = ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"] as const;

export const CURRENCIES = ["USD", "EUR", "JPY"] as const;
export type Currency = (typeof CURRENCIES)[number];

export type ScenarioId =
  | "routine"
  | "perCall"
  | "scope"
  | "counterparty"
  | "cumulative"
  | "expired"
  | "revoked"
  | "read";

export interface Scenario {
  id: ScenarioId;
  tool: string;
  amount: string;
  counterparty: string;
  mode: "once" | "expired" | "revoke" | "cumulative";
}

export const SCENARIOS: readonly Scenario[] = [
  { id: "routine", tool: "payments.transfer", amount: "120.00", counterparty: "vendor:alpine-parts", mode: "once" },
  { id: "perCall", tool: "payments.transfer", amount: "900.00", counterparty: "vendor:alpine-parts", mode: "once" },
  { id: "scope", tool: "db.drop_table", amount: "0.00", counterparty: "", mode: "once" },
  { id: "revoked", tool: "payments.transfer", amount: "40.00", counterparty: "vendor:alpine-parts", mode: "revoke" },
  { id: "counterparty", tool: "payments.transfer", amount: "80.00", counterparty: "vendor:off-ledger", mode: "once" },
  { id: "cumulative", tool: "payments.transfer", amount: "400.00", counterparty: "vendor:northwind-logistics", mode: "cumulative" },
  { id: "expired", tool: "payments.transfer", amount: "120.00", counterparty: "vendor:alpine-parts", mode: "expired" },
  { id: "read", tool: "crm.read_customer", amount: "0.00", counterparty: "", mode: "once" },
];

export const SNIPPET = `import { withMoneyGuard } from "@dasenix/mcp";

// caller is the host's authenticated identity, not mandate.subject.
const transfer = withMoneyGuard(
  "payments.transfer",
  async (command) => payments.transfer({
    amount: command.amount,
    currency: command.currency,
    to: command.recipient,
  }),
  {
    session,
    caller: { subject: "agent:ap-clerk-07" },
    amount: (args) => args.amount,
    currency: (args) => args.currency,
    counterparty: (args) => args.to,
  },
);`;

export interface MandateForm {
  issuer: string;
  subject: string;
  tools: string[];
  counterparties: string[];
  maxPerCall: string;
  maxTotal: string;
  currency: Currency;
  expiresLocal: string;
  policies: string[];
}

export function createDefaultForm(expiresLocal = ""): MandateForm {
  return {
    issuer: "Northwind Treasury",
    subject: "agent:ap-clerk-07",
    tools: ["payments.transfer", "payments.refund", "crm.read_customer"],
    counterparties: ["vendor:alpine-parts", "vendor:northwind-logistics"],
    maxPerCall: "500.00",
    maxTotal: "1000.00",
    currency: "USD",
    expiresLocal,
    policies: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
  };
}

export function defaultExpiryLocal(from = new Date()): string {
  const date = new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
  date.setSeconds(0, 0);
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function shorten(value: string, head = 8, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatMs(ms: number): string {
  return `${ms.toFixed(3)} ms`;
}
