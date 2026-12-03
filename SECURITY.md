# Security policy

Dasenix v0.1 is a reference implementation of DSN v0.1: Ed25519-signed mandates and a hash-chained execution ledger. It is not a key-management service, an HSM, or a hosted authority.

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
- The in-memory revocation registry can be restored. That method exists so the console can rehearse the kill switch. A production registry must be monotonic and signed.
- Hash chains detect mutation, reordering, and deletion in the middle of the log. Truncation of the tail is detected when the verifier is given the expected head (`expectedHead`), typically from a signed checkpoint.
- Policy tags such as `EU_AI_ACT_ART14` are signed metadata. This software does not interpret them and does not assert legal compliance.
- The console generates keys in the browser for demonstration. Production issuers should keep seeds in a key service and distribute only the public key.
