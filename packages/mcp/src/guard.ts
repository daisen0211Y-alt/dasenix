import type { CallRequest, ExecutionReceipt, PolicyDecision } from "@dasenix/core";
import { MandateSession } from "./session.js";

export class MandateDeniedError extends Error {
  readonly decision = "DENY" as const;
  readonly reasonCode: PolicyDecision extends infer P ? (P extends { decision: "DENY"; reasonCode: infer R } ? R : never) : never;
  readonly policy: Extract<PolicyDecision, { decision: "DENY" }>;
  readonly receipt: ExecutionReceipt;
  readonly verifyMs: number;

  constructor(policy: Extract<PolicyDecision, { decision: "DENY" }>, receipt: ExecutionReceipt, verifyMs: number) {
    super(`Mandate denied: ${policy.reasonCode}`);
    this.name = "MandateDeniedError";
    this.reasonCode = policy.reasonCode;
    this.policy = policy;
    this.receipt = receipt;
    this.verifyMs = verifyMs;
  }
}

export interface GuardEvent<A> {
  tool: string;
  args: A;
  decision: PolicyDecision;
  receipt: ExecutionReceipt;
  verifyMs: number;
}

export interface MandateGuardOptions<A> {
  session: MandateSession;
  /** Major-unit amount. Omitted amounts are treated as zero and do not consume the cap. */
  amount?: (args: A) => string | number | undefined;
  currency?: (args: A) => string | undefined;
  counterparty?: (args: A) => string | undefined;
  /** Evaluation clock for expiry. Receipts record this instant. */
  now?: () => Date;
  onRecorded?: (event: GuardEvent<A>) => void;
}

/**
 * Wrap a tool handler so the mandate is checked before the handler runs.
 * Denied calls never reach the handler. Allowed and denied calls both append
 * a signed, hash-chained execution receipt.
 */
export function withMandateGuard<A, R>(
  tool: string,
  handler: (args: A) => Promise<R> | R,
  options: MandateGuardOptions<A>,
): (args: A) => Promise<R> {
  return async (args: A) => {
    const call: CallRequest = {
      tool,
      args,
      amount: options.amount?.(args) ?? "0.00",
      counterparty: options.counterparty?.(args) ?? "",
    };
    const currency = options.currency?.(args);
    if (currency !== undefined) call.currency = currency;
    const now = options.now?.();
    if (now !== undefined) call.now = now;

    const authorization = await options.session.authorize(call);
    options.onRecorded?.({
      tool,
      args,
      decision: authorization.decision,
      receipt: authorization.receipt,
      verifyMs: authorization.verifyMs,
    });

    if (authorization.decision.decision === "DENY") {
      throw new MandateDeniedError(authorization.decision, authorization.receipt, authorization.verifyMs);
    }
    return handler(args);
  };
}
