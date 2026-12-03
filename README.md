# Dasenix

[![CI](https://github.com/daisen0211Y-alt/dasenix/actions/workflows/ci.yml/badge.svg)](https://github.com/daisen0211Y-alt/dasenix/actions/workflows/ci.yml)

Authority, signed. Actions, proven.

Repository: [github.com/daisen0211Y-alt/dasenix](https://github.com/daisen0211Y-alt/dasenix)

Dasenix is the agent mandate layer. It implements **DSN v0.1 — Delegated Signing Notation**: an issuer signs a mandate that says which agent may call which tools, for how much, with whom, and until when. A guard checks that mandate before a tool runs. Every allow and every deny is appended to a hash-chained receipt log that a third party can verify with only the public key.

```mermaid
flowchart LR
  issuer[Issuer] -->|Ed25519 mandate| guard[withMandateGuard]
  agent[Agent call] --> guard
  guard -->|ALLOW| tool[Tool handler]
  guard -->|DENY| block[Blocked]
  guard --> ledger[Signed receipt chain]
  ledger --> verifier[verifyLedgerChain]
```

## Quickstart

```ts
import { MandateSession, withMandateGuard } from "@dasenix/mcp";

const session = await MandateSession.issue({
  issuer: "Northwind Treasury",
  subject: "agent:ap-clerk-07",
  allowedTools: ["payments.transfer", "payments.refund"],
  spendCap: { maxPerCall: "500.00", maxTotal: "1000.00", currency: "USD" },
  allowedCounterparties: ["vendor:alpine-parts"],
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  policyMeta: ["EU_AI_ACT_ART14", "INTERNAL_TREASURY"],
});

const transfer = withMandateGuard(
  "payments.transfer",
  async (args) => payments.transfer(args),
  {
    session,
    amount: (args) => args.amount,
    counterparty: (args) => args.to,
  },
);
```

Denied calls throw `MandateDeniedError` and never reach the handler. Allowed and denied calls both append a signed receipt. Run the scripted version:

```bash
npm install
npm run example
```

## Packages

| Path | Name | Role |
| --- | --- | --- |
| `packages/core` | `@dasenix/core` | Ed25519 keys, mandate signing, policy verifier, hash-chained ledger |
| `packages/mcp` | `@dasenix/mcp` | `MandateSession` and `withMandateGuard` |
| `apps/console` | `@dasenix/console` | Issuer, live simulator, and third-party verifier |
| `examples/mcp-payment-guard.ts` | | Runnable payment guard |

Reason codes from the verifier:

| Code | Meaning |
| --- | --- |
| `VALID` | Call is allowed |
| `INVALID_SIGNATURE` | Signature failed, or the token was not signed by the pinned key |
| `REVOKED` | Kill switch is armed for this mandate |
| `EXPIRED` | `now` is at or past `expiresAt` |
| `TOOL_OUT_OF_SCOPE` | Tool matches no allowed name or glob |
| `COUNTERPARTY_NOT_ALLOWED` | Payment counterparty is outside the allow-list |
| `CURRENCY_MISMATCH` | Call currency differs from the mandate |
| `EXCEEDS_PER_CALL_CAP` | Amount is above `maxPerCall` |
| `EXCEEDS_TOTAL_CAP` | Amount would push cumulative allowed spend above `maxTotal` |
| `MALFORMED` | Signed document or amount cannot be interpreted |

Checks run in that order after the signature. Revocation wins over expiry. Denied amounts do not count toward the cap. Equal-to-cap amounts are allowed.

## Console

```bash
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123). The Dasenix console issues a sample Northwind mandate in the browser, runs the same DSN v0.1 guard as the SDK, and can rewrite a past receipt so `verifyLedgerChain` rejects the broken link. English and Japanese, light and dark. Keys are not uploaded.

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

## Security model

- **Signatures.** DSN v0.1 mandates and receipts are signed with Ed25519 over a domain-separated canonical JSON document (`dsn.v0.1.mandate` and `dsn.v0.1.receipt`). Argument digests use `dsn.v0.1.args`. Key order does not change the signature. WebCrypto is used in Node.js 20+ and in modern browsers.
- **Pinned issuer key.** `verifyCall` takes the issuer public key as an argument. A mandate re-signed by any other key is `INVALID_SIGNATURE`, even if the embedded key matches the attacker's signature.
- **Kill switch.** Revocation is an input to the verifier. The console registry can be restored so a demo can continue. A production log should be monotonic and signed. Do not treat an in-memory set as a durable control.
- **Spend.** Cumulative spend is the sum of `ALLOW` receipts for that mandate and currency. The ledger serializes appends so concurrent calls cannot both pass the same remaining budget.
- **Arguments.** Receipts store a SHA-256 digest of the canonical arguments, not the arguments themselves. `NaN`, `Infinity`, and other values that cannot be canonicalized are denied with `MALFORMED` and still appended to the chain.
- **Chain.** `verifyLedgerChain` recomputes each receipt hash, checks `prevHash` against the previous receipt (the first `prevHash` is 64 zero bytes), checks the sequence, and verifies the receipt signature. Mutation, reordering, deletion, or a forged signature fails the chain. Pass `expectedHead` when a truncated tail must also be rejected.
- **Policy tags.** Values such as `EU_AI_ACT_ART14` are signed metadata. This verifier does not interpret them and does not claim legal compliance.
- **What this is not.** It is not a KMS, an HSM, or a hosted authority. The demo generates keys in process or in the browser. Production issuers should keep seeds in a key service and distribute only the public key to verifiers.

## Development

Requires Node.js 20 or newer. CI runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` on Node.js 20 and Node.js 22 for every push to `main` and every pull request.

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run example
```

`npm test` includes the DSN v0.1 conformance suite: canonical JSON, domain separation between `dsn.v0.1.mandate` and `dsn.v0.1.receipt`, spend-cap boundaries, malformed amounts, expiry, the kill switch, and hash-chain failure codes. Vulnerability reports go to [hello@dasenix.dev](mailto:hello@dasenix.dev). See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](https://github.com/daisen0211Y-alt/dasenix/blob/main/LICENSE)
