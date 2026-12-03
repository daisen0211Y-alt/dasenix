import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bytesToHex } from "./bytes.js";
import { canonicalize } from "./canonical.js";
import { domainBytes, sha256Hex, sign, verify, type KeyPair } from "./crypto.js";
import { digestArgs, receiptPreimage, type ReceiptBody } from "./ledger.js";
import { mandateSigningBytes, type Mandate } from "./policy.js";

interface SignedVector {
  domain: string;
  canonicalJson: string;
  signingUtf8Hex: string;
  sha256Hex: string;
  signatureBase64Url: string;
}

interface VectorFile {
  key: {
    seedHex: string;
    publicKeyHex: string;
    privateKeyBase64Url: string;
    publicKeyBase64Url: string;
  };
  jcs: {
    integerIndexKeys: { canonicalJson: string };
    rfc8785Section321Sample: { canonicalJson: string };
  };
  mandate: SignedVector & { document: Mandate };
  args: SignedVector & { document: unknown };
  receipt: SignedVector & { document: ReceiptBody };
}

const vectors = JSON.parse(
  readFileSync(new URL("../fixtures/dsn-v0.1-vectors.json", import.meta.url), "utf8"),
) as VectorFile;

const keys: KeyPair = {
  privateKey: vectors.key.privateKeyBase64Url,
  publicKey: vectors.key.publicKeyBase64Url,
};

/** RFC 8785 section 3.2.3, line wrap removed. */
const RFC8785_SAMPLE =
  '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}';

describe("DSN v0.1 fixed test vectors", () => {
  it("matches the RFC 8785 sample and integer-index key order", () => {
    const sample = {
      numbers: [333333333.33333329, 1e30, 4.5, 0.002, 1e-27],
      string: "€$\u000f\nA'B\"\\\\\"/",
      literals: [null, true, false],
    };
    expect(canonicalize(sample)).toBe(RFC8785_SAMPLE);
    expect(vectors.jcs.rfc8785Section321Sample.canonicalJson).toBe(RFC8785_SAMPLE);
    expect(canonicalize({ "2": 2, "10": 1, a: 3 })).toBe('{"10":1,"2":2,"a":3}');
    expect(vectors.jcs.integerIndexKeys.canonicalJson).toBe('{"10":1,"2":2,"a":3}');
  });

  it("reproduces mandate, args, and receipt bytes, hashes, and Ed25519 signatures", async () => {
    await expectVector(vectors.mandate, vectors.mandate.document);
    await expectVector(vectors.args, vectors.args.document);
    await expectVector(vectors.receipt, vectors.receipt.document);

    const mandateBytes = await mandateSigningBytes(vectors.mandate.document);
    expect(bytesToHex(mandateBytes)).toBe(vectors.mandate.signingUtf8Hex);
    expect(await digestArgs(vectors.args.document)).toBe(vectors.args.sha256Hex);
    expect(bytesToHex(receiptPreimage(vectors.receipt.document))).toBe(vectors.receipt.signingUtf8Hex);
    expect(vectors.receipt.document.argsDigest).toBe(vectors.args.sha256Hex);

    const mandateMessage = domainBytes(vectors.mandate.domain, vectors.mandate.canonicalJson);
    expect(await verify(keys.publicKey, domainBytes(vectors.receipt.domain, vectors.mandate.canonicalJson), vectors.mandate.signatureBase64Url)).toBe(
      false,
    );
    expect(await verify(keys.publicKey, mandateMessage, vectors.receipt.signatureBase64Url)).toBe(false);
  });
});

async function expectVector(vector: SignedVector, document: unknown): Promise<void> {
  expect(vector.domain.startsWith("dsn.v0.1.")).toBe(true);
  expect(canonicalize(document)).toBe(vector.canonicalJson);
  const message = domainBytes(vector.domain, vector.canonicalJson);
  expect(bytesToHex(message)).toBe(vector.signingUtf8Hex);
  expect(await sha256Hex(message)).toBe(vector.sha256Hex);
  expect(vector.sha256Hex).toMatch(/^[0-9a-f]{64}$/u);
  expect(vector.signatureBase64Url).toMatch(/^[A-Za-z0-9_-]{86}$/u);
  expect(await sign(keys, message)).toBe(vector.signatureBase64Url);
  expect(await verify(keys.publicKey, message, vector.signatureBase64Url)).toBe(true);
}
