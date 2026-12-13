"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { all, get, newId, run, tx } from "@/lib/db";
import { deleteDocumentFile } from "@/lib/documents";
import { deleteReportFile } from "@/lib/reports";
import { audit } from "@/lib/audit";
import { SAMPLE_SME_FACILITIES, SAMPLE_SME_PERIODS } from "@/engine/sample-sme";

const enc = encodeURIComponent;
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

/**
 * Inserts CLEARLY LABELLED synthetic Malaysian test data (is_synthetic = 1, names prefixed [SAMPLE]).
 * None of this is real customer information.
 */
export async function loadSampleData() {
  await requireUser();
  let err: string | null = null;
  try {
    if ((get<{ n: number }>("SELECT COUNT(*) AS n FROM customers WHERE is_synthetic = 1")?.n ?? 0) > 0)
      throw new Error("Sample data is already loaded. Remove it first to reload.");
    const yymm = new Date().toISOString().slice(2, 7).replace("-", "");
    tx(() => {
      const pl = newId(), sme = newId(), co = newId(), c1 = newId(), c2 = newId();
      const insCustomer = `INSERT INTO customers (id, full_name, ic_number, phone, email, address, preferred_language, employer_name, job_title,
        employment_type, employment_start, notes, is_synthetic) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`;
      run(insCustomer, pl, "[SAMPLE] Tan Mei Ling", "SAMPLE-900101-00-0001", "+60 12-000 0001", "sample.meiling@example.com",
        "Synthetic address, Petaling Jaya, Selangor", "zh", "Sample Logistics Sdn Bhd", "Senior Executive, Operations",
        "salaried", "2019-03-01", "SYNTHETIC TEST CUSTOMER: not a real person.");
      run(insCustomer, sme, "[SAMPLE] Lim Wei Jie", "SAMPLE-820515-00-0002", "+60 16-000 0002", "sample.weijie@example.com",
        "Synthetic address, Johor Bahru, Johor", "en", "[SAMPLE] Harimau Trading Sdn Bhd", "Managing Director",
        "business_owner", "2015-07-01", "SYNTHETIC TEST CUSTOMER: not a real person.");
      run(`INSERT INTO companies (id, customer_id, company_name, ssm_reg_no, entity_type, industry, date_incorporated, paid_up_capital,
        customer_role, address, is_synthetic) VALUES (?,?,?,?,?,?,?,?,?,?,1)`,
        co, sme, "[SAMPLE] Harimau Trading Sdn Bhd", "SAMPLE-201501000002", "sdn_bhd", "Wholesale trading: building materials",
        "2015-07-01", 500000, "Director, 70% shareholder", "Synthetic industrial park, Johor Bahru");
      const insCase = `INSERT INTO cases (id, customer_id, company_id, case_type, status, reference_code, requested_amount, tenure_months,
        rate_percent, rate_method, purpose, bank_name, next_follow_up, notes, is_synthetic) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`;
      run(insCase, c1, pl, null, "personal_loan", "under_analysis", `PL-${yymm}-SMP1`, 50000, 60, 6.5, "flat",
        "Home renovation", "Sample Bank A", day(2), "SYNTHETIC TEST CASE");
      run(insCase, c2, sme, co, "sme_financing", "collecting_docs", `SME-${yymm}-SMP2`, 800000, 84, 7.25, "reducing",
        "Working capital and warehouse expansion", "Sample Bank B", day(-1), "SYNTHETIC TEST CASE");
      // Synthetic income & commitments for the Personal Loan case (hand-checked in tests/dsr.test.ts)
      const inc = "INSERT INTO incomes (id, case_id, income_type, description, gross_monthly, net_monthly) VALUES (?,?,?,?,?,?)";
      run(inc, newId(), c1, "basic_salary", "SAMPLE payslip average", 6000, 4950);
      run(inc, newId(), c1, "fixed_allowance", "SAMPLE travel allowance", 500, 500);
      run(inc, newId(), c1, "commission", "SAMPLE 6-month commission average", 1200, 1000);
      const com = `INSERT INTO commitments (id, case_id, commitment_type, lender, monthly_instalment, outstanding_balance, credit_limit, to_be_settled)
        VALUES (?,?,?,?,?,?,?,?)`;
      run(com, newId(), c1, "housing", "Sample Bank X", 1450, 320000, null, 0);
      run(com, newId(), c1, "car", "Sample Bank Y", 780, 41000, null, 0);
      run(com, newId(), c1, "credit_card", "Sample Bank Z", null, 8000, 15000, 0);
      run(com, newId(), c1, "personal", "Sample Credit Co", 520, 9500, null, 1);
      // Synthetic financial statements & company facilities for the SME case (hand-checked in tests/sme.test.ts)
      for (const p of SAMPLE_SME_PERIODS)
        run("INSERT INTO financial_statements (id, case_id, company_id, period_end, period_months, audited, data) VALUES (?,?,?,?,?,?,?)",
          newId(), c2, co, p.period_end, p.period_months, p.audited, JSON.stringify(p.data));
      for (const f of SAMPLE_SME_FACILITIES)
        run(`INSERT INTO commitments (id, case_id, party, commitment_type, lender, monthly_instalment, outstanding_balance, to_be_settled)
          VALUES (?,?, 'company', ?,?,?,?, 0)`, newId(), c2, f.commitment_type, f.lender, f.monthly_instalment, f.outstanding_balance);
      // Synthetic CCRIS report for the Personal Loan case (one 1-month arrears on the car loan; card instalment not shown)
      const cr = newId();
      run(`INSERT INTO credit_reports (id, case_id, bureau, subject, report_date, score, bankruptcy, legal_cases, dishonoured_cheques, enquiries_12m, notes, confirmed)
        VALUES (?,?, 'ccris', 'individual', ?, NULL, 0, 0, 0, 2, 'SYNTHETIC TEST REPORT', 1)`, cr, c1, day(-10));
      const fac = `INSERT INTO credit_facilities (id, credit_report_id, lender, facility_type, limit_amount, outstanding, instalment, conduct_12m, max_arrears_months)
        VALUES (?,?,?,?,?,?,?,?,?)`;
      run(fac, newId(), cr, "Sample Bank X", "housing", 350000, 320000, 1450, "000000000000", 0);
      run(fac, newId(), cr, "Sample Bank Y", "hire_purchase", 60000, 41000, 780, "000010000000", 1);
      run(fac, newId(), cr, "Sample Bank Z", "credit_card", 15000, 8000, null, "000000000000", 0);
      run(fac, newId(), cr, "Sample Credit Co", "personal", 20000, 9500, 520, "000000000000", 0);
      const hist = "INSERT INTO case_status_history (id, case_id, from_status, to_status, note) VALUES (?, ?, NULL, ?, 'Synthetic sample loaded')";
      run(hist, newId(), c1, "under_analysis");
      run(hist, newId(), c2, "collecting_docs");
      audit("sample_data", null, "load");
    });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath("/");
  redirect(`/?${err ? `error=${enc(err)}` : `ok=${enc("Synthetic sample data loaded (clearly labelled [SAMPLE]).")}`}`);
}

export async function removeSampleData() {
  await requireUser();
  const files = all<{ storage_path: string }>("SELECT d.storage_path FROM documents d JOIN customers c ON c.id = d.customer_id WHERE c.is_synthetic = 1");
  const pdfs = all<{ pdf_path: string | null }>(
    "SELECT rv.pdf_path FROM report_versions rv JOIN cases k ON k.id = rv.case_id JOIN customers c ON c.id = k.customer_id WHERE c.is_synthetic = 1");
  const res = run("DELETE FROM customers WHERE is_synthetic = 1");
  files.forEach((f) => deleteDocumentFile(f.storage_path));
  pdfs.forEach((p) => deleteReportFile(p.pdf_path));
  audit("sample_data", null, "remove", { customers: Number(res.changes) });
  revalidatePath("/");
  redirect(`/?ok=${enc("All synthetic sample data removed. Your real records were not touched.")}`);
}
