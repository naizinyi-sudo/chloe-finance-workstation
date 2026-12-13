import { round2 } from "./money";
import type { Flag } from "./dsr";

/**
 * SME financial statement analysis (deterministic, documented in docs/FORMULAS.md).
 * Inputs are full RM amounts per financial period. A missing item is NEVER assumed to be zero:
 * any ratio that needs it is shown as "not available" with the missing item named.
 */

export type Section = "pl" | "bs" | "cf";
export type FieldKey =
  | "revenue" | "cost_of_sales" | "gross_profit" | "other_income" | "operating_expenses" | "depreciation"
  | "finance_cost" | "profit_before_tax" | "tax" | "net_profit"
  | "cash" | "trade_receivables" | "inventory" | "current_assets" | "non_current_assets" | "total_assets"
  | "trade_payables" | "short_term_borrowings" | "current_liabilities" | "long_term_borrowings"
  | "non_current_liabilities" | "total_liabilities" | "total_equity"
  | "operating_cash_flow" | "investing_cash_flow" | "financing_cash_flow" | "capex";

export const SME_FIELDS: { key: FieldKey; label: string; section: Section; hint?: string; signed?: boolean }[] = [
  { key: "revenue", label: "Revenue / turnover", section: "pl" },
  { key: "cost_of_sales", label: "Cost of sales", section: "pl" },
  { key: "gross_profit", label: "Gross profit", section: "pl", signed: true },
  { key: "other_income", label: "Other income", section: "pl" },
  { key: "operating_expenses", label: "Operating expenses (excl. depreciation & finance cost)", section: "pl" },
  { key: "depreciation", label: "Depreciation & amortisation", section: "pl" },
  { key: "finance_cost", label: "Finance cost (interest)", section: "pl" },
  { key: "profit_before_tax", label: "Profit / (loss) before tax", section: "pl", signed: true },
  { key: "tax", label: "Tax expense", section: "pl", signed: true },
  { key: "net_profit", label: "Net profit / (loss) after tax", section: "pl", signed: true },
  { key: "cash", label: "Cash & bank balances", section: "bs" },
  { key: "trade_receivables", label: "Trade receivables", section: "bs" },
  { key: "inventory", label: "Inventory / stock", section: "bs" },
  { key: "current_assets", label: "Total current assets", section: "bs" },
  { key: "non_current_assets", label: "Total non-current assets", section: "bs" },
  { key: "total_assets", label: "Total assets", section: "bs" },
  { key: "trade_payables", label: "Trade payables", section: "bs" },
  { key: "short_term_borrowings", label: "Short-term borrowings (OD, trade lines, current portion)", section: "bs" },
  { key: "current_liabilities", label: "Total current liabilities", section: "bs" },
  { key: "long_term_borrowings", label: "Long-term borrowings", section: "bs" },
  { key: "non_current_liabilities", label: "Total non-current liabilities", section: "bs" },
  { key: "total_liabilities", label: "Total liabilities", section: "bs" },
  { key: "total_equity", label: "Total equity (shareholders' funds)", section: "bs", signed: true },
  { key: "operating_cash_flow", label: "Net cash from operating activities", section: "cf", signed: true },
  { key: "investing_cash_flow", label: "Net cash from investing activities", section: "cf", signed: true },
  { key: "financing_cash_flow", label: "Net cash from financing activities", section: "cf", signed: true },
  { key: "capex", label: "Capital expenditure (purchase of PPE)", section: "cf" },
];
export const FIELD_LABEL = Object.fromEntries(SME_FIELDS.map((f) => [f.key, f.label])) as Record<FieldKey, string>;

export const FIELD_LABEL_ZH: Record<FieldKey, string> = {
  revenue: "营业额", cost_of_sales: "销售成本", gross_profit: "毛利", other_income: "其他收入",
  operating_expenses: "营运开支（不含折旧及融资成本）", depreciation: "折旧及摊销", finance_cost: "融资成本（利息）",
  profit_before_tax: "税前盈利／（亏损）", tax: "税务开支", net_profit: "税后净利／（亏损）",
  cash: "现金及银行结余", trade_receivables: "应收账款", inventory: "存货", current_assets: "流动资产总额",
  non_current_assets: "非流动资产总额", total_assets: "资产总额", trade_payables: "应付账款",
  short_term_borrowings: "短期借款（透支、贸易融资、即期部分）", current_liabilities: "流动负债总额",
  long_term_borrowings: "长期借款", non_current_liabilities: "非流动负债总额", total_liabilities: "负债总额",
  total_equity: "股东权益总额", operating_cash_flow: "营运活动现金流", investing_cash_flow: "投资活动现金流",
  financing_cash_flow: "融资活动现金流", capex: "资本开支（购置固定资产）",
};

/** Profit & loss and cash-flow items cover the period; balance-sheet items are at period end. */
const FLOW_KEYS: FieldKey[] = SME_FIELDS.filter((f) => f.section !== "bs").map((f) => f.key);

/** Rule-of-thumb thresholds used for red flags. Common lender heuristics, NOT any bank's policy. */
export const THRESHOLDS = {
  current_ratio_min: 1.0,
  gearing_max: 2.0,
  interest_cover_min: 1.5,
  dscr_min: 1.25,
  debtor_days_max: 90,
  revenue_decline_pct: -10,
  consistency_tolerance_rm: 10,
  stale_months: 18,
};

export type Statement = Partial<Record<FieldKey, number | null>>;

export interface PeriodInput {
  id?: string;
  period_end: string; // YYYY-MM-DD
  period_months: number;
  audited: boolean;
  data: Statement;
}

export type Unit = "pct" | "x" | "days" | "rm";
export type Group = "Profitability" | "Liquidity" | "Efficiency" | "Leverage" | "Cash flow" | "Growth";

export interface RatioResult {
  key: string;
  label: string;
  group: Group;
  unit: Unit;
  value: number | null;
  /** Why the value is not available (missing items, or not meaningful). */
  note?: string;
  status?: "good" | "watch" | "concern";
}

export interface PeriodResult {
  period_end: string;
  period_months: number;
  audited: boolean;
  /** Values after deriving totals from their parts (only where the total was blank). */
  values: Statement;
  derived: FieldKey[];
  ratios: RatioResult[];
  flags: Flag[];
}

export interface DscrInput {
  /** Monthly instalments of the company's existing facilities (null = an instalment is missing). */
  existingMonthlyInstalments: number | null;
  /** Monthly instalment of the proposed financing (null = loan terms incomplete). */
  proposedMonthlyInstalment: number | null;
}

export interface DscrResult {
  ebitda: number | null;
  existingAnnualDebtService: number | null;
  proposedAnnualDebtService: number | null;
  dscrExisting: number | null;
  dscrAfter: number | null;
  note?: string;
}

export interface SmeResult {
  periods: PeriodResult[]; // oldest → newest
  latest: PeriodResult | null;
  dscr: DscrResult;
  flags: Flag[]; // all flags, latest period first
}

const rmText = (n: number) => `${n < 0 ? "−" : ""}RM ${Math.abs(n).toLocaleString("en-MY")}`;
/** "FY ending 2025-12-31" → "截至 2025-12-31 的财政年" */
const zhTag = (tag: string) => tag.replace(/^FY ending (.+)$/, "截至 $1 的财政年");
const has = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

function derive(input: Statement): { values: Statement; derived: FieldKey[] } {
  const v: Statement = { ...input };
  const derived: FieldKey[] = [];
  const set = (k: FieldKey, val: number) => {
    v[k] = round2(val);
    derived.push(k);
  };
  if (!has(v.gross_profit) && has(v.revenue) && has(v.cost_of_sales)) set("gross_profit", v.revenue - v.cost_of_sales);
  if (!has(v.net_profit) && has(v.profit_before_tax) && has(v.tax)) set("net_profit", v.profit_before_tax - v.tax);
  if (!has(v.total_assets) && has(v.current_assets) && has(v.non_current_assets)) set("total_assets", v.current_assets + v.non_current_assets);
  if (!has(v.total_liabilities) && has(v.current_liabilities) && has(v.non_current_liabilities))
    set("total_liabilities", v.current_liabilities + v.non_current_liabilities);
  if (!has(v.total_equity) && has(v.total_assets) && has(v.total_liabilities)) set("total_equity", v.total_assets - v.total_liabilities);
  return { values: v, derived };
}

function consistency(v: Statement, tag: string): Flag[] {
  const tol = THRESHOLDS.consistency_tolerance_rm;
  const out: Flag[] = [];
  const check = (cond: boolean, a: number, b: number, what: string, whatZh: string) => {
    if (cond && Math.abs(a - b) > tol)
      out.push({
        level: "error",
        code: "inconsistent",
        message: `${tag}: ${what} does not add up (RM ${a.toLocaleString("en-MY")} vs RM ${b.toLocaleString("en-MY")}). Please re-check the figures.`,
        zh: `${zhTag(tag)}：${whatZh}不吻合（RM ${a.toLocaleString("en-MY")} 对 RM ${b.toLocaleString("en-MY")}），请重新核对数字。`,
      });
  };
  check(has(v.gross_profit) && has(v.revenue) && has(v.cost_of_sales), v.gross_profit!, (v.revenue ?? 0) - (v.cost_of_sales ?? 0), "Gross profit vs revenue − cost of sales", "毛利与营业额减销售成本");
  check(has(v.net_profit) && has(v.profit_before_tax) && has(v.tax), v.net_profit!, (v.profit_before_tax ?? 0) - (v.tax ?? 0), "Net profit vs profit before tax − tax", "净利与税前盈利减税务");
  check(has(v.total_assets) && has(v.current_assets) && has(v.non_current_assets), v.total_assets!, (v.current_assets ?? 0) + (v.non_current_assets ?? 0), "Total assets vs current + non-current assets", "资产总额与流动加非流动资产");
  check(has(v.total_liabilities) && has(v.current_liabilities) && has(v.non_current_liabilities), v.total_liabilities!, (v.current_liabilities ?? 0) + (v.non_current_liabilities ?? 0), "Total liabilities vs current + non-current liabilities", "负债总额与流动加非流动负债");
  check(has(v.total_assets) && has(v.total_liabilities) && has(v.total_equity), v.total_assets!, (v.total_liabilities ?? 0) + (v.total_equity ?? 0), "Balance sheet (assets vs liabilities + equity)", "资产负债表（资产与负债加权益）");
  return out;
}

/** Annualised flow value (P&L / cash flow) for periods that are not 12 months. */
function annual(v: Statement, k: FieldKey, months: number): number | null {
  const x = v[k];
  if (!has(x)) return null;
  return FLOW_KEYS.includes(k) ? (x * 12) / months : x;
}

export function ebitdaOf(v: Statement, months = 12): number | null {
  const pbt = annual(v, "profit_before_tax", months);
  const fc = annual(v, "finance_cost", months);
  const dep = annual(v, "depreciation", months);
  if (pbt === null || fc === null || dep === null) return null;
  return round2(pbt + fc + dep);
}

function analysePeriod(p: PeriodInput, prev: PeriodResult | null, prevInput: PeriodInput | null): PeriodResult {
  const { values: v, derived } = derive(p.data);
  const m = p.period_months;
  const tag = `FY ending ${p.period_end}`;
  const flags: Flag[] = consistency(v, tag);
  const A = (k: FieldKey) => annual(v, k, m);
  const ratios: RatioResult[] = [];

  /** Adds a ratio if every dependency is present; otherwise records which items are missing. */
  function add(key: string, label: string, group: Group, unit: Unit, deps: FieldKey[], fn: () => number | null, opts: { notMeaningful?: string } = {}) {
    const missing = deps.filter((d) => !has(v[d]));
    if (missing.length) {
      ratios.push({ key, label, group, unit, value: null, note: `Needs: ${missing.map((d) => FIELD_LABEL[d]).join(", ")}` });
      return;
    }
    if (opts.notMeaningful) {
      ratios.push({ key, label, group, unit, value: null, note: opts.notMeaningful });
      return;
    }
    const val = fn();
    ratios.push({ key, label, group, unit, value: val === null || !Number.isFinite(val) ? null : round2(val), note: val === null ? "Division by zero" : undefined });
  }
  const div = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : a / b);
  const pc = (a: number | null, b: number | null) => { const d = div(a, b); return d === null ? null : d * 100; };

  const ebitda = ebitdaOf(v, m);
  const debt = has(v.short_term_borrowings) && has(v.long_term_borrowings) ? v.short_term_borrowings + v.long_term_borrowings : null;
  const equityPos = has(v.total_equity) && v.total_equity > 0;

  // Profitability
  add("gross_margin", "Gross profit margin", "Profitability", "pct", ["gross_profit", "revenue"], () => pc(v.gross_profit!, v.revenue!));
  add("ebitda_margin", "EBITDA margin", "Profitability", "pct", ["profit_before_tax", "finance_cost", "depreciation", "revenue"], () => pc(ebitda, A("revenue")));
  add("net_margin", "Net profit margin", "Profitability", "pct", ["net_profit", "revenue"], () => pc(v.net_profit!, v.revenue!));
  add("roa", "Return on assets", "Profitability", "pct", ["net_profit", "total_assets"], () => pc(A("net_profit"), v.total_assets!));
  add("roe", "Return on equity", "Profitability", "pct", ["net_profit", "total_equity"], () => pc(A("net_profit"), v.total_equity!), {
    notMeaningful: has(v.total_equity) && !equityPos ? "Not meaningful: equity is zero or negative" : undefined,
  });

  // Liquidity
  add("current_ratio", "Current ratio", "Liquidity", "x", ["current_assets", "current_liabilities"], () => div(v.current_assets!, v.current_liabilities!));
  add("quick_ratio", "Quick ratio", "Liquidity", "x", ["current_assets", "inventory", "current_liabilities"], () => div(v.current_assets! - v.inventory!, v.current_liabilities!));
  add("cash_ratio", "Cash ratio", "Liquidity", "x", ["cash", "current_liabilities"], () => div(v.cash!, v.current_liabilities!));
  add("working_capital", "Working capital", "Liquidity", "rm", ["current_assets", "current_liabilities"], () => v.current_assets! - v.current_liabilities!);

  // Efficiency (days, on annualised flows)
  add("debtor_days", "Debtor days", "Efficiency", "days", ["trade_receivables", "revenue"], () => div(v.trade_receivables! * 365, A("revenue")));
  add("inventory_days", "Inventory days", "Efficiency", "days", ["inventory", "cost_of_sales"], () => div(v.inventory! * 365, A("cost_of_sales")));
  add("creditor_days", "Creditor days", "Efficiency", "days", ["trade_payables", "cost_of_sales"], () => div(v.trade_payables! * 365, A("cost_of_sales")));
  add("cash_cycle", "Cash conversion cycle", "Efficiency", "days", ["trade_receivables", "revenue", "inventory", "cost_of_sales", "trade_payables"], () => {
    const d = div(v.trade_receivables! * 365, A("revenue"));
    const i = div(v.inventory! * 365, A("cost_of_sales"));
    const c = div(v.trade_payables! * 365, A("cost_of_sales"));
    return d === null || i === null || c === null ? null : d + i - c;
  });

  // Leverage
  add("gearing", "Gearing (borrowings ÷ equity)", "Leverage", "x", ["short_term_borrowings", "long_term_borrowings", "total_equity"], () => div(debt, v.total_equity!), {
    notMeaningful: has(v.total_equity) && !equityPos ? "Not meaningful: equity is zero or negative" : undefined,
  });
  add("debt_to_ebitda", "Borrowings ÷ EBITDA", "Leverage", "x", ["short_term_borrowings", "long_term_borrowings", "profit_before_tax", "finance_cost", "depreciation"], () =>
    ebitda !== null && ebitda > 0 ? div(debt, ebitda) : null,
  );
  add("liabilities_to_assets", "Total liabilities ÷ total assets", "Leverage", "pct", ["total_liabilities", "total_assets"], () => pc(v.total_liabilities!, v.total_assets!));
  add("interest_cover", "Interest cover (EBIT ÷ finance cost)", "Leverage", "x", ["profit_before_tax", "finance_cost"], () => div(v.profit_before_tax! + v.finance_cost!, v.finance_cost!));

  // Cash flow
  add("ebitda", "EBITDA (annualised)", "Cash flow", "rm", ["profit_before_tax", "finance_cost", "depreciation"], () => ebitda);
  add("operating_cash_flow", "Operating cash flow", "Cash flow", "rm", ["operating_cash_flow"], () => v.operating_cash_flow!);
  add("free_cash_flow", "Free cash flow (OCF − capex)", "Cash flow", "rm", ["operating_cash_flow", "capex"], () => v.operating_cash_flow! - Math.abs(v.capex!));
  add("ocf_to_profit", "Operating cash flow ÷ net profit", "Cash flow", "x", ["operating_cash_flow", "net_profit"], () => (v.net_profit! > 0 ? div(v.operating_cash_flow!, v.net_profit!) : null), {
    notMeaningful: has(v.net_profit) && v.net_profit <= 0 ? "Not meaningful: net loss" : undefined,
  });

  // Growth vs previous period (annualised)
  const growth = (key: string, label: string, curr: number | null, before: number | null, depKey: FieldKey) => {
    if (!prev || !prevInput) {
      ratios.push({ key, label, group: "Growth", unit: "pct", value: null, note: "Needs an earlier period" });
      return;
    }
    if (curr === null || before === null) {
      ratios.push({ key, label, group: "Growth", unit: "pct", value: null, note: `Needs: ${FIELD_LABEL[depKey]} for both periods` });
      return;
    }
    if (before <= 0) {
      ratios.push({ key, label, group: "Growth", unit: "pct", value: null, note: "Not meaningful: previous value is zero or negative" });
      return;
    }
    ratios.push({ key, label, group: "Growth", unit: "pct", value: round2(((curr - before) / before) * 100) });
  };
  const pm = prevInput?.period_months ?? 12;
  growth("revenue_growth", "Revenue growth", A("revenue"), prev ? annual(prev.values, "revenue", pm) : null, "revenue");
  growth("net_profit_growth", "Net profit growth", A("net_profit"), prev ? annual(prev.values, "net_profit", pm) : null, "net_profit");
  growth("ebitda_growth", "EBITDA growth", ebitda, prev ? ebitdaOf(prev.values, pm) : null, "profit_before_tax");

  // ---- statuses & red flags ----
  const R = (k: string) => ratios.find((r) => r.key === k)!;
  const mark = (k: string, s: RatioResult["status"]) => (R(k).status = s);
  const val = (k: string) => R(k).value;

  if (m !== 12) flags.push({ level: "info", code: "partial_period", message: `${tag} covers ${m} months; P&L and cash-flow figures are annualised (× 12/${m}) for ratios and growth.`, zh: `${zhTag(tag)}涵盖 ${m} 个月；计算比率和增长时，损益及现金流数字已按全年换算（× 12/${m}）。` });
  if (!p.audited) flags.push({ level: "info", code: "unaudited", message: `${tag}: figures are unaudited / management accounts.`, zh: `${zhTag(tag)}：数字为未审计／管理账目。` });
  if (has(v.net_profit)) {
    if (v.net_profit < 0) {
      flags.push({ level: "warning", code: "net_loss", message: `${tag}: net loss of RM ${Math.abs(v.net_profit).toLocaleString("en-MY")}.`, zh: `${zhTag(tag)}：净亏损 RM ${Math.abs(v.net_profit).toLocaleString("en-MY")}。` });
      mark("net_margin", "concern");
    } else mark("net_margin", "good");
  }
  if (has(v.total_equity) && v.total_equity <= 0)
    flags.push({ level: "warning", code: "negative_equity", message: `${tag}: shareholders' funds are zero or negative (liabilities exceed assets).`, zh: `${zhTag(tag)}：股东权益为零或负数（负债超过资产）。` });
  const cr = val("current_ratio");
  if (cr !== null) {
    if (cr < THRESHOLDS.current_ratio_min) {
      mark("current_ratio", "concern");
      flags.push({ level: "warning", code: "low_current_ratio", message: `${tag}: current ratio ${cr.toFixed(2)}x is below ${THRESHOLDS.current_ratio_min.toFixed(2)}x; short-term liabilities exceed current assets.`, zh: `${zhTag(tag)}：流动比率 ${cr.toFixed(2)} 倍，低于 ${THRESHOLDS.current_ratio_min.toFixed(2)} 倍；短期负债超过流动资产。` });
    } else mark("current_ratio", cr < 1.2 ? "watch" : "good");
  }
  const g = val("gearing");
  if (g !== null) {
    if (g > THRESHOLDS.gearing_max) {
      mark("gearing", "concern");
      flags.push({ level: "warning", code: "high_gearing", message: `${tag}: gearing ${g.toFixed(2)}x is above ${THRESHOLDS.gearing_max.toFixed(1)}x.`, zh: `${zhTag(tag)}：负债比率 ${g.toFixed(2)} 倍，高于 ${THRESHOLDS.gearing_max.toFixed(1)} 倍。` });
    } else mark("gearing", g > 1.5 ? "watch" : "good");
  }
  const ic = val("interest_cover");
  if (ic !== null) {
    if (ic < THRESHOLDS.interest_cover_min) {
      mark("interest_cover", "concern");
      flags.push({ level: "warning", code: "low_interest_cover", message: `${tag}: interest cover ${ic.toFixed(2)}x is below ${THRESHOLDS.interest_cover_min}x.`, zh: `${zhTag(tag)}：利息覆盖率 ${ic.toFixed(2)} 倍，低于 ${THRESHOLDS.interest_cover_min} 倍。` });
    } else mark("interest_cover", ic < 3 ? "watch" : "good");
  }
  const dd = val("debtor_days");
  if (dd !== null) {
    if (dd > THRESHOLDS.debtor_days_max) {
      mark("debtor_days", "concern");
      flags.push({ level: "warning", code: "slow_collection", message: `${tag}: debtor days ${Math.round(dd)} exceed ${THRESHOLDS.debtor_days_max}; customers are slow to pay.`, zh: `${zhTag(tag)}：应收账款天数 ${Math.round(dd)} 天，超过 ${THRESHOLDS.debtor_days_max} 天；客户付款缓慢。` });
    } else mark("debtor_days", dd > 60 ? "watch" : "good");
  }
  if (has(v.operating_cash_flow)) {
    if (v.operating_cash_flow < 0) {
      mark("operating_cash_flow", "concern");
      const profitable = has(v.net_profit) && v.net_profit > 0;
      flags.push({
        level: "warning",
        code: profitable ? "profit_not_cash" : "negative_ocf",
        message: profitable
          ? `${tag}: profitable on paper but operating cash flow is negative (${rmText(v.operating_cash_flow)}). Check receivables and inventory build-up.`
          : `${tag}: operating cash flow is negative (${rmText(v.operating_cash_flow)}).`,
        zh: profitable
          ? `${zhTag(tag)}：账面有盈利，但营运现金流为负（${rmText(v.operating_cash_flow)}），请检查应收账款和存货是否增加。`
          : `${zhTag(tag)}：营运现金流为负（${rmText(v.operating_cash_flow)}）。`,
      });
    } else mark("operating_cash_flow", "good");
  }
  const rg = val("revenue_growth");
  if (rg !== null) {
    if (rg <= THRESHOLDS.revenue_decline_pct) {
      mark("revenue_growth", "concern");
      flags.push({ level: "warning", code: "revenue_decline", message: `${tag}: revenue fell ${Math.abs(rg).toFixed(1)}% versus the previous period.`, zh: `${zhTag(tag)}：营业额比上一期下跌 ${Math.abs(rg).toFixed(1)}%。` });
    } else mark("revenue_growth", rg < 0 ? "watch" : "good");
  }
  const npg = val("net_profit_growth");
  if (npg !== null) mark("net_profit_growth", npg < 0 ? "watch" : "good");

  return { period_end: p.period_end, period_months: m, audited: p.audited, values: v, derived, ratios, flags };
}

export function analyseSme(periodsIn: PeriodInput[], dscrIn: DscrInput, today = new Date()): SmeResult {
  const sorted = [...periodsIn].sort((a, b) => a.period_end.localeCompare(b.period_end));
  const periods: PeriodResult[] = [];
  sorted.forEach((p, i) => periods.push(analysePeriod(p, periods[i - 1] ?? null, sorted[i - 1] ?? null)));
  const latest = periods.at(-1) ?? null;
  const flags: Flag[] = [];

  if (!latest) {
    flags.push({ level: "error", code: "no_statements", message: "No financial statements entered yet.", zh: "尚未填写任何财务报表。" });
  } else {
    if (periods.length === 1) flags.push({ level: "info", code: "single_period", message: "Only one financial period entered; trends and growth cannot be assessed.", zh: "只有一个财务期间，无法评估趋势和增长。" });
    const ageMonths = (today.getTime() - new Date(latest.period_end).getTime()) / (30.44 * 86400000);
    if (ageMonths > THRESHOLDS.stale_months)
      flags.push({ level: "warning", code: "stale_accounts", message: `Latest accounts end ${latest.period_end} (${Math.floor(ageMonths)} months ago). Ask for more recent figures or management accounts.`, zh: `最新账目截至 ${latest.period_end}（${Math.floor(ageMonths)} 个月前），请索取较新的数字或管理账目。` });
    const keyMissing = (["revenue", "net_profit", "total_assets", "current_assets", "current_liabilities", "total_equity", "operating_cash_flow"] as FieldKey[]).filter(
      (k) => !has(latest.values[k]),
    );
    if (keyMissing.length)
      flags.push({ level: "error", code: "missing_key_items", message: `Latest period is missing: ${keyMissing.map((k) => FIELD_LABEL[k]).join(", ")}.`, zh: `最新期间缺少：${keyMissing.map((k) => FIELD_LABEL_ZH[k]).join("、")}。` });
  }

  // ---- DSCR on latest period ----
  const ebitda = latest ? ebitdaOf(latest.values, latest.period_months) : null;
  const existingAnnual = dscrIn.existingMonthlyInstalments === null ? null : round2(dscrIn.existingMonthlyInstalments * 12);
  const proposedAnnual = dscrIn.proposedMonthlyInstalment === null ? null : round2(dscrIn.proposedMonthlyInstalment * 12);
  const dscr: DscrResult = { ebitda, existingAnnualDebtService: existingAnnual, proposedAnnualDebtService: proposedAnnual, dscrExisting: null, dscrAfter: null };
  if (latest && ebitda === null) {
    dscr.note = "EBITDA needs profit before tax, finance cost and depreciation.";
    flags.push({ level: "error", code: "dscr_missing", message: "DSCR cannot be calculated: EBITDA needs profit before tax, finance cost and depreciation for the latest period.", zh: "无法计算 DSCR：EBITDA 需要最新期间的税前盈利、融资成本和折旧。" });
  }
  if (existingAnnual === null)
    flags.push({ level: "error", code: "facility_missing", message: "At least one existing company facility has no monthly instalment, so DSCR is not calculated until it is entered.", zh: "至少一项公司现有融资未填写月供，填写前不计算 DSCR。" });
  if (proposedAnnual === null)
    flags.push({ level: "warning", code: "loan_incomplete", message: "Proposed financing terms are incomplete (amount, tenure, rate or method), so DSCR after the new financing is not calculated.", zh: "拟申请融资的条件不完整（金额、年限、利率或计息方式），无法计算新融资后的 DSCR。" });
  if (ebitda !== null && existingAnnual !== null) {
    if (existingAnnual > 0) dscr.dscrExisting = round2(ebitda / existingAnnual);
    if (proposedAnnual !== null && existingAnnual + proposedAnnual > 0) {
      dscr.dscrAfter = round2(ebitda / (existingAnnual + proposedAnnual));
      if (dscr.dscrAfter < 1)
        flags.push({ level: "warning", code: "dscr_below_1", message: `DSCR after the new financing is ${dscr.dscrAfter.toFixed(2)}x: EBITDA does not cover the total annual debt repayments.`, zh: `新融资后的 DSCR 为 ${dscr.dscrAfter.toFixed(2)} 倍：EBITDA 不足以支付全年还款总额。` });
      else if (dscr.dscrAfter < THRESHOLDS.dscr_min)
        flags.push({ level: "warning", code: "dscr_low", message: `DSCR after the new financing is ${dscr.dscrAfter.toFixed(2)}x, below the commonly used ${THRESHOLDS.dscr_min}x.`, zh: `新融资后的 DSCR 为 ${dscr.dscrAfter.toFixed(2)} 倍，低于常用的 ${THRESHOLDS.dscr_min} 倍。` });
    }
  }

  // latest period's own flags first, then older periods
  const periodFlags = [...periods].reverse().flatMap((p) => p.flags);
  return { periods, latest, dscr, flags: [...flags, ...periodFlags] };
}
