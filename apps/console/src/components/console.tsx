"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { fingerprint, formatAmount, parseAmount, parseUtcTimestamp, verifyLedgerChain } from "@dasenix/core";
import type { ChainVerification, ExecutionReceipt, SignedMandate } from "@dasenix/core";
import { MandateDeniedError, MandateSession, withMandateGuard } from "@dasenix/mcp";
import { Button } from "@/components/ui/button";
import { IssuerPanel } from "@/components/issuer-panel";
import { LedgerPanel } from "@/components/ledger-panel";
import { Mark } from "@/components/mark";
import { SimulatorPanel } from "@/components/simulator-panel";
import {
  createDefaultForm,
  defaultExpiryLocal,
  type MandateForm,
  type Scenario,
} from "@/lib/demo";
import { COPY, type Copy, type Lang } from "@/lib/i18n";

export type TabId = "issuer" | "simulator" | "ledger";

export interface RunRecord {
  id: string;
  tool: string;
  amount: string;
  currency: string;
  counterparty: string;
  decision: "ALLOW" | "DENY";
  reasonCode: string;
  verifyMs: number;
  remaining: string | null;
  handlerInvoked: boolean;
}

interface MandateContextValue {
  copy: Copy;
  lang: Lang;
  tab: TabId;
  setTab: (tab: TabId) => void;
  ready: boolean;
  bootError: string | null;
  form: MandateForm;
  setForm: (form: MandateForm) => void;
  signed: SignedMandate | null;
  publicKey: string | null;
  keyFingerprint: string | null;
  revoked: boolean;
  setKill: (armed: boolean) => void;
  spent: string;
  remaining: string | null;
  dirty: boolean;
  issuing: boolean;
  formError: string | null;
  issue: () => Promise<void>;
  running: boolean;
  runError: string | null;
  runScenario: (scenario: Scenario) => Promise<void>;
  last: RunRecord | null;
  history: RunRecord[];
  receipts: readonly ExecutionReceipt[];
  displayedReceipts: readonly ExecutionReceipt[];
  tamperOn: boolean;
  tamperIndex: number | null;
  toggleTamper: () => void;
  integrity: ChainVerification | null;
  completeness: ChainVerification | null;
  expectedHead: string;
  setExpectedHead: (value: string) => void;
}

const MandateContext = createContext<MandateContextValue | null>(null);

export function useMandate(): MandateContextValue {
  const value = useContext(MandateContext);
  if (!value) throw new Error("useMandate must be used inside the console.");
  return value;
}

export function Console() {
  const lang = useSyncExternalStore(subscribeLang, readLang, () => "en" as Lang);
  const [tab, setTab] = useState<TabId>("issuer");
  const [form, setForm] = useState<MandateForm>(() => createDefaultForm());
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [signed, setSigned] = useState<SignedMandate | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [keyFingerprint, setKeyFingerprint] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [spent, setSpent] = useState("0.00");
  const [receipts, setReceipts] = useState<ExecutionReceipt[]>([]);
  const [issuing, setIssuing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [last, setLast] = useState<RunRecord | null>(null);
  const [history, setHistory] = useState<RunRecord[]>([]);
  const [tamperOn, setTamperOn] = useState(false);
  const [integrity, setIntegrity] = useState<ChainVerification | null>(null);
  const [completenessResult, setCompletenessResult] = useState<{ head: string; result: ChainVerification } | null>(null);
  const [expectedHead, setExpectedHead] = useState("");
  const sessionRef = useRef<MandateSession | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang === "ja" ? "ja" : "en";
  }, [lang]);

  useEffect(() => {
    let active = true;
    const expiresLocal = defaultExpiryLocal();
    void (async () => {
      try {
        const session = await MandateSession.issue(toDraft(createDefaultForm(expiresLocal)));
        if (!active) return;
        sessionRef.current = session;
        setForm((current) => (current.expiresLocal ? current : { ...current, expiresLocal }));
        setSigned(session.mandate);
        setPublicKey(session.publicKey);
        setKeyFingerprint(await fingerprint(session.publicKey));
        setReady(true);
      } catch (error) {
        if (!active) return;
        setBootError(error instanceof Error ? error.message : "key");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const tamperIndex = tamperOn ? Math.max(0, receipts.findIndex((receipt) => receipt.decision === "ALLOW")) : null;
  const displayedReceipts = useMemo(() => {
    if (tamperIndex === null || receipts.length === 0) return receipts;
    return receipts.map((receipt, index) => (index === tamperIndex ? { ...receipt, amount: "999999.00" } : receipt));
  }, [receipts, tamperIndex]);

  useEffect(() => {
    if (!publicKey) return;
    let active = true;
    void verifyLedgerChain(displayedReceipts, publicKey).then((result) => {
      if (active) setIntegrity(result);
    });
    return () => {
      active = false;
    };
  }, [displayedReceipts, publicKey]);

  useEffect(() => {
    if (!publicKey || !integrity?.valid) return;
    const head = expectedHead.trim();
    if (!head) return;
    let active = true;
    void verifyLedgerChain(displayedReceipts, publicKey, { expectedHead: head }).then((result) => {
      if (active) setCompletenessResult({ head, result });
    });
    return () => {
      active = false;
    };
  }, [displayedReceipts, publicKey, expectedHead, integrity]);

  const independentHead = expectedHead.trim();
  const completeness =
    integrity?.valid && independentHead && completenessResult?.head === independentHead ? completenessResult.result : null;

  const copy = COPY[lang];
  const remaining = signed ? remainingOf(signed.mandate.spendCap.maxTotal, spent, signed.mandate.spendCap.currency) : null;
  const dirty = isDirty(form, signed);

  function chooseLang(next: Lang) {
    localStorage.setItem("dasenix.lang", next);
    document.documentElement.lang = next === "ja" ? "ja" : "en";
    window.dispatchEvent(new Event("dasenix-lang"));
  }

  function toggleTheme() {
    const dark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("dasenix.theme", dark ? "dark" : "light");
  }

  function setKill(armed: boolean) {
    const session = sessionRef.current;
    if (!session) return;
    if (armed) session.revoke();
    else session.restore();
    setRevoked(armed);
  }

  async function issue() {
    const problem = validateForm(form, copy);
    setFormError(problem);
    if (problem) return;
    setIssuing(true);
    try {
      const session = await MandateSession.issue(toDraft(form));
      sessionRef.current = session;
      setSigned(session.mandate);
      setPublicKey(session.publicKey);
      setKeyFingerprint(await fingerprint(session.publicKey));
      setRevoked(false);
      setSpent(formatAmount(0n, form.currency));
      setReceipts([]);
      setHistory([]);
      setLast(null);
      setTamperOn(false);
      setRunError(null);
      setReady(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : copy.badAmount);
    } finally {
      setIssuing(false);
    }
  }

  async function runScenario(scenario: Scenario) {
    const session = sessionRef.current;
    if (!session || running) {
      if (!session) setRunError(copy.noMandate);
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      if (scenario.mode === "revoke") {
        session.revoke();
        setRevoked(true);
      }
      const steps = scenario.mode === "cumulative" ? [scenario, scenario, scenario] : [scenario];
      const records: RunRecord[] = [];
      for (const step of steps) {
        const box: { decision?: RunRecord["decision"]; reasonCode?: string; verifyMs?: number; remaining?: string | null } =
          {};
        let invoked = false;
        const guarded = withMandateGuard(
          step.tool,
          async () => {
            invoked = true;
            return { ok: true as const };
          },
          {
            session,
            amount: () => step.amount,
            currency: () => session.mandate.mandate.spendCap.currency,
            counterparty: () => step.counterparty,
            ...(scenario.mode === "expired"
              ? { now: () => new Date(parseUtcTimestamp(session.mandate.mandate.expiresAt) + 1000) }
              : {}),
            onRecorded: (event) => {
              box.decision = event.decision.decision;
              box.reasonCode = event.decision.reasonCode;
              box.verifyMs = event.verifyMs;
              box.remaining = event.decision.remaining;
            },
          },
        );
        try {
          await guarded({});
        } catch (error) {
          if (!(error instanceof MandateDeniedError)) throw error;
        }
        if (!box.decision || !box.reasonCode || box.verifyMs === undefined) {
          throw new Error("The guard did not record a decision.");
        }
        records.push({
          id: crypto.randomUUID(),
          tool: step.tool,
          amount: step.amount,
          currency: session.mandate.mandate.spendCap.currency,
          counterparty: step.counterparty,
          decision: box.decision,
          reasonCode: box.reasonCode,
          verifyMs: box.verifyMs,
          remaining: box.remaining ?? null,
          handlerInvoked: invoked,
        });
      }
      setReceipts([...session.receipts()]);
      setSpent(session.spent());
      setHistory((current) => [...records].reverse().concat(current).slice(0, 16));
      setLast(records.at(-1) ?? null);
      setTamperOn(false);
    } catch (error) {
      setRunError(error instanceof Error ? error.message : copy.bootError);
    } finally {
      setRunning(false);
    }
  }

  const value: MandateContextValue = {
    copy,
    lang,
    tab,
    setTab,
    ready,
    bootError,
    form,
    setForm,
    signed,
    publicKey,
    keyFingerprint,
    revoked,
    setKill,
    spent,
    remaining,
    dirty,
    issuing,
    formError,
    issue,
    running,
    runError,
    runScenario,
    last,
    history,
    receipts,
    displayedReceipts,
    tamperOn,
    tamperIndex: tamperOn ? tamperIndex : null,
    toggleTamper: () => {
      if (receipts.length === 0) return;
      setTamperOn((current) => !current);
    },
    integrity,
    completeness,
    expectedHead,
    setExpectedHead,
  };

  const tabs: { id: TabId; label: string }[] = [
    { id: "issuer", label: copy.tabIssuer },
    { id: "simulator", label: copy.tabSimulator },
    { id: "ledger", label: copy.tabLedger },
  ];

  return (
    <MandateContext.Provider value={value}>
      <div className="h-1 bg-primary" />
      <header className="border-b border-border bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Mark className="size-9 shrink-0" />
            <div className="min-w-0">
              <p className="font-serif text-[1.7rem] leading-none tracking-tight">Dasenix</p>
              <p className="mt-1 text-xs text-muted-foreground">{copy.eyebrow}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="Language">
              <LangButton active={lang === "en"} onClick={() => chooseLang("en")}>
                EN
              </LangButton>
              <LangButton active={lang === "ja"} onClick={() => chooseLang("ja")}>
                日本語
              </LangButton>
            </div>
            <Button type="button" variant="outline" size="icon" onClick={toggleTheme} aria-label={lang === "ja" ? "テーマ" : "Theme"}>
              <Sun className="hidden size-4 dark:block" />
              <Moon className="size-4 dark:hidden" />
            </Button>
          </div>
          <nav className="flex w-full gap-1 overflow-x-auto" aria-label="Sections">
            {tabs.map((item) => (
              <Button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                variant={tab === item.id ? "default" : "ghost"}
                size="sm"
                className="shrink-0"
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto flex w-full min-w-0 max-w-6xl flex-1 flex-col px-4 py-5 sm:px-6">
        <p className="mb-4 max-w-3xl text-sm leading-6 text-muted-foreground">{copy.tagline}</p>
        {bootError ? (
          <p role="alert" className="rounded-xl border border-deny/40 bg-deny-bg px-4 py-3 text-sm text-deny">
            {copy.bootError} {bootError}
          </p>
        ) : (
          <>
            <StatusBar />
            {tab === "issuer" ? <IssuerPanel /> : null}
            {tab === "simulator" ? <SimulatorPanel /> : null}
            {tab === "ledger" ? <LedgerPanel /> : null}
          </>
        )}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 py-6 text-xs text-muted-foreground sm:px-6">{copy.footer}</footer>
    </MandateContext.Provider>
  );
}

function StatusBar() {
  const { copy, signed, revoked, remaining, receipts, keyFingerprint, ready } = useMandate();
  if (!ready || !signed || remaining === null) {
    return (
      <p className="mb-4 text-sm text-muted-foreground" role="status">
        {copy.loading}
      </p>
    );
  }
  return (
    <div
      className={`mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-3 py-2.5 text-sm ${
        revoked ? "border-deny/40 bg-deny-bg" : "bg-card"
      }`}
    >
      <span className="font-mono text-xs">{signed.mandate.subject}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
          revoked ? "bg-deny text-background" : "bg-primary text-primary-foreground"
        }`}
      >
        {revoked ? copy.statusRevoked : copy.statusLive}
      </span>
      <span className="nums font-mono text-xs">
        {copy.statusRemaining} {remaining} / {signed.mandate.spendCap.maxTotal} {signed.mandate.spendCap.currency}
      </span>
      <span className="text-xs text-muted-foreground">
        {receipts.length} {copy.statusReceipts}
      </span>
      {keyFingerprint ? (
        <span className="font-mono text-[11px] text-muted-foreground sm:ml-auto">{keyFingerprint}</span>
      ) : null}
    </div>
  );
}

function LangButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-md px-2 py-1 text-xs font-medium ${
        active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function subscribeLang(onStoreChange: () => void): () => void {
  window.addEventListener("dasenix-lang", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener("dasenix-lang", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function readLang(): Lang {
  const stored = localStorage.getItem("dasenix.lang");
  if (stored === "ja" || stored === "en") return stored;
  return navigator.language.toLowerCase().startsWith("ja") ? "ja" : "en";
}

function toDraft(form: MandateForm) {
  return {
    issuer: form.issuer.trim(),
    subject: form.subject.trim(),
    allowedTools: [...form.tools],
    spendCap: {
      maxPerCall: normalizeCap(form.maxPerCall, form.currency),
      maxTotal: normalizeCap(form.maxTotal, form.currency),
      currency: form.currency,
    },
    allowedCounterparties: [...form.counterparties],
    expiresAt: new Date(form.expiresLocal).toISOString(),
    policyMeta: [...form.policies],
  };
}

function normalizeCap(amount: string, currency: string): string {
  return formatAmount(parseAmount(amount.trim(), currency), currency);
}

function validateForm(form: MandateForm, copy: Copy): string | null {
  if (!form.issuer.trim()) return copy.needPrincipal;
  if (!form.subject.trim()) return copy.needAgent;
  if (form.tools.length === 0) return copy.needTool;
  try {
    const perCall = parseAmount(form.maxPerCall.trim(), form.currency);
    const total = parseAmount(form.maxTotal.trim(), form.currency);
    if (perCall > total) return copy.capOrder;
  } catch {
    return copy.badAmount;
  }
  if (!form.expiresLocal || Number.isNaN(new Date(form.expiresLocal).getTime())) return copy.badExpiry;
  return null;
}

function isDirty(form: MandateForm, signed: SignedMandate | null): boolean {
  if (!signed || !form.expiresLocal) return false;
  const mandate = signed.mandate;
  try {
    return (
      form.issuer.trim() !== mandate.issuer ||
      form.subject.trim() !== mandate.subject ||
      form.tools.join("|") !== mandate.allowedTools.join("|") ||
      form.counterparties.join("|") !== mandate.allowedCounterparties.join("|") ||
      form.policies.join("|") !== mandate.policyMeta.join("|") ||
      form.currency !== mandate.spendCap.currency ||
      normalizeCap(form.maxPerCall, form.currency) !== mandate.spendCap.maxPerCall ||
      normalizeCap(form.maxTotal, form.currency) !== mandate.spendCap.maxTotal ||
      new Date(form.expiresLocal).toISOString() !== mandate.expiresAt
    );
  } catch {
    return true;
  }
}

function remainingOf(maxTotal: string, spent: string, currency: string): string {
  const left = parseAmount(maxTotal, currency) - parseAmount(spent, currency);
  const zero = BigInt(0);
  return formatAmount(left < zero ? zero : left, currency);
}
