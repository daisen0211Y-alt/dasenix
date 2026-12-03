export class TimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeError";
  }
}

/**
 * Strict RFC 3339 UTC timestamp: `YYYY-MM-DDTHH:MM:SSZ` or
 * `YYYY-MM-DDTHH:MM:SS.sssZ`.
 *
 * Offsets (`Z` is required; `+00:00` is rejected), a lowercase `t` or `z`,
 * and impossible calendar dates such as February 30 are rejected. The year
 * is 0100–9999. Fractional seconds, when present, are exactly three digits.
 * Returns the exclusive epoch millisecond instant the timestamp names.
 */
const UTC_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{3}))?Z$/u;

export function parseUtcTimestamp(value: string): number {
  if (typeof value !== "string") throw new TimeError("Timestamp must be a string.");
  const match = UTC_TIMESTAMP.exec(value);
  if (!match) {
    throw new TimeError("Timestamp must be YYYY-MM-DDTHH:MM:SS(.sss)?Z.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const millis = match[7] === undefined ? 0 : Number(match[7]);
  // ECMAScript Date.UTC maps years 0000–0099 onto 1900–1999. The profile rejects that remapping.
  if (year < 100 || year > 9999) {
    throw new TimeError("Timestamp year must be 0100–9999.");
  }
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) {
    throw new TimeError("Timestamp is not a real UTC date.");
  }
  const epoch = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  const check = new Date(epoch);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second ||
    check.getUTCMilliseconds() !== millis
  ) {
    throw new TimeError("Timestamp is not a real UTC date.");
  }
  return epoch;
}

/** True when `value` is the profile's UTC timestamp and names a real calendar date. */
export function isUtcTimestamp(value: string): boolean {
  try {
    parseUtcTimestamp(value);
    return true;
  } catch {
    return false;
  }
}
