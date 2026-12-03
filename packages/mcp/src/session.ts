import {
  ExecutionLedger,
  RevocationRegistry,
  generateKeyPair,
  issueMandate,
  verifyMandateSignature,
} from "@dasenix/core";
import type {
  Authorization,
  CallRequest,
  ExecutionReceipt,
  KeyPair,
  MandateDraft,
  SignedMandate,
} from "@dasenix/core";

/**
 * Issuer key, signed mandate, kill switch, and authorization ledger for one process.
 * The private key never leaves this object. Verifiers only need `publicKey`.
 *
 * Cumulative spend and kill-switch revocation live in this instance's memory.
 * A second process with the same mandate does not see them. `restore` exists
 * so a demo can rehearse revocation. Persistent atomic reservation, distributed
 * signed revocation, and external signed checkpoints are outside v0.1.
 */
export class MandateSession {
  private constructor(
    private readonly keys: KeyPair,
    private readonly signed: SignedMandate,
    readonly ledger: ExecutionLedger,
    private readonly revocation: RevocationRegistry,
  ) {}

  static async issue(draft: MandateDraft, keys?: KeyPair): Promise<MandateSession> {
    const pair = keys ?? (await generateKeyPair());
    const signed = await issueMandate(draft, pair);
    const intact = await verifyMandateSignature(signed);
    if (!intact) throw new Error("Issued mandate failed its own signature check.");
    return new MandateSession(pair, signed, new ExecutionLedger(pair), new RevocationRegistry());
  }

  get publicKey(): string {
    return this.keys.publicKey;
  }

  get mandate(): SignedMandate {
    return this.signed;
  }

  revoke(): void {
    this.revocation.revoke(this.signed.mandate.mandateId);
  }

  /** Demo-only. This in-memory set is not a distributed kill switch. */
  restore(): void {
    this.revocation.restore(this.signed.mandate.mandateId);
  }

  isRevoked(): boolean {
    return this.revocation.isRevoked(this.signed.mandate.mandateId);
  }

  spent(): string {
    return this.ledger.spent(this.signed.mandate.mandateId, this.signed.mandate.spendCap.currency);
  }

  receipts(): readonly ExecutionReceipt[] {
    return this.ledger.list();
  }

  authorize(call: CallRequest): Promise<Authorization> {
    return this.ledger.authorize({
      mandate: this.signed,
      call,
      isRevoked: (mandateId) => this.revocation.isRevoked(mandateId),
    });
  }
}
