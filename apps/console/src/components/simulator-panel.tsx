"use client";

import { useEffect, useRef } from "react";
import { useMandate } from "@/components/console";
import { SCENARIOS } from "@/lib/demo";
import { formatMs } from "@/lib/demo";

export function SimulatorPanel() {
  const { copy, signed, running, runScenario, last, history, runError, ready } = useMandate();
  const resultRef = useRef<HTMLDivElement>(null);
  const primed = useRef(false);

  useEffect(() => {
    if (!primed.current) {
      primed.current = true;
      return;
    }
    if (window.matchMedia("(max-width: 1023px)").matches) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [last?.id]);

  const currency = signed?.mandate.spendCap.currency ?? "USD";

  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <section className="order-2 min-w-0 lg:order-1">
        <h2 className="font-serif text-2xl tracking-tight">{copy.simTitle}</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.simBody}</p>
        <p className="mt-3 rounded-lg border border-dashed px-3 py-2 text-xs leading-5 text-muted-foreground">{copy.demoBanner}</p>
        <div className="mt-4 grid gap-2">
          {SCENARIOS.map((scenario) => {
            const text = copy.scenarios[scenario.id];
            return (
              <button
                key={scenario.id}
                type="button"
                disabled={!ready || running}
                onClick={() => void runScenario(scenario)}
                className="rounded-xl border bg-card px-3 py-3 text-left transition-colors hover:border-primary/50 disabled:opacity-50"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{text.title}</span>
                  <span className="nums shrink-0 font-mono text-xs">
                    {scenario.amount} {currency}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {scenario.tool}
                  {scenario.counterparty ? ` · ${scenario.counterparty}` : ""}
                  {scenario.mode === "cumulative" ? " × 3" : ""}
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{text.body}</p>
              </button>
            );
          })}
        </div>
      </section>

      <div ref={resultRef} className="order-1 min-w-0 space-y-4 lg:sticky lg:top-4 lg:order-2">
        <DecisionStage />
        {runError ? (
          <p role="alert" className="text-sm text-deny">
            {runError}
          </p>
        ) : null}
        <section className="rounded-xl border bg-card p-4">
          <h3 className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{copy.history}</h3>
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{copy.historyEmpty}</p>
          ) : (
            <ol className="mt-3 divide-y divide-border">
              {history.map((record) => (
                <li key={record.id} className="flex items-baseline justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className={`font-mono text-xs font-medium ${record.decision === "ALLOW" ? "text-allow" : "text-deny"}`}>
                      {record.decision}
                      <span className="ml-2 font-normal text-foreground">{record.reasonCode}</span>
                    </p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {record.tool} · {record.amount} {record.currency}
                    </p>
                  </div>
                  <span className="nums shrink-0 font-mono text-[11px] text-muted-foreground">{formatMs(record.verifyMs)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function DecisionStage() {
  const { copy, last, running } = useMandate();
  const tone =
    last?.decision === "ALLOW" ? "border-allow/40 bg-allow-bg" : last?.decision === "DENY" ? "border-deny/40 bg-deny-bg" : "bg-card";

  return (
    <section className={`rounded-xl border p-5 ${tone}`} aria-live="polite">
      <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{copy.verifiedIn}</p>
      <p className={`mt-2 font-serif text-5xl tracking-tight ${last?.decision === "ALLOW" ? "text-allow" : last?.decision === "DENY" ? "text-deny" : ""}`}>
        {running ? copy.running : last ? last.decision : copy.decisionIdle}
      </p>
      {last && !running ? (
        <>
          <p className="mt-2 font-mono text-sm">{last.reasonCode}</p>
          <p className="nums mt-1 font-mono text-sm">
            {formatMs(last.verifyMs)} · {last.tool}
            {last.amount !== "0.00" ? ` · ${last.amount} ${last.currency}` : ""}
          </p>
          <p className="mt-3 text-sm">{last.handlerInvoked ? copy.handlerInvoked : copy.handlerSkipped}</p>
          <p className="mt-1 text-sm text-muted-foreground">{copy.receiptNote}</p>
          {last.decision === "DENY" ? <p className="text-sm text-muted-foreground">{copy.spendUnchanged}</p> : null}
          {last.remaining ? (
            <p className="nums mt-3 font-mono text-sm">
              {copy.statusRemaining} {last.remaining} {last.currency}
            </p>
          ) : null}
        </>
      ) : (
        <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{copy.decisionIdleBody}</p>
      )}
    </section>
  );
}
