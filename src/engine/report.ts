import type { DsrResult, Flag } from "./dsr";
import { COMMITMENT_LABEL, COMMITMENT_LABEL_ZH, INCOME_LABEL, INCOME_LABEL_ZH } from "./dsr";
import type { LoanSummary } from "./loan";
import { monthlyInstalment, principalFromInstalment } from "./loan";
import type { SmeResult, Unit } from "./sme";
import { BAND_LABEL, FACILITY_TYPES, type Band, type FacilityResult } from "./credit";

/**
 * Builds the content of a customer / bank report from analysis results (pure, no I/O).
 * The same content is rendered to PDF and frozen in report_versions, so a report can be reproduced exactly.
 */

export type Lang = "en" | "zh" | "bilingual";

export interface ReportModel {
  generatedAt: string; // ISO
  version: number;
  synthetic: boolean;
  customer: {
    name: string; idMasked: string | null; employer: string | null; jobTitle: string | null;
    employmentType: string | null; employmentStart: string | null;
  };
  company: { name: string; ssm: string | null; entityType: string | null; industry: string | null; incorporated: string | null } | null;
  case: {
    ref: string; type: "personal_loan" | "sme_financing"; purpose: string | null; bank: string | null;
    amount: number | null; tenureMonths: number | null; ratePct: number | null; method: "flat" | "reducing" | null;
  };
  loan: LoanSummary | null;
  dsr: { result: DsrResult; ruleName: string; incomeBasis: "net" | "gross" } | null;
  sme: SmeResult | null;
  credit: { bureau: "ctos" | "ccris"; subject: "individual" | "company"; reportDate: string | null; score: number | null; band: Band;
    totals: { count: number; limit: number; outstanding: number; instalment: number }; worstArrears: number | null;
    revolvingUtilisationPct: number | null; facilities: FacilityResult[]; flags: Flag[] }[];
  documents: { total: number; reviewed: number; pending: number };
  notes: { en: string | null; zh: string | null };
}

export interface ReportOptions {
  lang: Lang;
  sections: { loan: boolean; dsr: boolean; sme: boolean; credit: boolean; flags: boolean };
}

export type Block =
  | { type: "kv"; rows: [string, string][] }
  | { type: "table"; head: string[]; rows: string[][]; align?: ("l" | "r")[] }
  | { type: "flags"; items: { level: Flag["level"]; text: string; sub?: string }[] }
  | { type: "para"; text: string; sub?: string; tone?: "muted" | "strong" };

export interface ReportDoc {
  title: string;
  subtitle: string;
  banner: string | null;
  lang: Lang;
  sections: { title: string; blocks: Block[] }[];
}

// ---------- formatting ----------
const myr = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", minimumFractionDigits: 2 });
export const fRM = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : myr.format(v).replace(/ /g, " ");
const fPct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toFixed(2)}%`);
const fX = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toFixed(2)}×`);
const fUnit = (v: number | null, u: Unit) => (v === null ? "—" : u === "pct" ? fPct(v) : u === "x" ? fX(v) : u === "days" ? `${Math.round(v)}` : fRM(v));

/** "900101-14-5678" → "900101-**-**78". Keeps only birth-date digits and the last two digits. */
export function maskIc(ic: string | null): string | null {
  if (!ic) return null;
  const d = ic.replace(/\D/g, "");
  if (d.length !== 12) return ic.length > 4 ? `${"*".repeat(ic.length - 4)}${ic.slice(-4)}` : "****";
  return `${d.slice(0, 6)}-**-**${d.slice(10)}`;
}

/** Fixed bilingual vocabulary. Every key must have both languages (enforced by a test). */
export const T = {
  title: ["Financing Assessment Report", "融资评估报告"],
  synthetic: ["SYNTHETIC TEST DATA: NOT A REAL CUSTOMER", "合成测试数据：并非真实客户"],
  prepared: ["Prepared", "编制日期"],
  version: ["Version", "版本"],
  s_summary: ["Case summary", "案件摘要"],
  s_loan: ["Proposed financing and repayment", "拟申请融资与还款"],
  s_dsr: ["Debt service ratio (DSR)", "债务偿还比率（DSR）"],
  s_sme: ["Company financial analysis", "公司财务分析"],
  s_credit: ["Credit report review (CTOS / CCRIS)", "信用报告审阅（CTOS／CCRIS）"],
  s_points: ["Points to note", "注意事项"],
  s_needed: ["Information still needed", "仍需补充的资料"],
  s_notes: ["Consultant's notes", "顾问备注"],
  s_disclaimer: ["Important notice", "重要声明"],
  applicant: ["Applicant", "申请人"],
  id_no: ["IC number", "身份证号码"],
  employer: ["Employer", "雇主"],
  job: ["Position", "职位"],
  employment: ["Employment type", "雇佣类型"],
  since: ["Employed since", "受雇日期"],
  company: ["Company", "公司"],
  ssm: ["SSM registration", "SSM 注册号"],
  entity: ["Entity type", "公司类型"],
  industry: ["Industry", "行业"],
  incorporated: ["Incorporated", "成立日期"],
  case_ref: ["Case reference", "案件编号"],
  case_type: ["Financing type", "融资类型"],
  personal_loan: ["Personal loan", "个人贷款"],
  sme_financing: ["SME financing", "中小企业融资"],
  purpose: ["Purpose", "用途"],
  bank: ["Proposed bank", "拟申请银行"],
  amount: ["Amount requested", "申请金额"],
  tenure: ["Tenure", "贷款年限"],
  months: ["months", "个月"],
  rate: ["Interest / profit rate", "利率"],
  flat: ["flat rate", "平息"],
  reducing: ["reducing balance", "递减余额"],
  instalment: ["Monthly instalment", "每月供款"],
  total_interest: ["Total interest / profit", "利息总额"],
  total_repay: ["Total repayment", "还款总额"],
  eff_rate: ["Effective annual rate", "实际年利率"],
  compare_other: ["Same amount, rate and tenure on the other method", "相同金额、利率和年限按另一种计息方式"],
  loan_missing: ["Financing amount, rate, tenure or method not yet decided.", "融资金额、利率、年限或计息方式尚未确定。"],
  rule_set: ["Bank DSR method used", "采用的银行 DSR 计算方法"],
  basis_net: ["net income", "净收入"],
  basis_gross: ["gross income", "毛收入"],
  rec_income: ["Recognised monthly income", "认可月收入"],
  existing: ["Existing monthly commitments", "现有每月承担"],
  settled: ["Commitments to be settled by the new financing", "将由新融资清还的承担"],
  new_inst: ["New monthly instalment", "新贷款月供"],
  dsr_before: ["DSR before new financing", "新融资前 DSR"],
  dsr_after: ["DSR after new financing", "新融资后 DSR"],
  limit: ["DSR limit for this income", "此收入水平的 DSR 上限"],
  within: ["within limit", "在上限内"],
  exceeds: ["exceeds limit", "超出上限"],
  max_inst: ["Maximum affordable new instalment", "可负担的最高新月供"],
  max_fin: ["Indicative maximum financing (same rate and tenure)", "参考最高融资额（相同利率与年限）"],
  disposable: ["Disposable income after new financing", "新融资后可支配收入"],
  income_item: ["Income", "收入"],
  stated: ["Stated", "申报"],
  counted: ["Counted", "计入"],
  commit_item: ["Commitment", "承担"],
  excluded_settled: ["settled, excluded", "将清还，不计入"],
  missing: ["missing", "缺失"],
  latest_fy: ["Latest financial year", "最新财政年"],
  item: ["Item", "项目"],
  fy: ["FY", "财年"],
  revenue: ["Revenue", "营业额"],
  net_profit: ["Net profit / (loss)", "净利／（亏损）"],
  ebitda: ["EBITDA", "EBITDA（息税折旧摊销前利润）"],
  ocf: ["Operating cash flow", "营运现金流"],
  gross_margin: ["Gross profit margin", "毛利率"],
  net_margin: ["Net profit margin", "净利率"],
  current_ratio: ["Current ratio", "流动比率"],
  gearing: ["Gearing (borrowings ÷ equity)", "负债比率（借款 ÷ 权益）"],
  interest_cover: ["Interest cover", "利息覆盖率"],
  debtor_days: ["Debtor days", "应收账款天数"],
  revenue_growth: ["Revenue growth", "营业额增长"],
  dscr_existing: ["DSCR: existing facilities", "DSCR：现有融资"],
  dscr_after: ["DSCR: after new financing", "DSCR：新融资后"],
  annual_debt: ["Annual debt service after new financing", "新融资后全年还款额"],
  bureau: ["Report", "报告"],
  report_date: ["Report date", "报告日期"],
  score: ["CTOS score", "CTOS 分数"],
  assessment: ["Indicative assessment", "参考评估"],
  facilities: ["Facilities", "融资项目"],
  total_limit: ["Total limits", "总额度"],
  outstanding: ["Outstanding", "未偿余额"],
  worst_arrears: ["Worst arrears in 12 months", "12个月内最严重拖欠"],
  usage: ["Credit card / overdraft usage", "信用卡／透支使用率"],
  facility: ["Facility", "融资"],
  conduct: ["12-month conduct (latest first)", "12个月还款记录（最新在前）"],
  individual: ["individual", "个人"],
  company_subject: ["company", "公司"],
  none_points: ["No concerns were raised by the calculation rules.", "计算规则未发现需要关注的问题。"],
  none_needed: ["Nothing outstanding.", "没有待补充资料。"],
  docs_status: ["Documents", "文件"],
  docs_uploaded: ["uploaded", "已上传"],
  docs_reviewed: ["reviewed", "已审核"],
  docs_pending: ["awaiting review", "待审核"],
  month_one: ["month", "个月"],
  disclaimer1: [
    "This report is an indicative assessment prepared from information and documents provided by the applicant. It is not a bank decision, an offer of financing or financial advice.",
    "本报告是根据申请人提供的资料和文件所作的参考评估，并非银行决定、融资要约或理财建议。",
  ],
  disclaimer2: [
    "Approval, amount, rate and tenure are decided solely by the bank or financial institution under its own policies. Approval is not guaranteed.",
    "批核与否、金额、利率及年限完全由银行或金融机构按其政策决定，不保证获得批核。",
  ],
  disclaimer3: [
    "Figures marked “—” were not available and were not estimated. DSR methods differ between banks; the method used is stated above.",
    "标示为「—」的数字是因为没有资料，并未作任何估算。各银行的 DSR 计算方法不同，本报告所用方法已在上文注明。",
  ],
  disclaimer4: [
    "This report contains personal data and is confidential. It should be shared only with the applicant and the financial institutions the applicant has authorised (PDPA 2010).",
    "本报告含有个人资料，属机密文件，只可与申请人及其授权的金融机构分享（2010年个人资料保护法令）。",
  ],
} as const satisfies Record<string, readonly [string, string]>;

type Key = keyof typeof T;

export function buildReportDoc(m: ReportModel, opt: ReportOptions): ReportDoc {
  const lang = opt.lang;
  /** Label: "English / 中文" in bilingual reports. */
  const L = (k: Key) => (lang === "en" ? T[k][0] : lang === "zh" ? T[k][1] : `${T[k][0]} / ${T[k][1]}`);
  /** Paragraph-style: English first, Chinese below. */
  const P = (k: Key): { text: string; sub?: string } =>
    lang === "en" ? { text: T[k][0] } : lang === "zh" ? { text: T[k][1] } : { text: T[k][0], sub: T[k][1] };
  const pick = (en: string, zh: string) => (lang === "en" ? en : lang === "zh" ? zh : `${en} / ${zh}`);
  const flagItem = (f: Flag) =>
    lang === "en" ? { level: f.level, text: f.message } : lang === "zh" ? { level: f.level, text: f.zh ?? f.message } : { level: f.level, text: f.message, sub: f.zh };
  const sections: ReportDoc["sections"] = [];

  // ---- summary ----
  const rows: [string, string][] = [[L("applicant"), m.customer.name]];
  if (m.customer.idMasked) rows.push([L("id_no"), m.customer.idMasked]);
  if (m.customer.employer) rows.push([L("employer"), m.customer.employer]);
  if (m.customer.jobTitle) rows.push([L("job"), m.customer.jobTitle]);
  if (m.customer.employmentStart) rows.push([L("since"), m.customer.employmentStart]);
  if (m.company) {
    rows.push([L("company"), m.company.name]);
    if (m.company.ssm) rows.push([L("ssm"), m.company.ssm]);
    if (m.company.industry) rows.push([L("industry"), m.company.industry]);
    if (m.company.incorporated) rows.push([L("incorporated"), m.company.incorporated]);
  }
  rows.push([L("case_ref"), m.case.ref], [L("case_type"), L(m.case.type)]);
  if (m.case.purpose) rows.push([L("purpose"), m.case.purpose]);
  if (m.case.bank) rows.push([L("bank"), m.case.bank]);
  rows.push([L("amount"), fRM(m.case.amount)]);
  rows.push([L("tenure"), m.case.tenureMonths ? `${m.case.tenureMonths} ${L("months")}` : "—"]);
  rows.push([L("rate"), m.case.ratePct !== null ? `${m.case.ratePct}%${m.case.method ? ` ${L(m.case.method)}` : ""}` : "—"]);
  rows.push([
    L("docs_status"),
    `${L("docs_uploaded")}: ${m.documents.total} · ${L("docs_reviewed")}: ${m.documents.reviewed}${m.documents.pending ? ` · ${L("docs_pending")}: ${m.documents.pending}` : ""}`,
  ]);
  sections.push({ title: L("s_summary"), blocks: [{ type: "kv", rows }] });

  // ---- loan ----
  if (opt.sections.loan) {
    const blocks: Block[] = [];
    if (m.loan) {
      const l = m.loan;
      const other = l.input.method === "flat" ? "reducing" : "flat";
      const otherInst = monthlyInstalment({ ...l.input, method: other });
      blocks.push({
        type: "kv",
        rows: [
          [L("amount"), fRM(l.input.principal)],
          [L("tenure"), `${l.input.tenureMonths} ${L("months")}`],
          [L("rate"), `${l.input.annualRatePct}% ${L(l.input.method)}`],
          [L("instalment"), fRM(l.instalment)],
          [L("total_interest"), fRM(l.totalInterest)],
          [L("total_repay"), fRM(l.totalRepayment)],
          [L("eff_rate"), fPct(l.effectiveAnnualRatePct)],
          [`${L("compare_other")} (${L(other)})`, `${fRM(otherInst)} / ${pick("month", "月")}`],
        ],
      });
    } else blocks.push({ type: "para", ...P("loan_missing"), tone: "muted" });
    sections.push({ title: L("s_loan"), blocks });
  }

  // ---- DSR ----
  if (opt.sections.dsr && m.dsr && m.dsr.result.incomeLines.length) {
    const d = m.dsr.result;
    const lim = d.withinLimit === null ? "" : ` (${d.withinLimit ? L("within") : L("exceeds")})`;
    const maxFin =
      m.loan && d.maxNewInstalment !== null
        ? principalFromInstalment(d.maxNewInstalment, m.loan.input.annualRatePct, m.loan.input.tenureMonths, m.loan.input.method)
        : null;
    const kv: [string, string][] = [
      [L("rule_set"), `${m.dsr.ruleName} (${L(m.dsr.incomeBasis === "net" ? "basis_net" : "basis_gross")})`],
      [L("rec_income"), fRM(d.recognisedIncome)],
      [L("existing"), fRM(d.existingCommitments)],
    ];
    if (d.settledCommitments > 0) kv.push([L("settled"), fRM(d.settledCommitments)]);
    kv.push(
      [L("new_inst"), fRM(d.newInstalment)],
      [L("dsr_before"), fPct(d.dsrBeforePct)],
      [L("dsr_after"), `${fPct(d.dsrAfterPct)}${lim}`],
      [L("limit"), fPct(d.limitPct)],
      [L("max_inst"), fRM(d.maxNewInstalment)],
    );
    if (maxFin !== null) kv.push([L("max_fin"), fRM(maxFin)]);
    kv.push([L("disposable"), fRM(d.disposableIncome)]);
    const inc = d.incomeLines.map((i) => [
      `${pick(INCOME_LABEL[i.income_type], INCOME_LABEL_ZH[i.income_type])}${i.recognition_pct < 100 ? ` (${i.recognition_pct}%)` : ""}`,
      fRM(i.basis_amount),
      i.recognised === null ? L("missing") : fRM(i.recognised),
    ]);
    const com = d.commitmentLines.map((c) => [
      `${pick(COMMITMENT_LABEL[c.commitment_type], COMMITMENT_LABEL_ZH[c.commitment_type])}${c.lender ? ` (${c.lender})` : ""}`,
      fRM(c.monthly_instalment ?? null),
      c.method === "settled_excluded" ? L("excluded_settled") : c.method === "missing" ? L("missing") : fRM(c.counted),
    ]);
    const blocks: Block[] = [
      { type: "kv", rows: kv },
      { type: "table", head: [L("income_item"), L("stated"), L("counted")], rows: inc, align: ["l", "r", "r"] },
    ];
    if (com.length) blocks.push({ type: "table", head: [L("commit_item"), L("stated"), L("counted")], rows: com, align: ["l", "r", "r"] });
    sections.push({ title: L("s_dsr"), blocks });
  }

  // ---- SME ----
  if (opt.sections.sme && m.sme && m.sme.latest) {
    const ps = m.sme.periods.slice(-3);
    const r = (p: (typeof ps)[number], k: string) => p.ratios.find((x) => x.key === k);
    const valRow = (label: string, f: (p: (typeof ps)[number]) => string) => [label, ...ps.map(f)];
    const ratioRow = (k: Key, key: string) => valRow(L(k), (p) => { const x = r(p, key); return x ? fUnit(x.value, x.unit) : "—"; });
    const rowsT = [
      valRow(L("revenue"), (p) => fRM(p.values.revenue ?? null)),
      valRow(L("net_profit"), (p) => fRM(p.values.net_profit ?? null)),
      ratioRow("ebitda", "ebitda"),
      valRow(L("ocf"), (p) => fRM(p.values.operating_cash_flow ?? null)),
      ratioRow("gross_margin", "gross_margin"),
      ratioRow("net_margin", "net_margin"),
      ratioRow("current_ratio", "current_ratio"),
      ratioRow("gearing", "gearing"),
      ratioRow("interest_cover", "interest_cover"),
      ratioRow("debtor_days", "debtor_days"),
      ratioRow("revenue_growth", "revenue_growth"),
    ];
    const head = [L("item"), ...ps.map((p) => `${L("fy")} ${p.period_end}${p.period_months !== 12 ? ` (${p.period_months}m)` : ""}`)];
    const ds = m.sme.dscr;
    const annual = ds.existingAnnualDebtService !== null && ds.proposedAnnualDebtService !== null ? ds.existingAnnualDebtService + ds.proposedAnnualDebtService : null;
    sections.push({
      title: L("s_sme"),
      blocks: [
        { type: "table", head, rows: rowsT, align: ["l", ...ps.map(() => "r" as const)] },
        { type: "kv", rows: [[L("ebitda"), fRM(ds.ebitda)], [L("annual_debt"), fRM(annual)], [L("dscr_existing"), fX(ds.dscrExisting)], [L("dscr_after"), fX(ds.dscrAfter)]] },
      ],
    });
  }

  // ---- credit ----
  if (opt.sections.credit && m.credit.length) {
    const blocks: Block[] = [];
    for (const c of m.credit) {
      blocks.push({
        type: "kv",
        rows: [
          [L("bureau"), `${c.bureau.toUpperCase()} (${L(c.subject === "company" ? "company_subject" : "individual")})`],
          [L("report_date"), c.reportDate ?? "—"],
          ...(c.bureau === "ctos" || c.score !== null ? [[L("score"), c.score === null ? "—" : String(c.score)] as [string, string]] : []),
          [L("assessment"), pick(BAND_LABEL[c.band].en, BAND_LABEL[c.band].zh)],
          [L("facilities"), String(c.totals.count)],
          [L("total_limit"), fRM(c.totals.limit)],
          [L("outstanding"), fRM(c.totals.outstanding)],
          [L("instalment"), fRM(c.totals.instalment)],
          [L("worst_arrears"), c.worstArrears === null ? "—" : `${c.worstArrears} ${L(c.worstArrears === 1 ? "month_one" : "months")}`],
          [L("usage"), fPct(c.revolvingUtilisationPct)],
        ],
      });
      if (c.facilities.length)
        blocks.push({
          type: "table",
          head: [L("facility"), L("outstanding"), L("instalment"), L("conduct")],
          rows: c.facilities.map((f) => [
            `${pick(FACILITY_TYPES[f.facility_type].en, FACILITY_TYPES[f.facility_type].zh)}${f.lender ? ` (${f.lender})` : ""}`,
            fRM(f.outstanding),
            fRM(f.instalment),
            f.conduct.length ? f.conduct.map((v) => (v === null ? "-" : String(v))).join(" ") : "—",
          ]),
          align: ["l", "r", "r", "l"],
        });
    }
    sections.push({ title: L("s_credit"), blocks });
  }

  // ---- flags ----
  if (opt.sections.flags) {
    const all: Flag[] = [
      ...(opt.sections.dsr && m.dsr ? m.dsr.result.flags : []),
      ...(opt.sections.sme && m.sme ? m.sme.flags : []),
      ...(opt.sections.credit ? m.credit.flatMap((c) => c.flags) : []),
    ];
    const seen = new Set<string>();
    const uniq = all.filter((f) => (seen.has(f.message) ? false : (seen.add(f.message), true)));
    const points = uniq.filter((f) => f.level !== "error");
    const needed = uniq.filter((f) => f.level === "error");
    sections.push({ title: L("s_points"), blocks: [points.length ? { type: "flags", items: points.map(flagItem) } : { type: "para", ...P("none_points"), tone: "muted" }] });
    sections.push({ title: L("s_needed"), blocks: [needed.length ? { type: "flags", items: needed.map(flagItem) } : { type: "para", ...P("none_needed"), tone: "muted" }] });
  }

  // ---- consultant notes ----
  const notes: Block[] = [];
  if (lang !== "zh" && m.notes.en) notes.push({ type: "para", text: m.notes.en });
  if (lang !== "en" && m.notes.zh) notes.push({ type: "para", text: m.notes.zh });
  if (notes.length) sections.push({ title: L("s_notes"), blocks: notes });

  sections.push({
    title: L("s_disclaimer"),
    blocks: (["disclaimer1", "disclaimer2", "disclaimer3", "disclaimer4"] as Key[]).map((k) => ({ type: "para" as const, ...P(k), tone: "muted" as const })),
  });

  const date = m.generatedAt.slice(0, 10);
  return {
    title: L("title"),
    subtitle: `${m.case.ref} · ${m.customer.name} · ${L("prepared")} ${date} · ${L("version")} ${m.version}`,
    banner: m.synthetic ? L("synthetic") : null,
    lang,
    sections,
  };
}
