import type { PeriodInput } from "./sme";

/**
 * SYNTHETIC test statements for "[SAMPLE] Harimau Trading Sdn Bhd". Not a real company.
 * Used by the "Load sample data" button and by tests/sme.test.ts (hand-checked figures).
 */
export const SAMPLE_SME_PERIODS: PeriodInput[] = [
  {
    period_end: "2024-12-31",
    period_months: 12,
    audited: true,
    data: {
      revenue: 4200000, cost_of_sales: 3276000, gross_profit: 924000, other_income: 0, operating_expenses: 610000,
      depreciation: 85000, finance_cost: 64000, profit_before_tax: 165000, tax: 39600, net_profit: 125400,
      cash: 180000, trade_receivables: 820000, inventory: 640000, current_assets: 1700000, non_current_assets: 950000,
      total_assets: 2650000, trade_payables: 520000, short_term_borrowings: 300000, current_liabilities: 900000,
      long_term_borrowings: 650000, non_current_liabilities: 700000, total_liabilities: 1600000, total_equity: 1050000,
      operating_cash_flow: 210000, investing_cash_flow: -150000, financing_cash_flow: -40000, capex: 150000,
    },
  },
  {
    period_end: "2025-12-31",
    period_months: 12,
    audited: true,
    data: {
      revenue: 4620000, cost_of_sales: 3650000, gross_profit: 970000, other_income: 0, operating_expenses: 650000,
      depreciation: 95000, finance_cost: 70000, profit_before_tax: 155000, tax: 37200, net_profit: 117800,
      cash: 95000, trade_receivables: 1180000, inventory: 760000, current_assets: 2100000, non_current_assets: 1050000,
      total_assets: 3150000, trade_payables: 700000, short_term_borrowings: 450000, current_liabilities: 1350000,
      long_term_borrowings: 700000, non_current_liabilities: 760000, total_liabilities: 2110000, total_equity: 1040000,
      operating_cash_flow: -35000, investing_cash_flow: -195000, financing_cash_flow: 145000, capex: 195000,
    },
  },
];

/** Existing company facilities for the sample (monthly instalments). */
export const SAMPLE_SME_FACILITIES = [
  { commitment_type: "business", lender: "Sample Bank M (term loan)", monthly_instalment: 6500, outstanding_balance: 420000 },
  { commitment_type: "car", lender: "Sample Bank N (hire purchase, lorry)", monthly_instalment: 2800, outstanding_balance: 98000 },
] as const;
