# Dasenix

[![CI](https://github.com/daisen0211Y-alt/dasenix/actions/workflows/ci.yml/badge.svg)](https://github.com/daisen0211Y-alt/dasenix/actions/workflows/ci.yml)

Signed mandates. Verifiable authorization decisions.

Repository: [github.com/daisen0211Y-alt/dasenix](https://github.com/daisen0211Y-alt/dasenix)

Dasenix is the agent mandate layer. It implements **DSN v0.1 — Delegated Signing Notation**: an issuer signs a mandate that says which agent may call which tools, for how much, with whom, and until when. A guard checks that mandate before a tool runs. Every completed, signed authorization decision is appended to a hash-chained **authorization receipt**. A throw from signing or from a verifier callback is not a recorded decision. A receipt proves that the pinned signing key recorded that decision. It does not prove that the tool handler succeeded, or that a payment settled.

The byte-level profile is [SPEC.md](SPEC.md). Fixed cross-language vectors are in [`packages/core/fixtures/dsn-v0.1-vectors.json`](packages/core/fixtures/dsn-v0.1-vectors.json).

```mermaid
flowchart LR
  issuer[Issuer] -->|Ed25519 mandate| guard[withMoneyGuard]
  host[Host caller] --> guard
  agent[Agent call] --> guard
  guard -->|ALLOW decision| tool[Tool handler]
  guard -->|DENY decision| block[Blocked]
  guard --> ledger[Authorization receipt chain]
  ledger --> integrity[Chain integrity]
  ledger --> trustedHead[Matches trusted head]
```

## Quickstart

```ts
import { MandateSession, withMoneyGuard } from "@dasenix/mcp";

const session = await MandateSession.issue({
  issuer: "Northwind Treasury",
  subject: "agent:ap-clerk-07",
  audience: "api://treasury",
  allowedTools: ["payments.transfer", "payments.refund"],
  spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
  allowedCounterparties: ["vendor:alpine-parts"],
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
});

// The host authenticator supplies `caller`. The mandate's subject is not that proof.
const transfer = withMoneyGuard(
  "payments.transfer",
  async (command) => payments.transfer({
    amount: command.amount,
    currency: command.currency,
    to: command.recipient,
  }),
  {
    session,
    caller: { subject: "agent:ap-clerk-07", audience: "api://treasury" },
    amount: (args) => args.amount,
    currency: (args) => args.currency,
    counterparty: (args) => args.to,
  },
);
```

`withMoneyGuard` is the production money path. `amount`, `currency`, and the recipient are required decimal/string fields. A missing field is `MALFORMED`. It is not replaced with `0.00` or the mandate currency. Amounts are decimal strings checked against the currency's minor-unit scale (`USD` has 2, `JPY` has 0). Floats are rejected rather than rounded. On `ALLOW`, the handler receives a frozen command with the normalized amount, currency, and recipient that were signed. It does not re-read the original args.

`withMandateGuard` is the demo and non-money helper. On that path a missing amount is treated as zero. Do not use it to move money. `examples/mcp-payment-guard.ts` shows both paths and labels the demo one.

Denied calls throw `MandateDeniedError` and never reach the handler. Allowed and denied calls both append an authorization receipt **before** the handler runs. If the handler throws, the `ALLOW` receipt stays on the chain. Run the scripted version:

```bash
npm install
npm run example
```

## Packages

| Path | Name | Role |
| --- | --- | --- |
| `packages/core` | `@dasenix/core` | Ed25519 keys, mandate signing, policy verifier, hash-chained authorization ledger |
| `packages/mcp` | `@dasenix/mcp` | `MandateSession`, `withMoneyGuard`, and the demo `withMandateGuard` |
| `apps/console` | `@dasenix/console` | Issuer, live simulator, and third-party verifier |
| `examples/mcp-payment-guard.ts` | | Runnable payment guard |

Reason codes from the verifier:

| Code | Meaning |
| --- | --- |
| `VALID` | Call is authorized |
| `INVALID_SIGNATURE` | Signature failed, or the token was not signed by the pinned key |
| `CALLER_MISMATCH` | The host caller does not match `subject`, or `audience` / `tenant` when the mandate sets them |
| `REVOKED` | Kill switch is armed for this mandate in this verifier |
| `EXPIRED` | Authorization time is at or past `expiresAt` |
| `TOOL_OUT_OF_SCOPE` | Tool matches no allowed name or glob |
| `COUNTERPARTY_NOT_ALLOWED` | Payment counterparty is outside the allow-list |
| `CURRENCY_MISMATCH` | Call currency differs from the mandate |
| `EXCEEDS_PER_CALL_CAP` | Amount is above `maxPerCall` |
| `EXCEEDS_TOTAL_CAP` | Amount would push cumulative allowed spend above `maxTotal` |
| `MALFORMED` | Signed document, timestamp, or amount cannot be interpreted |

Checks run in that order after the signature: caller binding, revocation, expiry, tool, amount, counterparty, currency, then the caps. Revocation wins over expiry. Denied amounts do not count toward the cap. Equal-to-cap amounts are allowed. An allowed amount counts when the decision is `ALLOW`, including when the handler later throws.

## Console

```bash
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123). The Dasenix console is a demo. It issues a sample Northwind mandate in the browser and runs the same DSN v0.1 guard as the SDK. It does not authenticate a caller. The ledger page separates two checks: cryptographic integrity of the receipts on the page, and whether that export ends at a trusted `expectedHead` you paste from outside it. A match means this export ends at that head. It does not show a later receipt elsewhere, or another chain that diverged. The export's own head is labeled and is not that trusted head. English and Japanese, light and dark. Keys are not uploaded.

```bash
npm run build -w @dasenix/console
```

The static site is written to `apps/console/out`.

## Deploy

`@dasenix/console` is a static export (`output: "export"`). The production build does not need a server, environment variables, or a key service. Keys stay in the browser.

[`vercel.json`](vercel.json) at the repository root is the one-step Vercel configuration:

| Setting | Value |
| --- | --- |
| Root directory | repository root |
| Install | `npm ci` |
| Build | `npm run build` |
| Output | `apps/console/out` |
| Node.js | 22 |

Import this repository in Vercel, leave the root directory at the repository root, and attach `dasenix.dev`. Cloudflare Pages uses the same install command, build command, and output directory.

## Signing profile

[SPEC.md](SPEC.md) is normative. In short:

- Canonical JSON is RFC 8785. Object keys sort by UTF-16 code unit, including integer-looking keys. `undefined`, `bigint`, non-finite numbers, and lone surrogates are rejected. Duplicate keys are rejected when external JSON text is read with `parseStrictJson`. A JavaScript object cannot carry duplicate keys.
- The signing input is UTF-8(`domain` + newline + canonical JSON). Domains are `dsn.v0.1.mandate`, `dsn.v0.1.receipt`, and `dsn.v0.1.args`. Any other version is rejected.
- The signature and the SHA-256 digest are both over that input. Digests are lowercase hex. Keys and signatures are unpadded base64url.
- `expiresAt` is `YYYY-MM-DDTHH:MM:SS(.sss)?Z` with a year from 0100 through 9999. Offsets and impossible dates are `MALFORMED`. Expiry is exclusive (`now >= expiresAt`) and applies to authorization time, not to handler completion. The ledger copies the clock to epoch milliseconds once. Mutating the `Date` afterward does not move the decision or the receipt.

## Authorization receipts

`ExecutionReceipt` is the historical name. The object is an authorization receipt. `ALLOW` means the signing key recorded an authorization. The reference guard writes it before the handler. Handler failure leaves the receipt in place. Settlement is outside the receipt.

## Single-instance boundaries

`MandateSession` keeps two controls in the memory of one process:

- **Cumulative spend** is the sum of `ALLOW` receipts in that session. It is not an atomic reservation shared with any other process. Two sessions can each authorize the full cap.
- **Kill switch** revocation is an in-memory set in that session. `restore` exists so the console can rehearse it. Arming the switch in one process does not revoke it anywhere else.

Post-v0.1, and not in this release: persistent atomic budget reservation, distributed signed revocation, and external signed checkpoints. `expectedHead` is how a verifier would use a checkpoint. v0.1 does not issue one. v0.1 also does not add a KMS, multi-hop delegation, or a distributed kill switch.

## Security model

- **Signatures.** DSN v0.1 mandates and receipts are signed with Ed25519 over the domain-separated canonical JSON in [SPEC.md](SPEC.md). WebCrypto is used in Node.js 20+ and in modern browsers.
- **Pinned issuer key.** `verifyCall` takes the issuer public key as an argument. A mandate re-signed by any other key is `INVALID_SIGNATURE`, even if the embedded key matches the attacker's signature.
- **Caller.** Production money calls require a caller the host authenticated. The verifier compares it to `subject`, and to `audience` / `tenant` when those fields are present. The mandate subject is not treated as the caller's identity.
- **Money.** `withMoneyGuard` requires `amount`, `currency`, and recipient. Amounts are decimal strings at the currency's scale. The demo guard's zero default is not used on that path.
- **Kill switch and spend.** Both are single-instance memory, as described above. The ledger serializes appends so concurrent calls in that process cannot both pass the same remaining budget.
- **Arguments.** Receipts store a SHA-256 digest of the canonical arguments, not the arguments themselves. `NaN`, `Infinity`, and other values that cannot be canonicalized are denied with `MALFORMED` and still appended to the chain.
- **Chain.** Integrity and the trusted-head check are separate. `verifyLedgerChain(receipts, publicKey)` checks hashes, links, sequence, and signatures. Pass `expectedHead` to test whether this array ends at a head you trust. A match does not prove there is no later receipt elsewhere, and it does not rule out a diverging chain. The array's own last hash is not that trusted head.
- **Timestamps.** Strict UTC, exclusive expiry, one clock read per authorization. See [SPEC.md](SPEC.md).
- **Policy tags.** Values such as `EU_AI_ACT_ART14` are signed metadata. This verifier does not interpret them and does not claim legal compliance.
- **What this is not.** It is not a KMS, an HSM, a hosted authority, or a settlement system. The demo generates keys in process or in the browser. Production issuers should keep seeds in a key service and distribute only the public key to verifiers.

## Development

Requires Node.js 20 or newer. CI runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` on Node.js 20 and Node.js 22 for every push to `main` and every pull request.

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run example
```

`npm test` includes the DSN v0.1 conformance suite: RFC 8785 canonical JSON, the fixed signing vectors, domain separation, spend-cap boundaries, the strict money guard, UTC expiry, the kill switch, and hash-chain failure codes. Vulnerability reports go to [hello@dasenix.dev](mailto:hello@dasenix.dev). See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](https://github.com/daisen0211Y-alt/dasenix/blob/main/LICENSE)
