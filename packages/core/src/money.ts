export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/** Major-unit decimal with at most two fractional digits. No exponents, no leading zeros. */
const AMOUNT = /^(0|[1-9]\d{0,15})(\.\d{1,2})?$/u;

/** Parse a major-unit amount into minor units (cents). */
export function parseMinor(amount: string): bigint {
  const trimmed = amount.trim();
  if (!AMOUNT.test(trimmed)) {
    throw new MoneyError(`Amount must be a non-negative decimal with at most 2 places: ${amount}`);
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const cents = `${fraction}00`.slice(0, 2);
  return BigInt(whole ?? "0") * 100n + BigInt(cents);
}

export function formatMinor(minor: bigint): string {
  if (minor < 0n) throw new MoneyError("Negative balances are not representable.");
  const whole = minor / 100n;
  const fraction = (minor % 100n).toString().padStart(2, "0");
  return `${whole.toString()}.${fraction}`;
}

export function amountToString(amount: string | number | undefined): string {
  if (amount === undefined) return "0.00";
  if (typeof amount === "number") {
    if (!Number.isFinite(amount)) throw new MoneyError("Amount is not finite.");
    return amount.toFixed(2);
  }
  return amount.trim();
}

export function normalizeAmount(amount: string | number): string {
  return formatMinor(parseMinor(amountToString(amount)));
}
