"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { get, newId, run, tx, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { num, str } from "@/lib/format";
import type { Tier } from "@/engine/dsr";

const enc = encodeURIComponent;

function pctField(form: FormData, key: string, label: string, required: boolean): number | null {
  const v = num(form, key, label);
  if (v === null) {
    if (required) throw new Error(`${label} is required`);
    return null;
  }
  if (v < 0 || v > 100) throw new Error(`${label} must be between 0 and 100`);
  return v;
}

function parseForm(form: FormData) {
  const name = str(form, "name");
  if (!name) throw new Error("Rule set name is required");
  const basis = str(form, "income_basis");
  if (basis !== "net" && basis !== "gross") throw new Error("Choose net or gross income");

  const tiers: Tier[] = [];
  let prevMax = 0;
  for (const k of [1, 2]) {
    const max = num(form, `tier${k}_max`, `Tier ${k} income`);
    const limit = pctField(form, `tier${k}_limit`, `Tier ${k} limit`, false);
    if (max === null && limit === null) continue;
    if (max === null || limit === null) throw new Error(`Tier ${k}: enter both the income level and the limit, or leave both blank`);
    if (max <= prevMax) throw new Error(`Tier ${k}: income levels must increase from tier to tier`);
    tiers.push({ max_income: max, limit_pct: limit });
    prevMax = max;
  }
  tiers.push({ max_income: null, limit_pct: pctField(form, "final_limit", "Top tier limit", true)! });

  const minDisp = num(form, "min_disposable_income", "Minimum disposable income");
  if (minDisp !== null && minDisp < 0) throw new Error("Minimum disposable income cannot be negative");

  return {
    name,
    bank_name: str(form, "bank_name"),
    income_basis: basis,
    thresholds: JSON.stringify(tiers),
    credit_card_pct_of_balance: pctField(form, "card_pct", "Credit card %", false),
    variable_income_recognition_pct: pctField(form, "variable_pct", "Variable income recognition", true)!,
    rules: JSON.stringify({
      rental_income_recognition_pct: pctField(form, "rental_pct", "Rental income recognition", true),
      business_income_recognition_pct: pctField(form, "business_pct", "Business income recognition", true),
      include_new_instalment: form.get("include_new_instalment") === "on",
      min_disposable_income: minDisp,
    }),
    is_default: form.get("is_default") === "on" ? 1 : 0,
  };
}

export async function saveRuleSet(id: string | null, form: FormData) {
  await requireUser();
  let err: string | null = null;
  const ruleId = id ?? newId();
  try {
    const f = parseForm(form);
    tx(() => {
      if (f.is_default) run("UPDATE dsr_rule_sets SET is_default = 0");
      if (id) {
        const res = run(
          `UPDATE dsr_rule_sets SET name=?, bank_name=?, income_basis=?, thresholds=?, credit_card_pct_of_balance=?,
             variable_income_recognition_pct=?, rules=?, is_default=?, updated_at=${NOW} WHERE id=?`,
          f.name, f.bank_name, f.income_basis, f.thresholds, f.credit_card_pct_of_balance, f.variable_income_recognition_pct, f.rules, f.is_default, id,
        );
        if (res.changes === 0) throw new Error("Rule set not found");
      } else {
        run(
          `INSERT INTO dsr_rule_sets (id, name, bank_name, income_basis, thresholds, credit_card_pct_of_balance,
             variable_income_recognition_pct, rules, is_default) VALUES (?,?,?,?,?,?,?,?,?)`,
          ruleId, f.name, f.bank_name, f.income_basis, f.thresholds, f.credit_card_pct_of_balance, f.variable_income_recognition_pct, f.rules, f.is_default,
        );
      }
      // Always keep exactly one default.
      if (!get("SELECT 1 AS x FROM dsr_rule_sets WHERE is_default = 1"))
        run("UPDATE dsr_rule_sets SET is_default = 1 WHERE id = (SELECT id FROM dsr_rule_sets ORDER BY created_at LIMIT 1)");
      audit("dsr_rule_set", ruleId, id ? "update" : "create", JSON.parse(JSON.stringify(f)));
    });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath("/settings/dsr");
  if (err) redirect(`/settings/dsr?${id ? `edit=${id}&` : "new=1&"}error=${enc(err)}`);
  redirect(`/settings/dsr?ok=${enc(id ? "Rule set updated" : "Rule set created")}`);
}

export async function deleteRuleSet(id: string) {
  await requireUser();
  const count = get<{ n: number }>("SELECT COUNT(*) AS n FROM dsr_rule_sets")?.n ?? 0;
  if (count <= 1) redirect(`/settings/dsr?error=${enc("You need at least one rule set.")}`);
  tx(() => {
    run("DELETE FROM dsr_rule_sets WHERE id = ?", id);
    if (!get("SELECT 1 AS x FROM dsr_rule_sets WHERE is_default = 1"))
      run("UPDATE dsr_rule_sets SET is_default = 1 WHERE id = (SELECT id FROM dsr_rule_sets ORDER BY created_at LIMIT 1)");
    audit("dsr_rule_set", id, "delete");
  });
  revalidatePath("/settings/dsr");
  redirect(`/settings/dsr?ok=${enc("Rule set deleted. Cases that used it now use the default rule set.")}`);
}
