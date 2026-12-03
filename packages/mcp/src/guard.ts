import type { CallerContext, CallRequest, ExecutionReceipt, PolicyDecision } from "@dasenix/core";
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
  /**
   * Demo only. When this returns `undefined`, the amount is `"0.00"`.
   * Do not use that default for a payment.
   */
  amount?: (args: A) => string | number | undefined;
  currency?: (args: A) => string | undefined;
  counterparty?: (args: A) => string | undefined;
  /** Authorization clock. Sampled once. The receipt is stamped with this instant. */
  now?: () => Date;
  onRecorded?: (event: GuardEvent<A>) => void;
}

export interface MoneyGuardOptions<A> {
  session: MandateSession;
  /**
   * Caller the host has already authenticated.
   * The guard compares it to the mandate. It does not read the caller from `mandate.subject`.
   */
  caller: CallerContext;
  /** Decimal string. A missing or non-string result is not replaced with zero. */
  amount: (args: A) => string;
  /** Explicit currency. A missing result is not replaced with the mandate currency. */
  currency: (args: A) => string;
  /** Recipient. A missing result is not replaced with an empty counterparty. */
  counterparty: (args: A) => string;
  /** Authorization clock. Sampled once. Expiry uses this instant, not handler completion. */
  now?: () => Date;
  onRecorded?: (event: GuardEvent<A>) => void;
}

/**
 * Demo and non-money guard.
 *
 * A missing amount becomes `"0.00"` and a missing currency falls back to the
 * mandate currency inside the verifier. Those defaults are not a production
 * money control. Use {@link withMoneyGuard} for payments.
 *
 * The receipt is an authorization decision written before `handler` runs.
 * `ALLOW` means the signing key authorized the call. If `handler` throws, that
 * ALLOW receipt remains. The receipt does not record handler success or settlement.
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
    return runAuthorized(tool, args, handler, options, call);
  };
}

/**
 * Production money-operation guard.
 *
 * Requires a host-authenticated caller, an explicit decimal `amount`, an
 * explicit `currency`, and an explicit recipient. None of those are defaulted.
 * Amounts are decimal strings checked against the currency's minor-unit scale.
 * Floats are not accepted and are not rounded.
 *
 * The caller is compared to `mandate.subject`, and to `audience` / `tenant`
 * when the mandate includes them. `mandate.subject` is not treated as proof of
 * who is calling.
 *
 * The receipt records the authorization decision and is written before the
 * handler runs. It does not prove the handler succeeded or that funds settled.
 * Expiry is evaluated at this authorization instant, not when the handler returns.
 */
export function withMoneyGuard<A, R>(
  tool: string,
  handler: (args: A) => Promise<R> | R,
  options: MoneyGuardOptions<A>,
): (args: A) => Promise<R> {
  return async (args: A) => {
    const now = options.now?.();
    const call: CallRequest = {
      tool,
      args,
      amount: options.amount(args),
      currency: options.currency(args),
      counterparty: options.counterparty(args),
      caller: options.caller,
      money: true,
    };
    if (now !== undefined) call.now = now;
    return runAuthorized(tool, args, handler, options, call);
  };
}

async function runAuthorized<A, R>(
  tool: string,
  args: A,
  handler: (args: A) => Promise<R> | R,
  options: { session: MandateSession; onRecorded?: (event: GuardEvent<A>) => void },
  call: CallRequest,
): Promise<R> {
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
}
