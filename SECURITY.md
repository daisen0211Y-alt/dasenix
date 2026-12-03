# Security policy

Dasenix v0.1 is a reference implementation of DSN v0.1: Ed25519-signed mandates and a hash-chained authorization ledger. A receipt records an authorization decision. It does not record handler success or settlement. This software is not a key-management service, an HSM, a hosted authority, or a distributed kill switch.

## Reporting a vulnerability

Email [hello@dasenix.dev](mailto:hello@dasenix.dev). Please do not file a public GitHub issue for an undisclosed vulnerability.

Include the package and version, the affected code path, and a minimal reproduction. A signature bypass, a spend-cap bypass, a verifier that accepts a tampered or reordered chain, or a domain-separation failure (`dsn.v0.1.mandate` verifying as `dsn.v0.1.receipt`, or the reverse) are in scope.

We will acknowledge the report and coordinate a fix before public discussion. There is no bug-bounty program.

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |

## Operational limits

- Verifiers must pin the issuer public key. A mandate that carries a matching embedded key and a different signature is not trusted.
- Cumulative spend and kill-switch revocation in `MandateSession` are single-instance memory. `restore` exists so the console can rehearse the switch. Persistent atomic budget reservation and distributed signed revocation are post-v0.1. Do not treat this process-local set as a fleet-wide control.
- Hash-chain integrity detects mutation, reordering, and deletion inside the supplied receipts. Completeness is a separate check: pass `expectedHead` obtained outside the export. The export's own head does not prove the tail is complete. v0.1 does not issue signed checkpoints.
- Production money calls go through `withMoneyGuard`, which requires a host-authenticated caller and explicit amount, currency, and recipient. The demo guard's zero default is not a money control.
- Policy tags such as `EU_AI_ACT_ART14` are signed metadata. This software does not interpret them and does not assert legal compliance.
- The console generates keys in the browser for demonstration. Production issuers should keep seeds in a key service and distribute only the public key.
