export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/** ISO-style currency code. Scale is not inferred from the pattern. */
export const CURRENCY_CODE = /^[A-Z][A-Z0-9]{2,7}$/u;

const SCALE_0 = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "ISK",
  "JPY",
  "KMF",
  "KRW",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

const SCALE_3 = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

const SCALE_2 = new Set([
  "AED",
  "AFN",
  "ALL",
  "AMD",
  "ANG",
  "AOA",
  "ARS",
  "AUD",
  "AWG",
  "AZN",
  "BAM",
  "BBD",
  "BDT",
  "BGN",
  "BMD",
  "BND",
  "BOB",
  "BRL",
  "BSD",
  "BTN",
  "BWP",
  "BYN",
  "BZD",
  "CAD",
  "CDF",
  "CHF",
  "CNY",
  "COP",
  "CRC",
  "CUP",
  "CVE",
  "CZK",
  "DKK",
  "DOP",
  "DZD",
  "EGP",
  "ERN",
  "ETB",
  "EUR",
  "FJD",
  "FKP",
  "GBP",
  "GEL",
  "GHS",
  "GIP",
  "GMD",
  "GTQ",
  "GYD",
  "HKD",
  "HNL",
  "HTG",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "IRR",
  "JMD",
  "KES",
  "KGS",
  "KHR",
  "KYD",
  "KZT",
  "LAK",
  "LBP",
  "LKR",
  "LRD",
  "LSL",
  "MAD",
  "MDL",
  "MGA",
  "MKD",
  "MMK",
  "MNT",
  "MOP",
  "MRU",
  "MUR",
  "MVR",
  "MWK",
  "MXN",
  "MYR",
  "MZN",
  "NAD",
  "NGN",
  "NIO",
  "NOK",
  "NPR",
  "NZD",
  "PAB",
  "PEN",
  "PGK",
  "PHP",
  "PKR",
  "PLN",
  "QAR",
  "RON",
  "RSD",
  "RUB",
  "SAR",
  "SBD",
  "SCR",
  "SDG",
  "SEK",
  "SGD",
  "SHP",
  "SLE",
  "SOS",
  "SRD",
  "STN",
  "SVC",
  "SYP",
  "SZL",
  "THB",
  "TJS",
  "TMT",
  "TOP",
  "TRY",
  "TTD",
  "TWD",
  "TZS",
  "UAH",
  "USD",
  "UYU",
  "UZS",
  "VES",
  "WST",
  "XCD",
  "YER",
  "ZAR",
  "ZMW",
]);

/**
 * Minor-unit scale for a known currency. Unknown codes return null.
 * There is no default scale.
 */
export function currencyScale(currency: string): number | null {
  if (!CURRENCY_CODE.test(currency)) return null;
  if (SCALE_0.has(currency)) return 0;
  if (SCALE_3.has(currency)) return 3;
  if (SCALE_2.has(currency)) return 2;
  return null;
}

/**
 * Parse a decimal string into minor units of `currency`.
 * Rejects numbers that are not strings, signs, exponents, blank input,
 * more fractional digits than the currency scale, and unknown currencies.
 * Does not round.
 */
export function parseAmount(amount: string, currency: string): bigint {
  if (typeof amount !== "string") throw new MoneyError("Amount must be a decimal string.");
  const scale = currencyScale(currency);
  if (scale === null) throw new MoneyError(`Unknown currency: ${currency}`);
  if (amount.length === 0 || amount !== amount.trim()) {
    throw new MoneyError("Amount must be a decimal string with no surrounding space.");
  }
  const pattern =
    scale === 0
      ? /^(0|[1-9]\d{0,15})$/u
      : new RegExp(`^(0|[1-9]\\d{0,15})(?:\\.\\d{1,${scale}})?$`, "u");
  if (!pattern.test(amount)) {
    throw new MoneyError(`Amount is not a ${currency} decimal with at most ${scale} fractional digits.`);
  }
  const [whole, fraction = ""] = amount.split(".");
  const padded = scale === 0 ? "" : fraction.padEnd(scale, "0");
  const factor = 10n ** BigInt(scale);
  return BigInt(whole ?? "0") * factor + (padded.length > 0 ? BigInt(padded) : 0n);
}

/** Format minor units as a decimal string with exactly `scale` fractional digits. */
export function formatAmount(minor: bigint, currency: string): string {
  const scale = currencyScale(currency);
  if (scale === null) throw new MoneyError(`Unknown currency: ${currency}`);
  if (minor < 0n) throw new MoneyError("Negative balances are not representable.");
  if (scale === 0) return minor.toString();
  const factor = 10n ** BigInt(scale);
  const whole = minor / factor;
  const fraction = (minor % factor).toString().padStart(scale, "0");
  return `${whole.toString()}.${fraction}`;
}

/**
 * Parse a USD amount into cents.
 * Kept for existing callers. New money paths should use {@link parseAmount}.
 */
export function parseMinor(amount: string): bigint {
  return parseAmount(amount.trim(), "USD");
}

/** Format cents as a USD decimal string. */
export function formatMinor(minor: bigint): string {
  return formatAmount(minor, "USD");
}

/**
 * Demo helper. `undefined` becomes `"0.00"`.
 * Production money calls must not use this. They require an explicit decimal string.
 * Numbers are rejected so a float cannot be rounded into a signed amount.
 */
export function amountToString(amount: string | number | undefined): string {
  if (amount === undefined) return "0.00";
  if (typeof amount === "number") {
    if (!Number.isFinite(amount)) throw new MoneyError("Amount is not finite.");
    throw new MoneyError("Amount must be a decimal string.");
  }
  return amount.trim();
}

/** Normalize a USD decimal to two fractional digits. */
export function normalizeAmount(amount: string | number): string {
  return formatMinor(parseMinor(amountToString(amount)));
}
