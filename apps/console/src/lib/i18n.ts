import type { ScenarioId } from "./demo";

export type Lang = "en" | "ja";

export interface Copy {
  eyebrow: string;
  tagline: string;
  demoBanner: string;
  receiptNote: string;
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
  integrityTitle: string;
  integrityBody: string;
  completenessTitle: string;
  completenessBody: string;
  expectedHeadLabel: string;
  expectedHeadPlaceholder: string;
  completenessUnchecked: string;
  completenessMatch: string;
  completenessMismatch: string;
  completenessBlocked: string;
  exportHeadLabel: string;
  exportHeadNote: string;
  singleInstanceNote: string;
  scenarios: Record<ScenarioId, { title: string; body: string }>;
}

const en: Copy = {
  eyebrow: "Dasenix · DSN v0.1 Agent Mandate Layer",
  tagline: "Signed mandates. Verifiable authorization decisions.",
  demoBanner:
    "Demo only. This page does not authenticate a caller, and an ALLOW receipt does not mean the handler finished or that a payment settled.",
  receiptNote:
    "This receipt records the authorization decision. It does not record handler success or settlement.",
  tabIssuer: "Mandate issuer",
  tabSimulator: "Live simulator",
  tabLedger: "Audit ledger",
  loading: "Generating an Ed25519 key in this browser.",
  bootError: "This browser could not generate an Ed25519 key.",
  footer: "Dasenix implements DSN v0.1. Keys stay in this browser. Apache-2.0.",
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
  badAmount: "Amounts are decimal strings within the currency's minor-unit scale. They are not rounded.",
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
    "Checked before every call. Arming it revokes this mandate in this browser only. Spend and revocation here are single-instance memory. Restoring the switch is for the demonstration.",
  killOff: "Not armed",
  killOn: "Armed. Calls will be denied.",
  mandateId: "Mandate",
  simTitle: "Run the guard",
  simBody:
    "Each scenario calls the real guard. Allowed calls reach the handler. Denied calls stop first. Both append an authorization receipt. The receipt is written before the handler runs.",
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
    "Every receipt is an authorization decision, signed and linked to the previous receipt with SHA-256. Chain integrity checks this export. The trusted-head check asks whether this export ends at a head you supply. It does not show a later receipt elsewhere.",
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
  snippetBody: "Production money calls use withMoneyGuard. The host passes the authenticated caller, amount, currency, and recipient.",
  copySnippet: "Copy snippet",
  emptyTitle: "The ledger is empty",
  emptyBody: "Allowed and denied authorization decisions both land here, signed and chained.",
  goSimulate: "Open the simulator",
  prev: "prev",
  hash: "hash",
  untrusted: "Untrusted after the break",
  brokenHere: "Broken link",
  linkIntact: "Link intact",
  linkBroken: "Link broken",
  digestNote: "Arguments are stored as a SHA-256 digest, not plaintext. The receipt does not prove the handler succeeded.",
  expectedHash: "Recomputed",
  storedHash: "Stored",
  integrityTitle: "Chain integrity",
  integrityBody:
    "Recomputes each hash, prevHash link, sequence number, and Ed25519 signature for the receipts on this page. A valid result does not prove the log is complete.",
  completenessTitle: "Matches trusted head",
  completenessBody:
    "Checks whether this export ends at a head you trust. A match means the tail is that head. It does not show a later receipt that exists elsewhere, or another chain that diverged. Pasting this export's own head back in is not a trusted head.",
  expectedHeadLabel: "Trusted head",
  expectedHeadPlaceholder: "64 lowercase hex characters from outside this export",
  completenessUnchecked: "Not checked. No trusted head was supplied.",
  completenessMatch: "This export ends at the trusted head.",
  completenessMismatch: "This export does not end at the trusted head.",
  completenessBlocked: "The trusted-head check is not assessed while chain integrity fails.",
  exportHeadLabel: "Head of this export",
  exportHeadNote: "Last receipt hash in the data above. It is not an independent checkpoint.",
  singleInstanceNote:
    "Cumulative spend and the kill switch in this session are single-instance memory. Persistent budget reservation, distributed signed revocation, and signed checkpoints are outside v0.1.",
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
  tagline: "署名された委任状。検証できる認可判断。",
  demoBanner:
    "これはデモです。この画面は呼び出し元を認証しません。ALLOW のレシートは、ハンドラの完了や支払いの成立を意味しません。",
  receiptNote: "このレシートは認可判断の記録です。ハンドラの成功や決済の成立は記録しません。",
  tabIssuer: "委任状発行",
  tabSimulator: "実行・ブロック検証",
  tabLedger: "改ざん不能証跡",
  loading: "このブラウザで Ed25519 鍵を生成しています。",
  bootError: "このブラウザでは Ed25519 鍵を生成できませんでした。",
  footer: "Dasenix は DSN v0.1 を実装しています。鍵はこのブラウザの外に出ません。Apache-2.0。",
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
  badAmount: "金額は、その通貨の補助単位に収まる十進文字列です。丸めはしません。",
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
    "毎回の呼び出しの前に照合されます。作動させると、このブラウザの中だけで失効します。支出と失効は、このインスタンスのメモリだけが持っています。元に戻せるのはデモのためです。",
  killOff: "未作動",
  killOn: "作動中。呼び出しは拒否されます。",
  mandateId: "委任状",
  simTitle: "ガードを実行",
  simBody:
    "各シナリオは実際のガードを呼びます。許可されたものだけがハンドラに届きます。拒否も許可も、認可レシートとして追記されます。レシートはハンドラの実行より前に書かれます。",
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
    "各レシートは認可判断です。署名され、SHA-256 で直前のレシートと連結されます。暗号的な整合性はこの書き出しを検証します。信頼ヘッドとの一致は、この書き出しがそのヘッドで終わるかを見ます。その後のレシートが別の場所にあるかは示しません。",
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
  snippetBody: "本番の資金移動は withMoneyGuard を使います。ホストが、認証済みの呼び出し元、金額、通貨、受取人を渡します。",
  copySnippet: "スニペットをコピー",
  emptyTitle: "台帳は空です",
  emptyBody: "許可も拒否も、認可判断として署名され、チェーンに載ります。",
  goSimulate: "シミュレータを開く",
  prev: "直前",
  hash: "ハッシュ",
  untrusted: "断裂以降は信頼できません",
  brokenHere: "リンクが断裂",
  linkIntact: "リンクは無傷",
  linkBroken: "リンクが断裂",
  digestNote: "引数は平文ではなく、SHA-256 ダイジェストとして保存されます。レシートはハンドラの成功を証明しません。",
  expectedHash: "再計算",
  storedHash: "記録値",
  integrityTitle: "暗号的な整合性",
  integrityBody:
    "この画面のレシートについて、ハッシュ、prevHash、順序、Ed25519 署名を再計算します。ここが有効でも、台帳が欠けていないことの証明にはなりません。",
  completenessTitle: "信頼ヘッドとの一致",
  completenessBody:
    "この書き出しが、信頼するヘッドで終わるかを見ます。一致は、末尾がそのヘッドであることを示します。その後に別のレシートがあるか、別のチェーンに分岐したかは示しません。この書き出し自身のヘッドを貼り戻しても、信頼ヘッドにはなりません。",
  expectedHeadLabel: "信頼ヘッド",
  expectedHeadPlaceholder: "この書き出しの外から得た、64文字の小文字16進",
  completenessUnchecked: "未照合です。信頼ヘッドが入力されていません。",
  completenessMatch: "この書き出しは、信頼ヘッドで終わります。",
  completenessMismatch: "この書き出しは、信頼ヘッドで終わりません。",
  completenessBlocked: "暗号的な整合性が失敗している間は、信頼ヘッドとの照合をしません。",
  exportHeadLabel: "この書き出しのヘッド",
  exportHeadNote: "上のデータの最終レシートのハッシュです。独立したチェックポイントではありません。",
  singleInstanceNote:
    "このセッションの累計支出とキルスイッチは、単一インスタンスのメモリです。永続的な予算予約、分散署名つき失効、署名つきチェックポイントは v0.1 の範囲外です。",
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
