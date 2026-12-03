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
  readonly tool: string;
  readonly args: A;
  readonly decision: PolicyDecision;
  readonly receipt: ExecutionReceipt;
  readonly verifyMs: number;
}

/**
 * Frozen command the money handler executes.
 * `amount`, `currency`, and `recipient` are the values the ledger signed.
 * `args` is a frozen snapshot of the input, not a live reference.
 */
export interface MoneyCommand<A> {
  readonly tool: string;
  readonly amount: string;
  readonly currency: string;
  readonly recipient: string;
  readonly caller: CallerContext;
  readonly args: A;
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
 * `onRecorded` receives frozen snapshots, not the stored ledger objects.
 */
export function withMandateGuard<A, R>(
  tool: string,
  handler: (args: A) => Promise<R> | R,
  options: MandateGuardOptions<A>,
): (args: A) => Promise<R> {
  return async (args: A) => {
    const argsSnapshot = snapshotValue(args) as A;
    const call: CallRequest = {
      tool,
      args: argsSnapshot,
      amount: options.amount?.(args) ?? "0.00",
      counterparty: options.counterparty?.(args) ?? "",
    };
    const currency = options.currency?.(args);
    if (currency !== undefined) call.currency = currency;
    const now = options.now?.();
    if (now !== undefined) call.now = now;
    const authorization = await options.session.authorize(call);
    const published = publish(tool, argsSnapshot, authorization);
    options.onRecorded?.(published);
    if (authorization.decision.decision === "DENY") {
      throw new MandateDeniedError(Object.freeze({ ...authorization.decision }), published.receipt, published.verifyMs);
    }
    return handler(args);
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
 * On `ALLOW`, `handler` receives a frozen {@link MoneyCommand} whose amount,
 * currency, and recipient are the values the ledger signed. It does not receive
 * the original `args` object. `onRecorded` and ledger reads receive frozen
 * snapshots, so an observer cannot change the command the handler runs or the
 * stored receipt.
 *
 * The caller is compared to `mandate.subject`, and to `audience` / `tenant`
 * when the mandate includes them. `mandate.subject` is not treated as proof of
 * who is calling.
 *
 * The receipt records the completed authorization decision and is written before
 * the handler runs. It does not prove the handler succeeded or that funds settled.
 * Expiry is evaluated at this authorization instant, not when the handler returns.
 */
export function withMoneyGuard<A, R>(
  tool: string,
  handler: (command: MoneyCommand<A>) => Promise<R> | R,
  options: MoneyGuardOptions<A>,
): (args: A) => Promise<R> {
  return async (args: A) => {
    const caller = freezeCaller(options.caller);
    const amount = options.amount(args);
    const currency = options.currency(args);
    const recipient = options.counterparty(args);
    const argsSnapshot = snapshotValue(args) as A;
    const call: CallRequest = {
      tool,
      args: argsSnapshot,
      amount,
      currency,
      counterparty: recipient,
      caller,
      money: true,
    };
    const now = options.now?.();
    if (now !== undefined) call.now = now;

    const authorization = await options.session.authorize(call);
    const published = publish(tool, argsSnapshot, authorization);
    const command = Object.freeze({
      tool,
      amount: published.receipt.amount,
      currency: published.receipt.currency,
      recipient: published.receipt.counterparty,
      caller,
      args: argsSnapshot,
    });
    options.onRecorded?.(published);

    if (authorization.decision.decision === "DENY") {
      throw new MandateDeniedError(Object.freeze({ ...authorization.decision }), published.receipt, published.verifyMs);
    }
    return handler(command);
  };
}

function publish<A>(
  tool: string,
  args: A,
  authorization: { decision: PolicyDecision; receipt: ExecutionReceipt; verifyMs: number },
): GuardEvent<A> {
  return Object.freeze({
    tool,
    args,
    decision: Object.freeze({ ...authorization.decision }),
    receipt: authorization.receipt,
    verifyMs: authorization.verifyMs,
  });
}

function freezeCaller(caller: CallerContext): CallerContext {
  return Object.freeze({
    subject: caller.subject,
    ...(caller.audience !== undefined ? { audience: caller.audience } : {}),
    ...(caller.tenant !== undefined ? { tenant: caller.tenant } : {}),
  });
}

function snapshotValue(value: unknown): unknown {
  try {
    return deepFreeze(structuredClone(value));
  } catch {
    return Object.freeze(function unrepresentableArgs() {
      return undefined;
    });
  }
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Object.isFrozen(value)) return value;
  for (const key of Reflect.ownKeys(value)) {
    deepFreeze((value as Record<PropertyKey, unknown>)[key]);
  }
  return Object.freeze(value);
}
