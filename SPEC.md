# DSN v0.1 signing profile

This document is the normative signing profile for Dasenix v0.1. An implementation that produces different bytes, hashes, or signatures is not DSN v0.1. Fixed vectors live in [`packages/core/fixtures/dsn-v0.1-vectors.json`](packages/core/fixtures/dsn-v0.1-vectors.json). The suite in `packages/core/src/vectors.test.ts` recomputes them.

The profile version is the domain label. There is no version negotiation. `dsn.v0.2` and any other version are rejected.

## Canonical JSON

Signed JSON is [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785) (JCS):

- UTF-8, no insignificant whitespace.
- Object keys are sorted by unsigned UTF-16 code unit. Integer-looking keys such as `"10"` and `"2"` sort as text (`"10"` before `"2"`), not as JavaScript array indexes.
- Numbers use ECMAScript `JSON.stringify` number format, including a lowercase `e` and a `+` in a positive exponent (`1e+21`). `NaN`, `Infinity`, and `-Infinity` are rejected. `-0` serializes as `0`.
- Strings escape `"`, `\`, and `U+0000`–`U+001F`. `/` is not escaped. Lone UTF-16 surrogates are rejected. Well-formed surrogate pairs are kept.
- `undefined`, `bigint`, `symbol`, functions, and objects that are not plain JSON objects are rejected. `undefined` object fields are not dropped. `toJSON` is not called.
- Duplicate keys are rejected when external JSON text enters through `parseStrictJson`. A JavaScript object cannot carry duplicate keys, so `canonicalize` of an object does not see them.

## Domain separation

```
signing_input = UTF-8( domain_label || U+000A || canonical_json )
```

| Kind | Domain label |
| --- | --- |
| Mandate | `dsn.v0.1.mandate` |
| Receipt | `dsn.v0.1.receipt` |
| Arguments | `dsn.v0.1.args` |

The Ed25519 signature is over `signing_input`. The SHA-256 digest is over the same bytes, not over the signature and not instead of it. A mandate signature does not verify as a receipt, and a receipt signature does not verify as a mandate.

`dsn.v0.1.args.unrepresentable` is an internal digest used only when arguments cannot be canonicalized. It is not a signed profile document. A guard that cannot canonicalize arguments records a deny with reason `MALFORMED`.

## Encodings

- Ed25519 public keys are the raw 32-byte key, base64url, no padding.
- Ed25519 signatures are the raw 64-byte signature, base64url, no padding.
- SHA-256 digests (`argsDigest`, `prevHash`, `receiptHash`) are 64 lowercase hex characters.
- The first receipt's `prevHash` is 64 `0` characters.

## Mandate

The signed document is the JCS object with exactly these fields. `audience` and `tenant` are included only when the issuer set them.

| Field | Role |
| --- | --- |
| `allowedCounterparties` | Strings. Empty allows any counterparty. |
| `allowedTools` | Exact names or globs. |
| `audience` | Optional. When present, the host caller must present it. |
| `expiresAt` | Exclusive RFC 3339 UTC expiry. See below. |
| `issuer` | Principal granting the mandate. |
| `mandateId` | Identifier, 8–80 characters. |
| `policyMeta` | Signed tags. This profile does not interpret them. |
| `spendCap` | `{ currency, maxPerCall, maxTotal }`, decimal strings. |
| `subject` | Agent the mandate authorizes. |
| `tenant` | Optional. When present, the host caller must present it. |

Unknown properties make the mandate `MALFORMED` after the signature check. The signature covers the profile document, not an open bag of extra fields.

## Receipt

A receipt records a **completed, signed authorization decision**. `decision: "ALLOW"` means the ledger signing key authorized the call at `timestamp`. It does not mean the tool handler ran, succeeded, or that a payment settled. The reference guard appends the receipt before invoking the handler. If the handler throws, the `ALLOW` receipt remains. A throw while sampling the clock, running a verifier callback, or signing is not a recorded decision.

`withMoneyGuard` passes the handler a frozen command. Its `amount`, `currency`, and `recipient` are the signed values. Its `args` and `caller` are frozen snapshots. Observers and ledger reads receive frozen copies, not the stored receipt.

The signed document is the JCS object with exactly these fields:

| Field | Role |
| --- | --- |
| `agentId` | Host-authenticated caller subject when the call carried one; otherwise the mandate subject on the demo path. |
| `amount` | Decimal string in `currency`. A money call that omitted the amount stores `""`, not `0.00`. |
| `argsDigest` | Lowercase hex SHA-256 of the args signing input. |
| `counterparty` | Recipient. Empty when the call had none. |
| `currency` | Currency code. A money call that omitted it stores `""`, not the mandate currency. |
| `decision` | `ALLOW` or `DENY`. |
| `mandateId` | Mandate the decision was about. |
| `prevHash` | Previous `receiptHash`, or 64 zeroes. |
| `reasonCode` | One of the codes in the README. |
| `seq` | Zero-based index in the chain. |
| `timestamp` | Authorization instant, `YYYY-MM-DDTHH:MM:SS.sssZ`. |
| `tool` | Tool name. |

`receiptHash` is lowercase hex SHA-256 of the receipt signing input. `signature` is Ed25519 over that same input. Neither field is inside the signed object.

Chain verification has two separate questions:

1. **Integrity.** Recompute each hash, check `prevHash`, `seq`, and the signature. A valid result says this array is internally consistent. It does not say the array is the full log.
2. **Matches trusted head.** Pass `expectedHead` obtained from outside the array. A match means this array ends at that head. It does not prove that no later receipt exists elsewhere, and it does not rule out a chain that diverged. `HEAD_MISMATCH` means the tail is not the trusted head. The last hash inside the export is not an `expectedHead`.

## Arguments

`argsDigest` is SHA-256 of `dsn.v0.1.args` separated from the JCS encoding of the argument value. The receipt does not store the arguments. `undefined` arguments are digested as JSON `null` by `digestArgs`. Values that cannot be canonicalized do not use this domain.

## Timestamps

`expiresAt` and receipt timestamps use this grammar only:

```
YYYY-MM-DDTHH:MM:SSZ
YYYY-MM-DDTHH:MM:SS.sssZ
```

`T` and `Z` are uppercase. The year is four digits from 0100 through 9999. Years 0000–0099 are rejected; ECMAScript `Date.UTC` would otherwise map them onto 1900–1999, and this profile does not accept that remapping. Offsets, including `+00:00`, are rejected. Fractional seconds are absent or exactly three digits. Impossible dates (`2031-02-30`, `2031-04-31`, a non-leap `02-29`) are rejected.

Expiry is exclusive: the call is `EXPIRED` when `authorization_time >= expiresAt`. The authorization time is copied to epoch milliseconds once, from the trusted clock or the injected `now`, before any callback await. Mutating that `Date` afterward does not move the decision or the receipt `timestamp`. The instant is authorization time, not the time the handler returns. A handler that runs past expiry does not rewrite the receipt.

## Money

Production money calls require all of:

- a host-authenticated caller (`subject`, plus `audience` and `tenant` when the mandate has them);
- `amount` as a decimal string;
- `currency`;
- `counterparty` (the recipient).

Missing fields are not replaced with `0`, `0.00`, or the mandate currency. Amounts are not IEEE floats and are not rounded. The fractional scale is the currency's minor-unit scale (`USD` 2, `JPY` 0, `BHD` 3). More fractional digits than that scale, a sign, an exponent, or an unknown currency is `MALFORMED`.

`withMandateGuard` is the demo and non-money path. On that path a missing amount is `0.00` and a missing currency falls back to the mandate. Do not use it for production payments. `withMoneyGuard` is the money path.

The caller is compared with the mandate. `mandate.subject` is not evidence of who called. A mismatch is `CALLER_MISMATCH`.

## What v0.1 does not do

The reference `MandateSession` keeps cumulative spend and kill-switch revocation in one process's memory. Two processes do not share them. v0.1 does not provide:

- a KMS or HSM;
- multi-hop delegation;
- persistent atomic budget reservation;
- distributed signed revocation;
- external signed checkpoints (a verifier can *consume* an `expectedHead`; this profile does not issue one).

Those are post-v0.1 work. They are not implied by an `ALLOW` receipt.
