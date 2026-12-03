/**
 * Single-instance in-memory kill switch.
 *
 * `restore` exists so a console can rehearse revocation. This set is not shared
 * across processes. Distributed signed revocation is a post-v0.1 item.
 * A production registry should be monotonic: publish a signed revocation and never delete it.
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
