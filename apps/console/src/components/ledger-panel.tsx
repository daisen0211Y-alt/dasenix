"use client";

import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyButton } from "@/components/copy-button";
import { useMandate } from "@/components/console";
import { SNIPPET, shorten } from "@/lib/demo";

export function LedgerPanel() {
  const {
    copy,
    receipts,
    displayedReceipts,
    tamperOn,
    tamperIndex,
    toggleTamper,
    integrity,
    completeness,
    expectedHead,
    setExpectedHead,
    publicKey,
    signed,
    revoked,
    setTab,
  } = useMandate();

  const brokenAt = integrity && !integrity.valid ? integrity.brokenAt : null;
  const independentHead = expectedHead.trim();

  function completenessMessage(): string {
    if (!integrity?.valid) return copy.completenessBlocked;
    if (!independentHead) return copy.completenessUnchecked;
    if (completeness?.reason === "HEAD_MISMATCH") return copy.completenessMismatch;
    if (completeness?.valid) return copy.completenessMatch;
    return copy.completenessUnchecked;
  }

  function exportProof() {
    if (!signed || !publicKey || !integrity) return;
    const payload = {
      proof: "dsn.audit.v0.1",
      exportedAt: new Date().toISOString(),
      note: "integrity checks this file. expectedHead, when present, tests whether this export ends at a trusted head. A match does not show whether a later receipt exists elsewhere.",
      publicKey,
      mandate: signed,
      revoked,
      tampered: tamperOn,
      receipts: displayedReceipts,
      integrity,
      expectedHead: independentHead || null,
      completeness,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = tamperOn ? "dasenix-audit-tampered.json" : "dasenix-audit-proof.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="font-serif text-2xl tracking-tight">{copy.ledgerTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.ledgerBody}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={tamperOn ? "outline" : "destructive"} disabled={receipts.length === 0} onClick={toggleTamper}>
            {tamperOn ? copy.restore : copy.tamper}
          </Button>
          <Button type="button" variant="outline" disabled={!integrity || !signed} onClick={exportProof}>
            {copy.exportProof}
          </Button>
        </div>
      </div>

      <section className={`rounded-xl border p-4 ${integrity?.valid === false ? "border-deny/50 bg-deny-bg" : "bg-card"}`}>
        <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{copy.integrityTitle}</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.integrityBody}</p>
        <p className="mt-2 font-mono text-xs text-muted-foreground">verifyLedgerChain(receipts, publicKey)</p>
        {integrity ? (
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <p className={`font-serif text-3xl tracking-tight ${integrity.valid ? "text-allow" : "text-deny"}`}>
              {integrity.valid ? copy.chainIntact : copy.chainBroken}
            </p>
            <p className="font-mono text-xs">
              {integrity.reason}
              {integrity.brokenAt !== null ? ` · seq ${integrity.brokenAt}` : ""}
              {` · ${copy.checked} ${integrity.checked}`}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">{copy.loading}</p>
        )}
        {integrity && !integrity.valid && integrity.expectedHash && integrity.storedHash ? (
          <dl className="mt-3 grid gap-1 font-mono text-[11px] sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">{copy.expectedHash}</dt>
              <dd className="break-all">{integrity.expectedHash}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{copy.storedHash}</dt>
              <dd className="break-all">{integrity.storedHash}</dd>
            </div>
          </dl>
        ) : null}
        <p className="mt-3 font-mono text-[11px] text-muted-foreground">
          {copy.exportHeadLabel} {integrity?.head ? shorten(integrity.head, 12, 8) : "—"}
        </p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{copy.exportHeadNote}</p>
        {tamperOn && tamperIndex !== null ? (
          <p className="mt-3 text-sm leading-6">{copy.tamperDetail.replace("{n}", String(tamperIndex))}</p>
        ) : receipts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{copy.tamperNeed}</p>
        ) : null}
      </section>

      <section className="rounded-xl border bg-card p-4">
        <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{copy.completenessTitle}</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.completenessBody}</p>
        <div className="mt-3 grid gap-1.5">
          <Label htmlFor="expected-head">{copy.expectedHeadLabel}</Label>
          <Input
            id="expected-head"
            value={expectedHead}
            onChange={(event) => setExpectedHead(event.target.value)}
            placeholder={copy.expectedHeadPlaceholder}
            spellCheck={false}
            autoComplete="off"
            className="font-mono text-xs"
          />
        </div>
        <p className="mt-3 text-sm leading-6">{completenessMessage()}</p>
        {completeness?.reason === "HEAD_MISMATCH" ? (
          <dl className="mt-3 grid gap-1 font-mono text-[11px] sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">{copy.expectedHeadLabel}</dt>
              <dd className="break-all">{completeness.expectedHash}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{copy.exportHeadLabel}</dt>
              <dd className="break-all">{completeness.storedHash ?? "—"}</dd>
            </div>
          </dl>
        ) : null}
      </section>

      <p className="text-xs leading-5 text-muted-foreground">{copy.singleInstanceNote}</p>

      {displayedReceipts.length === 0 ? (
        <div className="rounded-xl border border-dashed px-4 py-10 text-center">
          <p className="font-medium">{copy.emptyTitle}</p>
          <p className="mt-1 text-sm text-muted-foreground">{copy.emptyBody}</p>
          <Button type="button" variant="outline" className="mt-4" onClick={() => setTab("simulator")}>
            {copy.goSimulate}
          </Button>
        </div>
      ) : (
        <ol className="space-y-0">
          {displayedReceipts.map((receipt, index) => {
            const broken = brokenAt !== null && index === brokenAt;
            const untrusted = brokenAt !== null && index > brokenAt;
            const linkBroken = brokenAt !== null && index > 0 && index >= brokenAt;
            const connectorBroken = brokenAt !== null && index >= brokenAt - 1;
            return (
              <li key={`${receipt.seq}-${receipt.receiptHash}-${index}`} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3">
                <div className="flex flex-col items-center">
                  <span className={`mt-4 size-2.5 shrink-0 rounded-full ${broken ? "bg-deny" : untrusted ? "bg-deny/40" : "bg-primary"}`} />
                  {index < displayedReceipts.length - 1 ? (
                    <span className={`my-1 w-px flex-1 ${connectorBroken ? "bg-deny" : "bg-border"}`} />
                  ) : null}
                </div>
                <article
                  className={`mb-3 rounded-xl border p-3 ${
                    broken ? "border-deny bg-deny-bg" : untrusted ? "border-dashed opacity-70" : "bg-card"
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-mono text-sm">
                      <span className="text-muted-foreground">#{receipt.seq}</span>{" "}
                      <span className={receipt.decision === "ALLOW" ? "text-allow" : "text-deny"}>{receipt.decision}</span>{" "}
                      {receipt.tool}
                    </p>
                    <p className="nums font-mono text-xs">
                      {receipt.amount} {receipt.currency}
                    </p>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {receipt.reasonCode}
                    {receipt.counterparty ? ` · ${receipt.counterparty}` : ""}
                    {broken ? ` · ${copy.brokenHere}` : ""}
                    {untrusted ? ` · ${copy.untrusted}` : ""}
                  </p>
                  {index > 0 ? (
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                      {linkBroken || broken || untrusted ? copy.linkBroken : copy.linkIntact}
                    </p>
                  ) : null}
                  <dl className="mt-2 grid gap-1 font-mono text-[11px] sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">{copy.prev}</dt>
                      <dd className="truncate" title={receipt.prevHash}>
                        {shorten(receipt.prevHash, 10, 8)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">{copy.hash}</dt>
                      <dd className="truncate" title={receipt.receiptHash}>
                        {shorten(receipt.receiptHash, 10, 8)}
                      </dd>
                    </div>
                  </dl>
                </article>
              </li>
            );
          })}
        </ol>
      )}

      <p className="text-xs text-muted-foreground">{copy.digestNote}</p>

      <section className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl tracking-tight">{copy.snippetTitle}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{copy.snippetBody}</p>
          </div>
          <CopyButton value={SNIPPET} label={copy.copySnippet} copiedLabel={copy.copied} />
        </div>
        <Textarea readOnly value={SNIPPET} className="mt-3 min-h-40 font-mono text-xs leading-relaxed" aria-label={copy.snippetTitle} />
      </section>
    </div>
  );
}
