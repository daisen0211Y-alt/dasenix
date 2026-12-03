import { sign, type KeyPair } from "./crypto.js";
import { randomId } from "./ids.js";
import { mandateSigningBytes, type Mandate, type SignedMandate } from "./policy.js";

export interface MandateDraft {
  issuer: string;
  subject: string;
  allowedTools: readonly string[];
  spendCap: Mandate["spendCap"];
  allowedCounterparties: readonly string[];
  expiresAt: string;
  policyMeta: readonly string[];
  mandateId?: string;
  /** Included in the signed document only when set. */
  audience?: string;
  /** Included in the signed document only when set. */
  tenant?: string;
}

export async function issueMandate(draft: MandateDraft, keys: KeyPair): Promise<SignedMandate> {
  const mandate: Mandate = {
    mandateId: draft.mandateId ?? randomId("mdt"),
    issuer: draft.issuer,
    subject: draft.subject,
    allowedTools: [...draft.allowedTools],
    spendCap: { ...draft.spendCap },
    allowedCounterparties: [...draft.allowedCounterparties],
    expiresAt: draft.expiresAt,
    policyMeta: [...draft.policyMeta],
  };
  if (draft.audience !== undefined) mandate.audience = draft.audience;
  if (draft.tenant !== undefined) mandate.tenant = draft.tenant;
  const signature = await sign(keys, await mandateSigningBytes(mandate));
  return { mandate, publicKey: keys.publicKey, signature };
}
