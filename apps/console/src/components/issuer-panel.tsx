"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CopyButton } from "@/components/copy-button";
import { useMandate } from "@/components/console";
import { CURRENCIES, POLICY_PRESETS, TOOL_PRESETS, type MandateForm } from "@/lib/demo";

const NAME = /^[A-Za-z0-9_.:*-]{1,80}$/;

export function IssuerPanel() {
  const mandate = useMandate();
  const { copy, form, setForm, signed, revoked, setKill, issuing, issue, formError, dirty, ready } = mandate;
  const [toolDraft, setToolDraft] = useState("");
  const [partyDraft, setPartyDraft] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  function patch(partial: Partial<MandateForm>) {
    setForm({ ...form, ...partial });
  }

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  function addName(kind: "tool" | "party") {
    const value = (kind === "tool" ? toolDraft : partyDraft).trim();
    if (!NAME.test(value)) {
      setNameError(copy.badName);
      return;
    }
    setNameError(null);
    if (kind === "tool") {
      patch({ tools: form.tools.includes(value) ? form.tools : [...form.tools, value] });
      setToolDraft("");
    } else {
      patch({
        counterparties: form.counterparties.includes(value) ? form.counterparties : [...form.counterparties, value],
      });
      setPartyDraft("");
    }
  }

  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      <form
        className="min-w-0 rounded-xl border bg-card p-4 shadow-[0_1px_0_rgba(0,0,0,0.03)] sm:p-5"
        onSubmit={(event) => {
          event.preventDefault();
          void issue();
        }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-serif text-2xl tracking-tight">{copy.issuerTitle}</h2>
          {dirty ? <Badge variant="outline">{copy.unissued}</Badge> : null}
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy.issuerBody}</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Field label={copy.principal} htmlFor="issuer">
            <Input
              id="issuer"
              value={form.issuer}
              onChange={(event) => patch({ issuer: event.target.value })}
              autoComplete="off"
              className="h-9"
            />
          </Field>
          <Field label={copy.agent} htmlFor="subject">
            <Input
              id="subject"
              value={form.subject}
              onChange={(event) => patch({ subject: event.target.value })}
              autoComplete="off"
              className="h-9 font-mono text-sm"
            />
          </Field>
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium">{copy.tools}</legend>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{copy.toolsHint}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TOOL_PRESETS.map((tool) => (
              <Chip
                key={tool.id}
                active={form.tools.includes(tool.id)}
                danger={tool.destructive}
                onClick={() => patch({ tools: toggle(form.tools, tool.id) })}
              >
                {tool.id}
                {tool.destructive ? <span className="ml-1 opacity-70">{copy.destructive}</span> : null}
              </Chip>
            ))}
            {form.tools
              .filter((tool) => !TOOL_PRESETS.some((preset) => preset.id === tool))
              .map((tool) => (
                <Chip key={tool} active onClick={() => patch({ tools: toggle(form.tools, tool) })}>
                  {tool}
                </Chip>
              ))}
          </div>
          <div className="mt-2 flex min-w-0 gap-2">
            <Input
              value={toolDraft}
              onChange={(event) => setToolDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addName("tool");
                }
              }}
              placeholder="payments.*"
              aria-label={copy.tools}
              className="h-9 min-w-0 flex-1 font-mono text-sm"
            />
            <Button type="button" variant="outline" className="shrink-0" onClick={() => addName("tool")}>
              {copy.add}
            </Button>
          </div>
        </fieldset>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium">{copy.policies}</legend>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{copy.policiesHint}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {POLICY_PRESETS.map((policy) => (
              <Chip
                key={policy}
                active={form.policies.includes(policy)}
                onClick={() => patch({ policies: toggle(form.policies, policy) })}
              >
                {policy}
              </Chip>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium">{copy.counterparties}</legend>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{copy.counterpartiesHint}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {form.counterparties.map((name) => (
              <Chip key={name} active onClick={() => patch({ counterparties: toggle(form.counterparties, name) })}>
                {name}
              </Chip>
            ))}
          </div>
          <div className="mt-2 flex min-w-0 gap-2">
            <Input
              value={partyDraft}
              onChange={(event) => setPartyDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addName("party");
                }
              }}
              placeholder={copy.counterpartyPlaceholder}
              aria-label={copy.counterparties}
              className="h-9 min-w-0 flex-1 font-mono text-sm"
            />
            <Button type="button" variant="outline" className="shrink-0" onClick={() => addName("party")}>
              {copy.add}
            </Button>
          </div>
        </fieldset>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium">{copy.spend}</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <Field label={copy.perCall} htmlFor="per-call">
              <Input
                id="per-call"
                inputMode="decimal"
                value={form.maxPerCall}
                onChange={(event) => patch({ maxPerCall: event.target.value })}
                className="nums h-9 font-mono"
              />
            </Field>
            <Field label={copy.totalCap} htmlFor="total-cap">
              <Input
                id="total-cap"
                inputMode="decimal"
                value={form.maxTotal}
                onChange={(event) => patch({ maxTotal: event.target.value })}
                className="nums h-9 font-mono"
              />
            </Field>
            <Field label={copy.currency} htmlFor="currency">
              <select
                id="currency"
                value={form.currency}
                onChange={(event) => patch({ currency: event.target.value as MandateForm["currency"] })}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                {CURRENCIES.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </fieldset>

        <div className="mt-4">
          <Field label={copy.expiry} htmlFor="expiry">
            <Input
              id="expiry"
              type="datetime-local"
              value={form.expiresLocal}
              onChange={(event) => patch({ expiresLocal: event.target.value })}
              className="h-9 font-mono text-sm"
            />
          </Field>
        </div>

        {nameError || formError ? (
          <p role="alert" className="mt-4 text-sm text-deny">
            {nameError ?? formError}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="mt-4 h-10 w-full" disabled={!ready || issuing}>
          {issuing ? copy.issuing : copy.issue}
        </Button>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{copy.reissueNote}</p>
      </form>

      <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl tracking-tight">{copy.tokenTitle}</h2>
              {signed ? (
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {copy.mandateId} {signed.mandate.mandateId}
                </p>
              ) : null}
            </div>
            {signed ? <Badge>{copy.signatureValid}</Badge> : null}
          </div>
          {signed ? (
            <>
              {revoked ? <p className="mt-3 text-sm leading-6 text-deny">{copy.revokedStillSigned}</p> : null}
              <pre className="mt-3 max-h-[28rem] max-w-full overflow-auto rounded-lg bg-[#1b1915] p-3 font-mono text-[11.5px] leading-relaxed break-all whitespace-pre-wrap text-[#f3efe6]">
                {JSON.stringify(signed, null, 2)}
              </pre>
              <div className="mt-3">
                <CopyButton value={JSON.stringify(signed, null, 2)} label={copy.copyToken} copiedLabel={copy.copied} />
              </div>
            </>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed px-4 py-8">
              <p className="font-medium">{copy.tokenEmpty}</p>
              <p className="mt-1 text-sm text-muted-foreground">{copy.tokenEmptyBody}</p>
            </div>
          )}
        </section>

        <section
          className={`rounded-xl border p-4 sm:p-5 ${revoked ? "border-deny/40 bg-deny-bg" : "bg-card"}`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl tracking-tight">{copy.killTitle}</h2>
              <p className="mt-1 text-sm font-medium">{revoked ? copy.killOn : copy.killOff}</p>
            </div>
            <Switch
              checked={revoked}
              disabled={!signed}
              onCheckedChange={(checked) => setKill(checked)}
              aria-label={copy.killTitle}
              className="kill-switch"
            />
          </div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{copy.killBody}</p>
        </section>
      </div>
    </div>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function Chip({
  active,
  danger,
  onClick,
  children,
}: {
  active: boolean;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-2.5 py-1 text-left font-mono text-[11px] ${
        active
          ? "border-primary bg-primary text-primary-foreground"
          : danger
            ? "border-deny/40 text-deny hover:bg-deny-bg"
            : "border-border hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}
