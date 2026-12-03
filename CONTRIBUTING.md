# Contributing

Dasenix is the DSN v0.1 reference implementation: `@dasenix/core`, `@dasenix/mcp`, and the `@dasenix/console` static site. Issues and pull requests are welcome.

## Setup

Node.js 20 or newer. CI runs the same checks on Node.js 20 and Node.js 22.

```bash
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

`npm test` is the conformance suite, including RFC 8785 canonical JSON, the fixed vectors in `packages/core/fixtures/dsn-v0.1-vectors.json`, domain separation, spend-cap boundaries, the money guard, UTC expiry, the kill switch, and hash-chain failure codes. `npm run build` produces `@dasenix/core`, `@dasenix/mcp`, and the console export in `apps/console/out`.

## Pull requests

- Keep changes focused. Protocol behavior belongs in `@dasenix/core`; the MCP guard belongs in `@dasenix/mcp`.
- Add or update tests when a verifier reason code, a chain failure code, or a signing rule changes. Those codes are part of the public contract.
- Do not add dependencies to `@dasenix/core` or `@dasenix/mcp` unless the change cannot be expressed with the current runtime (Node.js 20+ WebCrypto).
- Do not commit `node_modules`, build output, or secrets.

## Security reports

Send vulnerabilities to [hello@dasenix.dev](mailto:hello@dasenix.dev). See [SECURITY.md](SECURITY.md). Please do not open a public issue for an undisclosed vulnerability.

## License

This project is [Apache-2.0](LICENSE). Contributions are accepted under the same license.
