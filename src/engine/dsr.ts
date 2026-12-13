import { round2, pct } from "./money";

/**
 * Debt Service Ratio engine (deterministic, documented in docs/FORMULAS.md).
 *
 *   recognised income  = Σ (income line on the chosen basis × recognition % for its type)
 *   counted commitment = monthly instalment, or for credit cards (if configured) outstanding × card %
 *                        commitments marked "to be settled" by the new loan are excluded
 *   DSR (before)       = existing commitments ÷ recognised income × 100
 *   DSR (after)        = (existing commitments + new instalment) ÷ recognised income × 100
 *   DSR limit          = first tier whose max_income is above the recognised income (strictly less than)
 *   max new instalment = limit % × recognised income − existing commitments   (never below 0)
 *   disposable income  = recognised NET income − existing commitments − new instalment
 *
 * Missing values are never assumed to be zero: the line is excluded and an error flag is raised.
 */

export type IncomeType = "basic_salary" | "fixed_allowance" | "variable" | "overtime" | "commission" | "rental" | "business" | "other";
export type CommitmentType = "housing" | "car" | "personal" | "credit_card" | "ptptn" | "overdraft" | "business" | "other";

export interface Tier {
  /** Applies when recognised income is strictly below this amount. null = no upper bound. */
  max_income: number | null;
  limit_pct: number;
}

export interface DsrRules {
  name: string;
  income_basis: "net" | "gross";
  thresholds: Tier[];
  /** % of outstanding balance counted for credit cards. null = use the card's monthly instalment as entered. */
  credit_card_pct_of_balance: number | null;
  /** Recognition % for variable income (variable, overtime, commission). */
  variable_income_recognition_pct: number;
  rental_income_recognition_pct: number;
  business_income_recognition_pct: number;
  include_new_instalment: boolean;
  /** Optional: warn if disposable income falls below this amount (RM). */
  min_disposable_income: number | null;
}

export interface IncomeLine {
  id?: string;
  income_type: IncomeType;
  description?: string | null;
  gross_monthly: number | null;
  net_monthly: number | null;
}

export interface CommitmentLine {
  id?: string;
  commitment_type: CommitmentType;
  lender?: string | null;
  monthly_instalment: number | null;
  outstanding_balance: number | null;
  to_be_settled: boolean;
}

export interface Flag {
  level: "error" | "warning" | "info";
  code: string;
  message: string;
  /** Simplified Chinese version of the message, for 中文 reports. */
  zh?: string;
}

export interface DsrInput {
  incomes: IncomeLine[];
  commitments: CommitmentLine[];
  /** Instalment of the new financing (from the loan engine). null = not yet known. */
  newInstalment: number | null;
  rules: DsrRules;
}

export interface IncomeResult extends IncomeLine {
  basis_amount: number | null;
  recognition_pct: number;
  recognised: number | null;
  recognised_net: number | null;
}

export interface CommitmentResult extends CommitmentLine {
  counted: number | null;
  method: "instalment" | "card_pct_of_balance" | "settled_excluded" | "missing";
}

export interface DsrResult {
  incomeLines: IncomeResult[];
  commitmentLines: CommitmentResult[];
  recognisedIncome: number;
  recognisedNetIncome: number | null;
  existingCommitments: number;
  settledCommitments: number;
  newInstalment: number | null;
  totalCommitments: number | null;
  dsrBeforePct: number | null;
  dsrAfterPct: number | null;
  limitPct: number | null;
  withinLimit: boolean | null;
  maxNewInstalment: number | null;
  disposableIncome: number | null;
  flags: Flag[];
  /** True only when no error flags exist and the new instalment is known. */
  complete: boolean;
}

const VARIABLE: IncomeType[] = ["variable", "overtime", "commission"];

export const INCOME_LABEL: Record<IncomeType, string> = {
  basic_salary: "Basic salary",
  fixed_allowance: "Fixed allowance",
  variable: "Variable income",
  overtime: "Overtime",
  commission: "Commission",
  rental: "Rental income",
  business: "Business income",
  other: "Other income",
};

export const INCOME_LABEL_ZH: Record<IncomeType, string> = {
  basic_salary: "基本薪金",
  fixed_allowance: "固定津贴",
  variable: "浮动收入",
  overtime: "加班费",
  commission: "佣金",
  rental: "租金收入",
  business: "生意收入",
  other: "其他收入",
};

export const COMMITMENT_LABEL_ZH: Record<CommitmentType, string> = {
  housing: "房屋贷款",
  car: "车贷／分期付款",
  personal: "个人贷款",
  credit_card: "信用卡",
  ptptn: "PTPTN 教育贷款",
  overdraft: "透支",
  business: "商业贷款",
  other: "其他承担",
};

export const COMMITMENT_LABEL: Record<CommitmentType, string> = {
  housing: "Housing loan",
  car: "Car loan / hire purchase",
  personal: "Personal loan",
  credit_card: "Credit card",
  ptptn: "PTPTN",
  overdraft: "Overdraft",
  business: "Business loan",
  other: "Other commitment",
};

export function recognitionPct(type: IncomeType, rules: DsrRules): number {
  if (VARIABLE.includes(type)) return rules.variable_income_recognition_pct;
  if (type === "rental") return rules.rental_income_recognition_pct;
  if (type === "business") return rules.business_income_recognition_pct;
  return 100;
}

export function limitForIncome(income: number, tiers: Tier[]): number | null {
  if (!tiers.length) return null;
  const sorted = [...tiers].sort((a, b) => (a.max_income ?? Infinity) - (b.max_income ?? Infinity));
  const hit = sorted.find((t) => t.max_income === null || income < t.max_income);
  return hit ? hit.limit_pct : null;
}

export function computeDsr(input: DsrInput): DsrResult {
  const { rules } = input;
  const flags: Flag[] = [];

  // ---- income ----
  let netComplete = true;
  const incomeLines: IncomeResult[] = input.incomes.map((line) => {
    const rp = recognitionPct(line.income_type, rules);
    const basis = rules.income_basis === "net" ? line.net_monthly : line.gross_monthly;
    const label = `${INCOME_LABEL[line.income_type]}${line.description ? ` (${line.description})` : ""}`;
    const labelZh = `${INCOME_LABEL_ZH[line.income_type]}${line.description ? `（${line.description}）` : ""}`;
    if (basis === null || basis === undefined) {
      flags.push({ level: "error", code: "missing_income_amount", message: `${label}: ${rules.income_basis} monthly amount is missing, so it is excluded from income.`, zh: `${labelZh}：缺少${rules.income_basis === "net" ? "净" : "毛"}月收入，因此未计入收入。` });
    }
    if (line.net_monthly === null || line.net_monthly === undefined) netComplete = false;
    if (line.gross_monthly !== null && line.net_monthly !== null && line.net_monthly > line.gross_monthly) {
      flags.push({ level: "warning", code: "net_above_gross", message: `${label}: net amount is higher than gross. Please check.`, zh: `${labelZh}：净收入高于毛收入，请核对。` });
    }
    return {
      ...line,
      basis_amount: basis ?? null,
      recognition_pct: rp,
      recognised: basis === null || basis === undefined ? null : round2((basis * rp) / 100),
      recognised_net: line.net_monthly === null ? null : round2((line.net_monthly * rp) / 100),
    };
  });
  const recognisedIncome = round2(incomeLines.reduce((s, l) => s + (l.recognised ?? 0), 0));
  const recognisedNetIncome = netComplete ? round2(incomeLines.reduce((s, l) => s + (l.recognised_net ?? 0), 0)) : null;
  if (incomeLines.length === 0) flags.push({ level: "error", code: "no_income", message: "No income has been entered.", zh: "尚未填写任何收入。" });
  else if (recognisedIncome <= 0) flags.push({ level: "error", code: "zero_income", message: "Recognised income is zero, so DSR cannot be calculated.", zh: "认可收入为零，无法计算 DSR。" });
  if (incomeLines.some((l) => l.recognition_pct < 100 && (l.basis_amount ?? 0) > 0)) {
    flags.push({ level: "info", code: "income_haircut", message: "Some income is only partly recognised under this rule set (see recognition %).", zh: "根据此规则，部分收入只按比例认可（见认可比例）。" });
  }

  // ---- commitments ----
  const commitmentLines: CommitmentResult[] = input.commitments.map((c) => {
    const label = `${COMMITMENT_LABEL[c.commitment_type]}${c.lender ? ` (${c.lender})` : ""}`;
    const labelZh = `${COMMITMENT_LABEL_ZH[c.commitment_type]}${c.lender ? `（${c.lender}）` : ""}`;
    if (c.to_be_settled) return { ...c, counted: 0, method: "settled_excluded" };
    if (c.commitment_type === "credit_card" && rules.credit_card_pct_of_balance !== null) {
      if (c.outstanding_balance !== null && c.outstanding_balance !== undefined) {
        return { ...c, counted: round2((c.outstanding_balance * rules.credit_card_pct_of_balance) / 100), method: "card_pct_of_balance" };
      }
      if (c.monthly_instalment !== null && c.monthly_instalment !== undefined) {
        flags.push({ level: "warning", code: "card_balance_missing", message: `${label}: outstanding balance missing, so the entered monthly payment was used instead of ${rules.credit_card_pct_of_balance}% of balance.`, zh: `${labelZh}：缺少欠款余额，因此使用所填的每月还款额，而非余额的 ${rules.credit_card_pct_of_balance}%。` });
        return { ...c, counted: round2(c.monthly_instalment), method: "instalment" };
      }
      flags.push({ level: "error", code: "missing_commitment", message: `${label}: both outstanding balance and monthly payment are missing.`, zh: `${labelZh}：欠款余额和每月还款额都未填写。` });
      return { ...c, counted: null, method: "missing" };
    }
    if (c.monthly_instalment === null || c.monthly_instalment === undefined) {
      flags.push({ level: "error", code: "missing_commitment", message: `${label}: monthly instalment is missing, so it is excluded.`, zh: `${labelZh}：缺少月供，因此未计入。` });
      return { ...c, counted: null, method: "missing" };
    }
    return { ...c, counted: round2(c.monthly_instalment), method: "instalment" };
  });
  const existingCommitments = round2(commitmentLines.reduce((s, c) => s + (c.method === "settled_excluded" ? 0 : c.counted ?? 0), 0));
  const settledCommitments = round2(
    commitmentLines.filter((c) => c.to_be_settled).reduce((s, c) => s + (c.monthly_instalment ?? 0), 0),
  );

  // ---- new financing ----
  let newInstalment: number | null = input.newInstalment === null ? null : round2(input.newInstalment);
  if (!rules.include_new_instalment) newInstalment = 0;
  if (newInstalment === null) {
    flags.push({ level: "warning", code: "loan_incomplete", message: "New financing instalment unknown (amount, tenure, rate or rate method missing). DSR after the new loan is not calculated.", zh: "新贷款月供未知（金额、年限、利率或计息方式缺失），无法计算新贷款后的 DSR。" });
  }
  const totalCommitments = newInstalment === null ? null : round2(existingCommitments + newInstalment);

  // ---- ratios ----
  const incomeOk = recognisedIncome > 0;
  const dsrBeforePct = incomeOk ? pct(existingCommitments, recognisedIncome) : null;
  const dsrAfterPct = incomeOk && totalCommitments !== null ? pct(totalCommitments, recognisedIncome) : null;
  const limitPct = incomeOk ? limitForIncome(recognisedIncome, rules.thresholds) : null;
  if (incomeOk && limitPct === null) flags.push({ level: "warning", code: "no_limit", message: `Rule set "${rules.name}" has no DSR limit for this income level.`, zh: `规则"${rules.name}"未为此收入水平设定 DSR 上限。` });
  const compareDsr = dsrAfterPct ?? null;
  const withinLimit = compareDsr !== null && limitPct !== null ? compareDsr <= limitPct : null;
  const maxNewInstalment = incomeOk && limitPct !== null ? Math.max(0, round2((limitPct / 100) * recognisedIncome - existingCommitments)) : null;

  if (withinLimit === false) {
    flags.push({ level: "warning", code: "exceeds_limit", message: `DSR after the new financing is ${dsrAfterPct}%, above the ${limitPct}% limit of "${rules.name}".`, zh: `新融资后的 DSR 为 ${dsrAfterPct}%，超过规则"${rules.name}"的 ${limitPct}% 上限。` });
  } else if (withinLimit === true && compareDsr !== null && limitPct !== null && limitPct - compareDsr <= 5) {
    flags.push({ level: "info", code: "near_limit", message: `DSR is within 5 percentage points of the ${limitPct}% limit; there is little headroom.`, zh: `DSR 距离 ${limitPct}% 上限不足 5 个百分点，余地很小。` });
  }
  if (dsrBeforePct !== null && limitPct !== null && dsrBeforePct > limitPct) {
    flags.push({ level: "warning", code: "already_over", message: `Existing commitments alone give a DSR of ${dsrBeforePct}%, already above the limit.`, zh: `仅现有承担的 DSR 已达 ${dsrBeforePct}%，已超过上限。` });
  }

  // ---- disposable income (always on net basis) ----
  let disposableIncome: number | null = null;
  if (recognisedNetIncome === null) {
    if (incomeLines.length) flags.push({ level: "warning", code: "net_missing", message: "Net income is missing for at least one income line, so disposable income cannot be calculated.", zh: "至少一项收入缺少净收入，无法计算可支配收入。" });
  } else if (totalCommitments !== null && incomeLines.length) {
    // no income entered = unknown, not "negative" (the no_income error already asks for it)
    disposableIncome = round2(recognisedNetIncome - totalCommitments);
    const neg = `-RM ${Math.abs(disposableIncome).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (disposableIncome < 0) flags.push({ level: "warning", code: "negative_disposable", message: `Disposable income is negative (${neg}).`, zh: `可支配收入为负数（${neg}）。` });
    else if (rules.min_disposable_income !== null && disposableIncome < rules.min_disposable_income)
      flags.push({ level: "warning", code: "low_disposable", message: `Disposable income RM ${disposableIncome.toFixed(2)} is below the RM ${rules.min_disposable_income.toFixed(2)} minimum in "${rules.name}".`, zh: `可支配收入 RM ${disposableIncome.toFixed(2)} 低于规则"${rules.name}"的最低要求 RM ${rules.min_disposable_income.toFixed(2)}。` });
  }

  return {
    incomeLines,
    commitmentLines,
    recognisedIncome,
    recognisedNetIncome,
    existingCommitments,
    settledCommitments,
    newInstalment,
    totalCommitments,
    dsrBeforePct,
    dsrAfterPct,
    limitPct,
    withinLimit,
    maxNewInstalment,
    disposableIncome,
    flags,
    complete: !flags.some((f) => f.level === "error") && newInstalment !== null,
  };
}
