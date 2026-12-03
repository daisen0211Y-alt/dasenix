import type { ScenarioId } from "./demo";

export type Lang = "en" | "ja";

export interface Copy {
  eyebrow: string;
  tagline: string;
  tabIssuer: string;
  tabSimulator: string;
  tabLedger: string;
  loading: string;
  bootError: string;
  footer: string;
  statusLive: string;
  statusRevoked: string;
  statusRemaining: string;
  statusReceipts: string;
  issuerTitle: string;
  issuerBody: string;
  principal: string;
  agent: string;
  tools: string;
  toolsHint: string;
  destructive: string;
  add: string;
  policies: string;
  policiesHint: string;
  counterparties: string;
  counterpartiesHint: string;
  counterpartyPlaceholder: string;
  spend: string;
  perCall: string;
  totalCap: string;
  currency: string;
  expiry: string;
  issue: string;
  issuing: string;
  reissueNote: string;
  unissued: string;
  needTool: string;
  needPrincipal: string;
  needAgent: string;
  badAmount: string;
  capOrder: string;
  badExpiry: string;
  badName: string;
  tokenTitle: string;
  tokenEmpty: string;
  tokenEmptyBody: string;
  signatureValid: string;
  revokedStillSigned: string;
  copyToken: string;
  copied: string;
  killTitle: string;
  killBody: string;
  killOff: string;
  killOn: string;
  mandateId: string;
  simTitle: string;
  simBody: string;
  running: string;
  decisionIdle: string;
  decisionIdleBody: string;
  handlerInvoked: string;
  handlerSkipped: string;
  spendUnchanged: string;
  verifiedIn: string;
  history: string;
  historyEmpty: string;
  noMandate: string;
  ledgerTitle: string;
  ledgerBody: string;
  verifier: string;
  chainIntact: string;
  chainBroken: string;
  checked: string;
  head: string;
  tamper: string;
  restore: string;
  tamperNeed: string;
  tamperDetail: string;
  exportProof: string;
  snippetTitle: string;
  snippetBody: string;
  copySnippet: string;
  emptyTitle: string;
  emptyBody: string;
  goSimulate: string;
  prev: string;
  hash: string;
  untrusted: string;
  brokenHere: string;
  linkIntact: string;
  linkBroken: string;
  digestNote: string;
  expectedHash: string;
  storedHash: string;
  scenarios: Record<ScenarioId, { title: string; body: string }>;
}

const en: Copy = {
  eyebrow: "Dasenix · DSN v0.1 Agent Mandate Layer",
  tagline: "Authority, signed. Actions, proven.",
  tabIssuer: "Mandate issuer",
  tabSimulator: "Live simulator",
  tabLedger: "Audit ledger",
  loading: "Generating an Ed25519 key in this browser.",
  bootError: "This browser could not generate an Ed25519 key.",
  footer: "Dasenix implements DSN v0.1. Keys stay in this browser. MIT.",
  statusLive: "In force",
  statusRevoked: "Revoked",
  statusRemaining: "Remaining",
  statusReceipts: "receipts",
  issuerTitle: "Grant authority",
  issuerBody:
    "These fields are covered by an Ed25519 signature. Changing them means issuing a new mandate. The private key is created here and never leaves this page.",
  principal: "Principal",
  agent: "Agent ID",
  tools: "Allowed tools",
  toolsHint: "Exact names or globs. payments.* would cover every payments tool.",
  destructive: "Destructive",
  add: "Add",
  policies: "Policy tags",
  policiesHint: "Signed metadata. This verifier does not interpret the tags. Your policy engine can.",
  counterparties: "Allowed counterparties",
  counterpartiesHint: "A payment must name one of these. An empty list would allow any.",
  counterpartyPlaceholder: "vendor:example",
  spend: "Spend cap",
  perCall: "Per call",
  totalCap: "Total",
  currency: "Currency",
  expiry: "Expires",
  issue: "Issue signed mandate",
  issuing: "Signing…",
  reissueNote: "Re-issuing rotates the key and clears the ledger in this browser.",
  unissued: "Unissued edits",
  needTool: "Allow at least one tool.",
  needPrincipal: "Name the principal granting authority.",
  needAgent: "Name the agent that will hold this mandate.",
  badAmount: "Amounts are positive decimals with at most two places.",
  capOrder: "The per-call cap cannot exceed the total cap.",
  badExpiry: "Choose a valid expiry.",
  badName: "Use letters, numbers, and . : _ * - only.",
  tokenTitle: "Signed mandate",
  tokenEmpty: "No mandate yet",
  tokenEmptyBody: "Issue a mandate to mint an Ed25519 token for this agent.",
  signatureValid: "Ed25519 signature valid",
  revokedStillSigned: "The signature is still valid. Revocation is a separate check on every call.",
  copyToken: "Copy token",
  copied: "Copied",
  killTitle: "Kill switch",
  killBody:
    "Checked before every call. Arming it revokes this mandate immediately. Restoring it is for the demonstration. A production revocation log is append-only.",
  killOff: "Not armed",
  killOn: "Armed. Calls will be denied.",
  mandateId: "Mandate",
  simTitle: "Run the guard",
  simBody:
    "Each scenario calls the real middleware. Allowed calls reach the handler. Denied calls stop first. Both are appended to the ledger.",
  running: "Verifying…",
  decisionIdle: "Waiting",
  decisionIdleBody: "Choose a scenario. The time shown is the policy check itself, not the paint.",
  handlerInvoked: "Handler invoked",
  handlerSkipped: "Handler not invoked",
  spendUnchanged: "Spend unchanged",
  verifiedIn: "Verified in",
  history: "This session",
  historyEmpty: "No calls yet.",
  noMandate: "Issue a mandate before running a call.",
  ledgerTitle: "Tamper-evident ledger",
  ledgerBody:
    "Every receipt is signed and linked to the one before it with SHA-256. The verifier recomputes the chain from the public key. It does not trust this page.",
  verifier: "Third-party verifier",
  chainIntact: "Chain intact",
  chainBroken: "Chain broken",
  checked: "Checked",
  head: "Head",
  tamper: "Simulate tampering",
  restore: "Restore original chain",
  tamperNeed: "Run a scenario first. Tampering needs a receipt to alter.",
  tamperDetail:
    "Receipt #{n} had its amount rewritten to 999999.00 after signing. The independent verifier rejects the log there. Later receipts are untrusted. The original ledger was not modified.",
  exportProof: "Export audit proof",
  snippetTitle: "Drop-in guard",
  snippetBody: "Wrap any tool handler. Denied calls never reach it.",
  copySnippet: "Copy snippet",
  emptyTitle: "The ledger is empty",
  emptyBody: "Allowed and denied calls both land here, signed and chained.",
  goSimulate: "Open the simulator",
  prev: "prev",
  hash: "hash",
  untrusted: "Untrusted after the break",
  brokenHere: "Broken link",
  linkIntact: "Link intact",
  linkBroken: "Link broken",
  digestNote: "Arguments are stored as a SHA-256 digest, not plaintext.",
  expectedHash: "Recomputed",
  storedHash: "Stored",
  scenarios: {
    routine: {
      title: "Routine vendor payment",
      body: "120.00 against the sample caps. Usually allowed.",
    },
    perCall: {
      title: "Over the per-call cap",
      body: "900.00. The sample mandate allows 500.00 per call.",
    },
    scope: {
      title: "Destructive tool",
      body: "db.drop_table is outside the granted tools.",
    },
    revoked: {
      title: "After the kill switch",
      body: "Arms revocation, then attempts a 40.00 transfer.",
    },
    counterparty: {
      title: "Unknown counterparty",
      body: "vendor:off-ledger is not on the allow-list.",
    },
    cumulative: {
      title: "Cumulative ceiling",
      body: "Three 400.00 wires posted to the live ledger.",
    },
    expired: {
      title: "Evaluated after expiry",
      body: "Same payment, checked one second past expiresAt.",
    },
    read: {
      title: "Read with no spend",
      body: "crm.read_customer does not consume the cap.",
    },
  },
};

const ja: Copy = {
  eyebrow: "Dasenix · DSN v0.1 エージェント委任状レイヤー",
  tagline: "権限に署名を。実行に証明を。",
  tabIssuer: "委任状発行",
  tabSimulator: "実行・ブロック検証",
  tabLedger: "改ざん不能証跡",
  loading: "このブラウザで Ed25519 鍵を生成しています。",
  bootError: "このブラウザでは Ed25519 鍵を生成できませんでした。",
  footer: "Dasenix は DSN v0.1 を実装しています。鍵はこのブラウザの外に出ません。MIT。",
  statusLive: "有効",
  statusRevoked: "失効",
  statusRemaining: "残枠",
  statusReceipts: "件のレシート",
  issuerTitle: "権限を与える",
  issuerBody:
    "これらの項目は Ed25519 署名の対象です。変えるには委任状を再発行します。秘密鍵はこの画面で生成され、外には出ません。",
  principal: "発行主体",
  agent: "エージェント ID",
  tools: "許可するツール",
  toolsHint: "完全一致かグロブです。payments.* なら payments 配下をまとめて許可します。",
  destructive: "破壊的",
  add: "追加",
  policies: "ポリシータグ",
  policiesHint: "署名に含まれるメタデータです。この検証器はタグを解釈しません。ポリシーエンジン側で分岐できます。",
  counterparties: "許可する取引先",
  counterpartiesHint: "支払いは、この一覧の相手に限ります。空にすると相手を制限しません。",
  counterpartyPlaceholder: "vendor:example",
  spend: "支出上限",
  perCall: "1回あたり",
  totalCap: "累計",
  currency: "通貨",
  expiry: "有効期限",
  issue: "署名して委任状を発行",
  issuing: "署名しています…",
  reissueNote: "再発行すると鍵がローテーションされ、このブラウザの台帳は消えます。",
  unissued: "未発行の変更",
  needTool: "ツールを1つ以上許可してください。",
  needPrincipal: "権限を与える主体を入力してください。",
  needAgent: "この委任状を持つエージェントを入力してください。",
  badAmount: "金額は、小数第2位までの正の数で入力してください。",
  capOrder: "1回の上限は、累計上限を超えられません。",
  badExpiry: "有効な期限を指定してください。",
  badName: "使える文字は英数字と . : _ * - です。",
  tokenTitle: "署名済み委任状",
  tokenEmpty: "委任状はまだありません",
  tokenEmptyBody: "発行すると、このエージェント向けの Ed25519 トークンが作られます。",
  signatureValid: "Ed25519 署名は有効",
  revokedStillSigned: "署名自体は有効なままです。失効は、呼び出しのたびに別途照合されます。",
  copyToken: "トークンをコピー",
  copied: "コピーしました",
  killTitle: "キルスイッチ",
  killBody:
    "毎回の呼び出しの前に照合されます。作動させると、この委任状は直ちに失効します。元に戻せるのはデモのためです。本番の失効ログは追記専用です。",
  killOff: "未作動",
  killOn: "作動中。呼び出しは拒否されます。",
  mandateId: "委任状",
  simTitle: "ガードを実行",
  simBody:
    "各シナリオは実際のミドルウェアを呼びます。許可されたものだけがハンドラに届きます。拒否されても、どちらも台帳に追記されます。",
  running: "検証しています…",
  decisionIdle: "待機",
  decisionIdleBody: "シナリオを選んでください。表示される時間は、描画ではなくポリシー検証そのものです。",
  handlerInvoked: "ハンドラを実行",
  handlerSkipped: "ハンドラは未実行",
  spendUnchanged: "支出は変わっていません",
  verifiedIn: "検証時間",
  history: "このセッション",
  historyEmpty: "呼び出しはまだありません。",
  noMandate: "呼び出す前に、委任状を発行してください。",
  ledgerTitle: "改ざん不能な台帳",
  ledgerBody:
    "各レシートは署名され、SHA-256 で直前のレシートと連結されます。検証器は公開鍵からチェーンを再計算します。この画面の表示は信じません。",
  verifier: "第三者検証",
  chainIntact: "チェーンは無傷",
  chainBroken: "チェーンが断裂",
  checked: "検証件数",
  head: "先頭",
  tamper: "改ざんテスト",
  restore: "元のチェーンに戻す",
  tamperNeed: "先にシナリオを実行してください。改ざんにはレシートが必要です。",
  tamperDetail:
    "レシート #{n} の金額を、署名の後から 999999.00 に書き換えました。独立した検証器はそこで台帳を拒否します。以降のレシートは信頼できません。メモリ上の元の台帳は変更していません。",
  exportProof: "監査証明を書き出す",
  snippetTitle: "組み込みガード",
  snippetBody: "ツールハンドラを包みます。拒否された呼び出しはハンドラに届きません。",
  copySnippet: "スニペットをコピー",
  emptyTitle: "台帳は空です",
  emptyBody: "許可も拒否も、署名されてチェーンに載ります。",
  goSimulate: "シミュレータを開く",
  prev: "直前",
  hash: "ハッシュ",
  untrusted: "断裂以降は信頼できません",
  brokenHere: "リンクが断裂",
  linkIntact: "リンクは無傷",
  linkBroken: "リンクが断裂",
  digestNote: "引数は平文ではなく、SHA-256 ダイジェストとして保存されます。",
  expectedHash: "再計算",
  storedHash: "記録値",
  scenarios: {
    routine: {
      title: "通常の仕入先支払い",
      body: "サンプル上限に対する 120.00。通常は許可されます。",
    },
    perCall: {
      title: "1回上限を超える支払い",
      body: "900.00。サンプル委任状の1回上限は 500.00 です。",
    },
    scope: {
      title: "破壊的なツール",
      body: "db.drop_table は許可されたツールに含まれません。",
    },
    revoked: {
      title: "キルスイッチのあと",
      body: "失効させたうえで、40.00 の送金を試みます。",
    },
    counterparty: {
      title: "台帳にない取引先",
      body: "vendor:off-ledger は許可リストにありません。",
    },
    cumulative: {
      title: "累計上限",
      body: "400.00 の送金を3件、いまの台帳へ追記します。",
    },
    expired: {
      title: "期限切れとして評価",
      body: "同じ支払いを、expiresAt の1秒後として検証します。",
    },
    read: {
      title: "支出のない参照",
      body: "crm.read_customer は上限を消費しません。",
    },
  },
};

export const COPY: Record<Lang, Copy> = { en, ja };
