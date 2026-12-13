import { round2 } from "./money";
import type { Flag } from "./dsr";

/**
 * CTOS / CCRIS credit report analysis (deterministic). Inputs are typed by the user from the
 * report (or confirmed from a document). Unknown items stay unknown and are flagged, never assumed clean.
 * Bands are rule-of-thumb summaries for the consultant, NOT a bank's credit decision.
 */

export const FACILITY_TYPES = {
  housing: { en: "Housing loan", zh: "房屋贷款" },
  hire_purchase: { en: "Hire purchase (car)", zh: "分期付款（车贷）" },
  personal: { en: "Personal loan", zh: "个人贷款" },
  credit_card: { en: "Credit card", zh: "信用卡" },
  overdraft: { en: "Overdraft", zh: "透支" },
  term_loan: { en: "Business term loan", zh: "商业定期贷款" },
  trade: { en: "Trade line / revolving credit", zh: "贸易融资／循环信贷" },
  ptptn: { en: "PTPTN study loan", zh: "PTPTN 教育贷款" },
  other: { en: "Other", zh: "其他" },
} as const;
export type FacilityType = keyof typeof FACILITY_TYPES;
const REVOLVING: FacilityType[] = ["credit_card", "overdraft", "trade"];

export const CREDIT_THRESHOLDS = {
  low_score: 600, // CTOS score below this is treated as a concern (rule of thumb only)
  high_enquiries_12m: 6,
  utilisation_watch_pct: 70,
  utilisation_concern_pct: 90,
};

export interface FacilityInput {
  lender: string | null;
  facility_type: FacilityType;
  limit_amount: number | null;
  outstanding: number | null;
  instalment: number | null;
  /** 12 monthly arrears counts, most recent first, e.g. "000100000000". "-" or "." = no data. */
  conduct_12m: string | null;
  special_attention: boolean;
  legal_action: boolean;
  restructured: boolean;
}

export interface ReportInput {
  bureau: "ctos" | "ccris";
  subject: "individual" | "company";
  report_date: string | null;
  score: number | null;
  bankruptcy: boolean | null;
  legal_cases: number | null;
  dishonoured_cheques: number | null;
  enquiries_12m: number | null;
  facilities: FacilityInput[];
}

export type Band = "clean" | "watch" | "concern" | "serious";
export const BAND_LABEL: Record<Band, { en: string; zh: string }> = {
  clean: { en: "Clean: no adverse items found", zh: "良好：未发现不良记录" },
  watch: { en: "Watch: minor items to explain", zh: "留意：有轻微事项需解释" },
  concern: { en: "Concern: likely to affect approval", zh: "关注：可能影响批核" },
  serious: { en: "Serious: major adverse records", zh: "严重：有重大不良记录" },
};

export interface FacilityResult extends FacilityInput {
  conduct: (number | null)[];
  max_arrears: number | null;
  months_in_arrears: number;
  current_arrears: number | null;
  utilisation_pct: number | null;
  conduct_valid: boolean;
}

export interface CreditResult {
  facilities: FacilityResult[];
  totals: { count: number; limit: number; outstanding: number; instalment: number; missingInstalments: number };
  revolvingUtilisationPct: number | null;
  worstArrears: number | null;
  band: Band;
  flags: Flag[];
}

/** Parses "0 0 1 2 0 …", "001200000000" or "0,0,1" into up to 12 numbers (most recent first). */
export function parseConduct(s: string | null): { values: (number | null)[]; valid: boolean } {
  if (!s || !s.trim()) return { values: [], valid: false };
  const t = s.trim();
  const tokens = /[\s,;|]/.test(t) ? t.split(/[\s,;|]+/).filter(Boolean) : t.split("");
  const values: (number | null)[] = [];
  for (const tok of tokens) {
    if (/^[-.xX]$/.test(tok)) values.push(null);
    else if (/^\d{1,2}$/.test(tok)) values.push(Number(tok));
    else return { values: [], valid: false };
  }
  return { values: values.slice(0, 12), valid: values.length > 0 && values.length <= 12 };
}

const rm = (n: number) => `RM ${n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function analyseCredit(r: ReportInput, enteredMonthlyCommitments: number | null = null): CreditResult {
  const flags: Flag[] = [];
  const who = r.subject === "company" ? { en: "the company", zh: "公司" } : { en: "the applicant", zh: "申请人" };

  const facilities: FacilityResult[] = r.facilities.map((f) => {
    const { values, valid } = parseConduct(f.conduct_12m);
    const known = values.filter((v): v is number => v !== null);
    const name = `${FACILITY_TYPES[f.facility_type].en}${f.lender ? ` (${f.lender})` : ""}`;
    const nameZh = `${FACILITY_TYPES[f.facility_type].zh}${f.lender ? `（${f.lender}）` : ""}`;
    if (f.conduct_12m && !valid)
      flags.push({ level: "error", code: "conduct_invalid", message: `${name}: the 12-month conduct "${f.conduct_12m}" could not be read. Use digits such as 000100000000.`, zh: `${nameZh}：无法读取12个月还款记录"${f.conduct_12m}"，请用数字格式，例如 000100000000。` });
    if (!f.conduct_12m)
      flags.push({ level: "info", code: "conduct_missing", message: `${name}: 12-month repayment conduct not entered.`, zh: `${nameZh}：未填写12个月还款记录。` });
    const util = REVOLVING.includes(f.facility_type) && f.limit_amount && f.limit_amount > 0 && f.outstanding !== null ? round2((f.outstanding / f.limit_amount) * 100) : null;
    return {
      ...f,
      conduct: values,
      conduct_valid: valid,
      max_arrears: known.length ? Math.max(...known) : null,
      months_in_arrears: known.filter((v) => v > 0).length,
      current_arrears: values.length && values[0] !== null ? values[0] : null,
      utilisation_pct: util,
    };
  });

  const sum = (k: "limit_amount" | "outstanding" | "instalment") => round2(facilities.reduce((s, f) => s + (f[k] ?? 0), 0));
  const totals = {
    count: facilities.length,
    limit: sum("limit_amount"),
    outstanding: sum("outstanding"),
    instalment: sum("instalment"),
    missingInstalments: facilities.filter((f) => f.instalment === null && !REVOLVING.includes(f.facility_type)).length,
  };
  const rev = facilities.filter((f) => REVOLVING.includes(f.facility_type) && (f.limit_amount ?? 0) > 0 && f.outstanding !== null);
  const revLimit = rev.reduce((s, f) => s + (f.limit_amount ?? 0), 0);
  const revolvingUtilisationPct = revLimit > 0 ? round2((rev.reduce((s, f) => s + (f.outstanding ?? 0), 0) / revLimit) * 100) : null;
  const arrearsList = facilities.map((f) => f.max_arrears).filter((v): v is number => v !== null);
  const worstArrears = arrearsList.length ? Math.max(...arrearsList) : null;

  let band: Band = "clean";
  const raise = (b: Band) => {
    const order: Band[] = ["clean", "watch", "concern", "serious"];
    if (order.indexOf(b) > order.indexOf(band)) band = b;
  };

  // ---- serious ----
  if (r.bankruptcy === true) {
    raise("serious");
    flags.push({ level: "warning", code: "bankruptcy", message: `Bankruptcy record found for ${who.en}.`, zh: `发现${who.zh}的破产记录。` });
  }
  if (r.legal_cases !== null && r.legal_cases > 0) {
    raise("serious");
    flags.push({ level: "warning", code: "legal_cases", message: `${r.legal_cases} legal / litigation case(s) recorded against ${who.en}.`, zh: `${who.zh}有 ${r.legal_cases} 宗法律诉讼记录。` });
  }
  for (const f of facilities) {
    const n = `${FACILITY_TYPES[f.facility_type].en}${f.lender ? ` (${f.lender})` : ""}`;
    const nz = `${FACILITY_TYPES[f.facility_type].zh}${f.lender ? `（${f.lender}）` : ""}`;
    if (f.legal_action) {
      raise("serious");
      flags.push({ level: "warning", code: "facility_legal", message: `${n}: legal action by the lender.`, zh: `${nz}：贷款机构已采取法律行动。` });
    }
    if (f.special_attention) {
      raise("serious");
      flags.push({ level: "warning", code: "special_attention", message: `${n}: classified as a Special Attention Account.`, zh: `${nz}：被列为特别关注账户（SAA）。` });
    }
    if (f.max_arrears !== null && f.max_arrears >= 3) {
      raise("serious");
      flags.push({ level: "warning", code: "arrears_3plus", message: `${n}: up to ${f.max_arrears} months in arrears in the last 12 months.`, zh: `${nz}：过去12个月内最多拖欠 ${f.max_arrears} 个月。` });
    } else if (f.max_arrears === 2) {
      raise("concern");
      flags.push({ level: "warning", code: "arrears_2", message: `${n}: 2 months in arrears at least once in the last 12 months.`, zh: `${nz}：过去12个月内曾拖欠2个月。` });
    } else if (f.max_arrears === 1) {
      raise("watch");
      flags.push({ level: "info", code: "arrears_1", message: `${n}: 1 month late in ${f.months_in_arrears} of the last 12 months.`, zh: `${nz}：过去12个月中有 ${f.months_in_arrears} 个月迟缴1个月。` });
    }
    if (f.current_arrears !== null && f.current_arrears > 0) {
      raise("concern");
      flags.push({ level: "warning", code: "current_arrears", message: `${n}: currently ${f.current_arrears} month(s) in arrears (latest month). Ask the customer to settle before applying.`, zh: `${nz}：最新月份仍拖欠 ${f.current_arrears} 个月，建议申请前先清还。` });
    }
    if (f.restructured) {
      raise("concern");
      flags.push({ level: "warning", code: "restructured", message: `${n}: restructured / rescheduled facility (R&R or AKPK).`, zh: `${nz}：已重组或重新安排（R&R 或 AKPK）。` });
    }
    if (f.utilisation_pct !== null && f.utilisation_pct > 100) {
      raise("concern");
      flags.push({ level: "warning", code: "over_limit", message: `${n}: outstanding is above the limit (${f.utilisation_pct}%).`, zh: `${nz}：欠款超过额度（${f.utilisation_pct}%）。` });
    }
  }
  if (r.dishonoured_cheques !== null && r.dishonoured_cheques > 0) {
    raise("concern");
    flags.push({ level: "warning", code: "dcheq", message: `${r.dishonoured_cheques} dishonoured cheque record(s).`, zh: `有 ${r.dishonoured_cheques} 笔退票记录。` });
  }
  if (r.score !== null && r.score < CREDIT_THRESHOLDS.low_score) {
    raise("concern");
    flags.push({ level: "warning", code: "low_score", message: `CTOS score ${r.score} is below ${CREDIT_THRESHOLDS.low_score} (rule of thumb).`, zh: `CTOS 分数 ${r.score} 低于 ${CREDIT_THRESHOLDS.low_score}（经验参考值）。` });
  }
  if (revolvingUtilisationPct !== null) {
    if (revolvingUtilisationPct >= CREDIT_THRESHOLDS.utilisation_concern_pct) {
      raise("concern");
      flags.push({ level: "warning", code: "high_utilisation", message: `Credit card / overdraft usage is ${revolvingUtilisationPct}% of limits.`, zh: `信用卡／透支使用率为额度的 ${revolvingUtilisationPct}%。` });
    } else if (revolvingUtilisationPct >= CREDIT_THRESHOLDS.utilisation_watch_pct) {
      raise("watch");
      flags.push({ level: "info", code: "utilisation_watch", message: `Credit card / overdraft usage is ${revolvingUtilisationPct}% of limits.`, zh: `信用卡／透支使用率为额度的 ${revolvingUtilisationPct}%。` });
    }
  }
  if (r.enquiries_12m !== null && r.enquiries_12m >= CREDIT_THRESHOLDS.high_enquiries_12m) {
    raise("watch");
    flags.push({ level: "info", code: "many_enquiries", message: `${r.enquiries_12m} credit applications / enquiries in the last 12 months. Banks may see this as credit-hungry.`, zh: `过去12个月有 ${r.enquiries_12m} 次贷款申请／查询，银行可能视为急需借贷。` });
  }

  // ---- unknowns (never assumed clean) ----
  const unknown: [string, string][] = [];
  if (r.bankruptcy === null) unknown.push(["bankruptcy status", "破产状况"]);
  if (r.legal_cases === null) unknown.push(["legal cases", "法律诉讼"]);
  if (r.bureau === "ctos" && r.score === null) unknown.push(["CTOS score", "CTOS 分数"]);
  if (unknown.length)
    flags.push({ level: "error", code: "credit_unknown", message: `Not yet recorded: ${unknown.map((u) => u[0]).join(", ")}. The result is provisional until these are checked.`, zh: `尚未记录：${unknown.map((u) => u[1]).join("、")}。核对前结果仅供参考。` });
  if (!r.report_date) flags.push({ level: "info", code: "no_report_date", message: "Report date not entered. Banks usually want a report less than 1–3 months old.", zh: "未填写报告日期，银行通常要求1至3个月内的报告。" });
  if (totals.missingInstalments)
    flags.push({ level: "error", code: "facility_instalment_missing", message: `${totals.missingInstalments} instalment facility(ies) have no monthly instalment entered.`, zh: `有 ${totals.missingInstalments} 项分期贷款未填写月供。` });

  // ---- cross-check against commitments entered for DSR ----
  if (enteredMonthlyCommitments !== null && r.subject === "individual" && totals.instalment > 0) {
    const gap = round2(totals.instalment - enteredMonthlyCommitments);
    if (gap > 50)
      flags.push({
        level: "warning",
        code: "commitments_gap",
        message: `The credit report shows ${rm(totals.instalment)}/month in instalments, but only ${rm(enteredMonthlyCommitments)} is entered on the DSR tab (difference ${rm(gap)}). Check for missing commitments.`,
        zh: `信用报告显示每月分期 ${rm(totals.instalment)}，但 DSR 页面只填写了 ${rm(enteredMonthlyCommitments)}（相差 ${rm(gap)}）。请检查是否漏填承担。`,
      });
  }

  return { facilities, totals, revolvingUtilisationPct, worstArrears, band, flags };
}
