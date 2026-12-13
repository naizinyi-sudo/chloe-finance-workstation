# Calculation formulas: Chloe Finance Workstation

All numbers come from the deterministic engine in `src/engine/` (no AI). Every formula below is covered by
automated tests in `tests/` (run `npm test`). Engine version: **1.0.0**. It is stored with every saved analysis.

## Rounding
- Money is rounded to the sen (2 decimals), half away from zero.
- Percentages are shown to 2 decimals.
- "Maximum financing" is rounded **down**, so its instalment never exceeds the limit.

## Loan repayment (`src/engine/loan.ts`)
P = principal (RM), r = annual rate (decimal), n = tenure (months)

| Method | Monthly instalment | Total interest |
|---|---|---|
| **Flat rate** | (P + P × r × n/12) ÷ n | P × r × n/12 |
| **Reducing balance** | P × i ÷ (1 − (1+i)^−n), with i = r/12 (if i = 0: P ÷ n) | Σ payments − P |

- **Effective rate of a flat loan:** the reducing-balance rate that gives the same instalment (solved numerically).
- **Schedule:** reducing balance uses interest = balance × i each month. Flat rate spreads the fixed interest evenly.
  The final month absorbs rounding, so the balance ends at exactly RM 0.00.
  Early-settlement rebates (Rule of 78) are not modelled.
- **Maximum financing for a given instalment M:** flat P = M × n ÷ (1 + r × n/12); reducing P = M × (1 − (1+i)^−n) ÷ i.

## DSR (`src/engine/dsr.ts`)
| Item | Formula |
|---|---|
| Recognised income | Σ (each income line on the rule set's basis, net or gross) × recognition % |
| Recognition % | Variable / overtime / commission → rule's variable %; rental → rental %; business → business %; all others 100% |
| Counted commitment | Monthly instalment. Credit cards: outstanding × card % if the rule sets one, otherwise the entered monthly payment |
| Excluded | Commitments marked "settle with new loan" |
| DSR before | existing commitments ÷ recognised income × 100 |
| DSR after | (existing + new instalment) ÷ recognised income × 100 |
| DSR limit | First tier where recognised income is **strictly below** the tier's income level; otherwise the top tier |
| Max new instalment | limit% × recognised income − existing commitments (never below 0) |
| Disposable income | recognised **net** income − existing commitments − new instalment |

### Missing data rule
A blank value is **never treated as zero**. The line is excluded, a red "Missing / invalid" flag names it, and the
result is labelled **Provisional** until you complete it.

## Worked example (synthetic [SAMPLE] Tan Mei Ling, starting default rule set)
| | RM |
|---|---|
| Net income: 4,950 + 500 + 1,000 | 6,450.00 |
| Commitments: housing 1,450 + car 780 + card 8,000 × 5% (personal loan 520 settled, excluded) | 2,630.00 |
| New loan: 50,000 @ 6.5% flat, 60 months: (50,000 + 16,250) ÷ 60 | 1,104.17 |
| DSR before: 2,630 ÷ 6,450 | 40.78% |
| DSR after: 3,734.17 ÷ 6,450 | 57.89% (limit 70%, within) |
| Max new instalment: 70% × 6,450 − 2,630 | 1,885.00 |
| Max financing at 6.5% flat, 60 months: 1,885 × 60 ÷ 1.325 | 85,358.49 |
| Disposable income: 6,450 − 3,734.17 | 2,715.83 |

These exact values are asserted in `tests/dsr.test.ts` and `tests/loan.test.ts`, and were confirmed on screen in the app.

## SME analysis (`src/engine/sme.ts`)
Amounts are full RM. **A blank item is never zero.** Any ratio that needs it shows "—", and hovering shows which items are missing.
A blank total is derived from its parts (for example total assets = current + non-current), shown in italics.
Periods other than 12 months: P&L and cash-flow items are annualised (× 12 ÷ months) for return, days and growth ratios.

| Ratio | Formula |
|---|---|
| Gross / net / EBITDA margin | gross profit, net profit or EBITDA ÷ revenue |
| EBITDA | profit before tax + finance cost + depreciation |
| ROA / ROE | net profit ÷ total assets / total equity (ROE "not meaningful" if equity ≤ 0) |
| Current / quick / cash ratio | current assets (− inventory) or cash ÷ current liabilities |
| Debtor / inventory / creditor days | receivables × 365 ÷ revenue; inventory or payables × 365 ÷ cost of sales |
| Cash conversion cycle | debtor days + inventory days − creditor days |
| Gearing | (short-term + long-term borrowings) ÷ equity |
| Interest cover | (profit before tax + finance cost) ÷ finance cost |
| Free cash flow | operating cash flow − capex |
| **DSCR** | EBITDA ÷ annual debt service (12 × company facility instalments [+ new financing instalment]) |

**Consistency checks:** the app raises a flag when a total and its parts differ by more than RM 10 (gross profit, net profit, total assets,
total liabilities, assets = liabilities + equity).

**Red-flag thresholds** are common lender rules of thumb, not any bank's policy: current ratio < 1.0, gearing > 2.0×, interest cover < 1.5×,
DSCR < 1.25× (and < 1.0×), debtor days > 90, revenue down ≥ 10%, negative operating cash flow (especially while profitable),
net loss, negative equity, and latest accounts older than 18 months.

### Worked example: [SAMPLE] Harimau Trading, FY2025 (synthetic)
EBITDA = 155,000 + 70,000 + 95,000 = **RM 320,000**. Existing facilities 6,500 + 2,800 = RM 9,300/month = **RM 111,600/yr** → DSCR **2.87×**.
New RM 800,000 at 7.25% reducing over 84 months = RM 12,172.15/month = RM 146,065.80/yr → DSCR after = 320,000 ÷ 257,665.80 = **1.24×**
(just below 1.25×, flagged). Current ratio 2,100,000 ÷ 1,350,000 = 1.56×. Debtor days 1,180,000 × 365 ÷ 4,620,000 = 93 (flagged).
Gearing 1,150,000 ÷ 1,040,000 = 1.11×. All asserted in `tests/sme.test.ts`.

## Credit reports (`src/engine/credit.ts`)

**12-month conduct**: up to 12 characters, most recent month first; each digit = number of instalments in arrears that month,
`-` = no data. Anything else is refused. Per facility: worst arrears (max), months in arrears (count > 0), current arrears (first month).
Utilisation = outstanding ÷ limit. **Card / OD usage** = total outstanding ÷ total limit over credit cards, overdrafts and trade lines.
Monthly instalment total = sum of entered instalments; an instalment-type facility (not card/OD/trade) with no instalment is an error.

**Indicative band**: the worst item wins. These are rules of thumb, *not* a bank decision.

| Band | Triggered by |
|---|---|
| Serious | bankruptcy; legal cases > 0; lender legal action; Special Attention Account; arrears ≥ 3 months in the last 12 |
| Concern | arrears of 2 months; currently in arrears; restructured / AKPK; balance above limit; dishonoured cheques; CTOS score < 600; card/OD usage ≥ 90% |
| Watch | 1 month late; card/OD usage ≥ 70%; ≥ 6 credit applications in 12 months |
| Clean | none of the above |

Bankruptcy, legal cases, and (for CTOS) the score left blank → "Not yet recorded" error, result **Provisional**; never assumed clean.
**Cross-check:** if report instalments exceed the individual commitments entered on the DSR tab by more than RM 50 → warning.

**Worked example** ([SAMPLE] Tan Mei Ling, synthetic CCRIS): limits 350,000 + 60,000 + 15,000 + 20,000 = RM 445,000; outstanding
320,000 + 41,000 + 8,000 + 9,500 = RM 378,500; instalments 1,450 + 780 + 520 = RM 2,750 (the card has none); card usage 8,000 ÷ 15,000 = 53.33%;
car loan conduct `000010000000` → worst arrears 1 month → band **Watch**. DSR tab commitments 1,450 + 780 + 520 = RM 2,750 → no gap.

## PDF reports (`src/engine/report.ts`, `src/lib/pdf-render.ts`)
Reports reuse the engine results above. Nothing is recalculated or estimated in the report; missing values print as "—".
"Indicative maximum financing" = the maximum affordable instalment converted to a principal at the case's own rate, tenure and method
(`principalFromInstalment`, same as the DSR tab). IC is masked to birth date + last 2 digits unless "show full IC" is ticked.