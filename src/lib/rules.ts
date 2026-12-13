import "server-only";
import { all, get } from "./db";
import type { DsrRules, Tier } from "@/engine/dsr";

export type RuleSetRow = {
  id: string;
  name: string;
  bank_name: string | null;
  income_basis: "net" | "gross";
  thresholds: string;
  credit_card_pct_of_balance: number | null;
  variable_income_recognition_pct: number;
  rules: string;
  is_default: number;
  updated_at: string;
};

export type RuleSet = { id: string; bank_name: string | null; is_default: boolean; updated_at: string } & DsrRules;

function parse<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export function toRuleSet(r: RuleSetRow): RuleSet {
  const extra = parse<Record<string, unknown>>(r.rules, {});
  const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    id: r.id,
    name: r.name,
    bank_name: r.bank_name,
    is_default: !!r.is_default,
    updated_at: r.updated_at,
    income_basis: r.income_basis,
    thresholds: parse<Tier[]>(r.thresholds, []),
    credit_card_pct_of_balance: r.credit_card_pct_of_balance,
    variable_income_recognition_pct: r.variable_income_recognition_pct,
    rental_income_recognition_pct: n(extra.rental_income_recognition_pct, 100),
    business_income_recognition_pct: n(extra.business_income_recognition_pct, 100),
    include_new_instalment: extra.include_new_instalment !== false,
    min_disposable_income: typeof extra.min_disposable_income === "number" ? extra.min_disposable_income : null,
  };
}

export function listRuleSets(): RuleSet[] {
  return all<RuleSetRow>("SELECT * FROM dsr_rule_sets ORDER BY is_default DESC, name").map(toRuleSet);
}

export function getRuleSet(id: string | null | undefined): RuleSet | null {
  const row = id
    ? get<RuleSetRow>("SELECT * FROM dsr_rule_sets WHERE id = ?", id)
    : get<RuleSetRow>("SELECT * FROM dsr_rule_sets ORDER BY is_default DESC, created_at LIMIT 1");
  return row ? toRuleSet(row) : null;
}

/** The case's chosen rule set, or the default one. */
export function ruleSetForCase(ruleSetId: string | null): RuleSet | null {
  return (ruleSetId && getRuleSet(ruleSetId)) || getRuleSet(null);
}

export function describeTiers(t: Tier[]): string {
  if (!t.length) return "No limit set";
  const sorted = [...t].sort((a, b) => (a.max_income ?? Infinity) - (b.max_income ?? Infinity));
  let prev: number | null = null;
  return sorted
    .map((x) => {
      const from = prev === null ? "" : `RM${prev.toLocaleString("en-MY")}`;
      const s =
        x.max_income === null
          ? `${from ? from + " and above" : "All incomes"}: ${x.limit_pct}%`
          : `${from ? from + " to " : "Below "}${from ? "below " : ""}RM${x.max_income.toLocaleString("en-MY")}: ${x.limit_pct}%`;
      prev = x.max_income;
      return s;
    })
    .join(" · ");
}
