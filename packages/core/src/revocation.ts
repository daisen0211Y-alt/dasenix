/**
 * In-memory kill switch.
 *
 * `restore` exists so a console can rehearse revocation. A production registry
 * should be monotonic: publish a signed revocation record and never delete it.
 */
export class RevocationRegistry {
  private readonly revoked = new Set<string>();

  revoke(mandateId: string): void {
    this.revoked.add(mandateId);
  }

  restore(mandateId: string): void {
    this.revoked.delete(mandateId);
  }

  isRevoked(mandateId: string): boolean {
    return this.revoked.has(mandateId);
  }
}
