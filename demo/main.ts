/**
 * Public showcase of Chloe Finance Workstation (GitHub Pages).
 * Runs the SAME tested calculation engine as the real app (src/engine), in the browser, on SYNTHETIC sample data only.
 * Nothing is saved or sent anywhere: no server, no storage, no network requests.
 */
import { computeDsr, COMMITMENT_LABEL, COMMITMENT_LABEL_ZH, INCOME_LABEL, INCOME_LABEL_ZH, type CommitmentLine, type DsrRules, type Flag, type IncomeLine } from "../src/engine/dsr";
import { amortisationSchedule, loanSummary, monthlyInstalment, principalFromInstalment, validateLoan, type LoanInput, type RateMethod } from "../src/engine/loan";
import { analyseSme, THRESHOLDS } from "../src/engine/sme";
import { SAMPLE_SME_FACILITIES, SAMPLE_SME_PERIODS } from "../src/engine/sample-sme";
import { analyseCredit, BAND_LABEL, FACILITY_TYPES, type FacilityInput } from "../src/engine/credit";
import { buildMessage, DOC_ITEMS, forbiddenHits, PURPOSES, type MsgLang, type Purpose } from "../src/engine/messages";
import { fRM, T } from "../src/engine/report";

type Lang = "en" | "zh";
let lang: Lang = (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
let tab = "sim";

const L = (en: string, zh: string) => (lang === "zh" ? zh : en);
const t = (k: keyof typeof T) => T[k][lang === "zh" ? 1 : 0];
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pct = (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}%`);
const x = (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}×`);
const $ = <E extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as E;
const num = (s: string): number | null => {
  const c = s.replace(/rm|,|\s/gi, "");
  if (c === "") return null;
  const n = Number(c);
  return Number.isFinite(n) ? n : NaN;
};
const flagList = (flags: Flag[]) =>
  flags.length
    ? `<ul class="flags">${flags.map((f) => `<li class="${f.level}">${esc(lang === "zh" && f.zh ? f.zh : f.message)}</li>`).join("")}</ul>`
    : `<p class="note">${esc(t("none_points"))}</p>`;
const metric = (label: string, value: string, cls = "") => `<div class="metric ${cls}"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;

// ---------- synthetic sample data (same as the app's "Load sample data") ----------
const SAMPLE_RULES: DsrRules = {
  name: "Starting default (please edit)", income_basis: "net",
  thresholds: [{ max_income: 3000, limit_pct: 60 }, { max_income: null, limit_pct: 70 }],
  credit_card_pct_of_balance: 5, variable_income_recognition_pct: 100, rental_income_recognition_pct: 100,
  business_income_recognition_pct: 100, include_new_instalment: true, min_disposable_income: null,
};
const PL = { name: "[SAMPLE] Tan Mei Ling", ref: "PL-SMP1", amount: 50000, tenure: 60, rate: 6.5, method: "flat" as RateMethod, bank: "Sample Bank A" };
const incomes: IncomeLine[] = [
  { income_type: "basic_salary", description: "SAMPLE payslip average", gross_monthly: 6000, net_monthly: 4950 },
  { income_type: "fixed_allowance", description: "SAMPLE travel allowance", gross_monthly: 500, net_monthly: 500 },
  { income_type: "commission", description: "SAMPLE 6-month commission average", gross_monthly: 1200, net_monthly: 1000 },
];
const commitments: CommitmentLine[] = [
  { commitment_type: "housing", lender: "Sample Bank X", monthly_instalment: 1450, outstanding_balance: 320000, to_be_settled: false },
  { commitment_type: "car", lender: "Sample Bank Y", monthly_instalment: 780, outstanding_balance: 41000, to_be_settled: false },
  { commitment_type: "credit_card", lender: "Sample Bank Z", monthly_instalment: null, outstanding_balance: 8000, to_be_settled: false },
  { commitment_type: "personal", lender: "Sample Credit Co", monthly_instalment: 520, outstanding_balance: 9500, to_be_settled: true },
];
const SME = { name: "[SAMPLE] Harimau Trading Sdn Bhd", ref: "SME-SMP2", amount: 800000, tenure: 84, rate: 7.25, method: "reducing" as RateMethod };
const CREDIT_FACILITIES: FacilityInput[] = [
  { lender: "Sample Bank X", facility_type: "housing", limit_amount: 350000, outstanding: 320000, instalment: 1450, conduct_12m: "000000000000", special_attention: false, legal_action: false, restructured: false },
  { lender: "Sample Bank Y", facility_type: "hire_purchase", limit_amount: 60000, outstanding: 41000, instalment: 780, conduct_12m: "000010000000", special_attention: false, legal_action: false, restructured: false },
  { lender: "Sample Bank Z", facility_type: "credit_card", limit_amount: 15000, outstanding: 8000, instalment: null, conduct_12m: "000000000000", special_attention: false, legal_action: false, restructured: false },
  { lender: "Sample Credit Co", facility_type: "personal", limit_amount: 20000, outstanding: 9500, instalment: 520, conduct_12m: "000000000000", special_attention: false, legal_action: false, restructured: false },
];

// ---------- state for the interactive parts ----------
const sim: LoanInput = { principal: 50000, annualRatePct: 6.5, tenureMonths: 60, method: "flat" };
const msg = { purpose: "doc_request" as Purpose, lang: lang as MsgLang, docs: ["ic", "payslip", "bank_personal", "ctos_consent"] };

const TABS: { id: string; en: string; zh: string }[] = [
  { id: "sim", en: "Repayment simulator", zh: "还款模拟器" },
  { id: "dsr", en: "Personal loan DSR", zh: "个人贷款 DSR" },
  { id: "sme", en: "SME analysis", zh: "中小企业分析" },
  { id: "credit", en: "CTOS / CCRIS", zh: "CTOS／CCRIS" },
  { id: "msg", en: "WhatsApp drafts", zh: "WhatsApp 草稿" },
  { id: "about", en: "About", zh: "关于" },
];

function chrome() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  $("#banner").textContent = L(
    "DEMO · synthetic sample data only · nothing is saved or sent · indicative figures, not a bank decision",
    "演示版 · 仅含虚构样本数据 · 不储存、不发送任何资料 · 数字仅供参考，并非银行决定",
  );
  $("#subtitle").textContent = L("Workstation · public demo", "工作站 · 公开演示");
  document.querySelectorAll<HTMLButtonElement>(".lang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang));
  $("#tabs").innerHTML = TABS.map((x) => `<button type="button" role="tab" data-tab="${x.id}" class="${x.id === tab ? "on" : ""}" aria-selected="${x.id === tab}">${esc(L(x.en, x.zh))}</button>`).join("");
  $("#footer").innerHTML = `${esc(t("disclaimer1"))} ${esc(t("disclaimer2"))}`;
}

// ---------- 1. Repayment simulator ----------
function viewSim() {
  $("#main").innerHTML = `
    <h2>${esc(L("Repayment simulator", "还款模拟器"))}</h2>
    <p class="sub">${esc(L("Change any value: the instalment updates instantly using the same tested formulas as the app.", "修改任何数值，月供会用与系统相同的已测试公式即时更新。"))}</p>
    <div class="card"><div class="row">
      <label>${esc(L("Loan amount (RM)", "贷款金额（RM）"))}<input id="s-p" inputmode="decimal" value="${sim.principal}"></label>
      <label>${esc(L("Annual rate (%)", "年利率（%）"))}<input id="s-r" inputmode="decimal" value="${sim.annualRatePct}"></label>
      <label>${esc(L("Tenure (months)", "年限（月）"))}<input id="s-n" inputmode="numeric" value="${sim.tenureMonths}"></label>
      <label>${esc(L("Rate method", "计息方式"))}<span class="seg block">
        <button type="button" data-m="flat" class="${sim.method === "flat" ? "on" : ""}">${esc(L("Flat", "平息"))}</button>
        <button type="button" data-m="reducing" class="${sim.method === "reducing" ? "on" : ""}">${esc(L("Reducing", "递减"))}</button></span></label>
    </div></div>
    <div id="s-out"></div>`;
  const read = () => {
    sim.principal = num($<HTMLInputElement>("#s-p").value) ?? NaN;
    sim.annualRatePct = num($<HTMLInputElement>("#s-r").value) ?? NaN;
    sim.tenureMonths = num($<HTMLInputElement>("#s-n").value) ?? NaN;
    outSim();
  };
  ["#s-p", "#s-r", "#s-n"].forEach((s) => $(s).addEventListener("input", read));
  document.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) =>
    b.addEventListener("click", () => {
      sim.method = b.dataset.m as RateMethod;
      document.querySelectorAll(".seg button").forEach((o) => o.classList.toggle("on", o === b));
      outSim();
    }),
  );
  outSim();
}
function outSim() {
  const out = $("#s-out");
  const errs = validateLoan(sim);
  if (errs.length) {
    out.innerHTML = `<ul class="flags">${errs.map((e) => `<li class="error">${esc(e)}</li>`).join("")}</ul>`;
    return;
  }
  const s = loanSummary(sim);
  const other: LoanInput = { ...sim, method: sim.method === "flat" ? "reducing" : "flat" };
  const o = loanSummary(other);
  const rows = amortisationSchedule(sim);
  const show = rows.length > 14 ? [...rows.slice(0, 12), null, rows[rows.length - 1]] : rows;
  out.innerHTML = `
    <div class="grid">
      ${metric(t("instalment"), fRM(s.instalment))}
      ${metric(t("total_interest"), fRM(s.totalInterest))}
      ${metric(t("total_repay"), fRM(s.totalRepayment))}
      ${metric(t("eff_rate"), pct(s.effectiveAnnualRatePct))}
    </div>
    <div class="card mt"><b>${esc(t("compare_other"))} (${esc(t(other.method))})</b>
      <div class="note">${esc(t("instalment"))}: ${esc(fRM(o.instalment))} · ${esc(t("total_interest"))}: ${esc(fRM(o.totalInterest))}</div></div>
    <h3>${esc(L("Repayment schedule", "还款表"))}</h3>
    <div class="card table-wrap"><table><thead><tr><th>${esc(L("Month", "月份"))}</th><th class="n">${esc(L("Payment", "供款"))}</th><th class="n">${esc(L("Interest", "利息"))}</th><th class="n">${esc(L("Principal", "本金"))}</th><th class="n">${esc(L("Balance", "余额"))}</th></tr></thead><tbody>
      ${show.map((r) => (r === null ? `<tr><td colspan="5" class="note">…</td></tr>` : `<tr><td>${r.month}</td><td class="n">${fRM(r.payment)}</td><td class="n">${fRM(r.interest)}</td><td class="n">${fRM(r.principal)}</td><td class="n">${fRM(r.balance)}</td></tr>`)).join("")}
    </tbody></table></div>`;
}

// ---------- 2. Personal loan DSR ----------
function viewDsr() {
  const incRows = incomes.map((l, i) => `<tr><td>${esc(lang === "zh" ? INCOME_LABEL_ZH[l.income_type] : INCOME_LABEL[l.income_type])}<div class="note">${esc(l.description)}</div></td>
      <td class="n"><input data-inc="${i}" data-k="gross_monthly" inputmode="decimal" value="${l.gross_monthly ?? ""}"></td>
      <td class="n"><input data-inc="${i}" data-k="net_monthly" inputmode="decimal" value="${l.net_monthly ?? ""}"></td></tr>`).join("");
  const comRows = commitments.map((c, i) => `<tr><td>${esc(lang === "zh" ? COMMITMENT_LABEL_ZH[c.commitment_type] : COMMITMENT_LABEL[c.commitment_type])}<div class="note">${esc(c.lender)}</div></td>
      <td class="n"><input data-com="${i}" data-k="monthly_instalment" inputmode="decimal" value="${c.monthly_instalment ?? ""}" placeholder="${esc(L("not shown", "未显示"))}"></td>
      <td class="n"><input data-com="${i}" data-k="outstanding_balance" inputmode="decimal" value="${c.outstanding_balance ?? ""}"></td>
      <td><label class="inline"><input type="checkbox" data-com="${i}" data-k="to_be_settled" ${c.to_be_settled ? "checked" : ""}>${esc(L("settle", "清还"))}</label></td></tr>`).join("");
  $("#main").innerHTML = `
    <h2>${esc(PL.name)}</h2>
    <p class="sub">${esc(t("personal_loan"))} · ${esc(PL.ref)} · ${esc(fRM(PL.amount))} · ${PL.tenure} ${esc(t("months"))} · ${PL.rate}% ${esc(t(PL.method))} · ${esc(PL.bank)}</p>
    <div id="d-out"></div>
    <h3>${esc(L("Income (monthly, RM): try changing a figure or clearing one", "收入（每月，RM）：试试修改或清空某个数字"))}</h3>
    <div class="card table-wrap"><table><thead><tr><th>${esc(t("income_item"))}</th><th class="n">${esc(L("Gross", "毛收入"))}</th><th class="n">${esc(L("Net", "净收入"))}</th></tr></thead><tbody>${incRows}</tbody></table></div>
    <h3>${esc(L("Existing commitments (monthly, RM)", "现有承担（每月，RM）"))}</h3>
    <div class="card table-wrap"><table><thead><tr><th>${esc(t("commit_item"))}</th><th class="n">${esc(L("Instalment", "月供"))}</th><th class="n">${esc(t("outstanding"))}</th><th></th></tr></thead><tbody>${comRows}</tbody></table>
    <p class="note">${esc(L("Bank DSR method in this demo: “Starting default”, net income, 60% limit below RM3,000 and 70% from RM3,000; credit cards counted at 5% of the balance. Every bank differs; the real app lets you set each bank's method.", "本演示采用的 DSR 方法：“起始默认”，按净收入，RM3,000 以下上限 60%，RM3,000 及以上 70%；信用卡按余额的 5% 计算。各银行方法不同，正式系统可为每家银行设定。"))}</p></div>`;
  $("#main").addEventListener("input", onDsrInput);
  outDsr();
}
function onDsrInput(e: Event) {
  const el = e.target as HTMLInputElement;
  const k = el.dataset.k;
  if (!k) return;
  if (el.dataset.inc !== undefined) {
    const v = num(el.value);
    (incomes[Number(el.dataset.inc)] as unknown as Record<string, number | null>)[k] = v === null || Number.isNaN(v) ? null : v;
  } else if (el.dataset.com !== undefined) {
    const c = commitments[Number(el.dataset.com)] as unknown as Record<string, unknown>;
    if (k === "to_be_settled") c[k] = el.checked;
    else { const v = num(el.value); c[k] = v === null || Number.isNaN(v) ? null : v; }
  }
  outDsr();
}
function outDsr() {
  const inst = monthlyInstalment({ principal: PL.amount, annualRatePct: PL.rate, tenureMonths: PL.tenure, method: PL.method });
  const r = computeDsr({ incomes, commitments, newInstalment: inst, rules: SAMPLE_RULES });
  const maxFin = r.maxNewInstalment === null ? null : principalFromInstalment(r.maxNewInstalment, PL.rate, PL.tenure, PL.method);
  const okCls = r.withinLimit === null ? "" : r.withinLimit ? "good" : "bad";
  $("#d-out").innerHTML = `
    <div class="grid">
      ${metric(t("rec_income"), fRM(r.recognisedIncome))}
      ${metric(t("existing"), fRM(r.existingCommitments))}
      ${metric(t("new_inst"), fRM(r.newInstalment))}
      ${metric(t("dsr_before"), pct(r.dsrBeforePct))}
      ${metric(`${t("dsr_after")} (${t("limit")} ${r.limitPct ?? "—"}%)`, `${pct(r.dsrAfterPct)}${r.withinLimit === null ? "" : r.withinLimit ? ` · ${t("within")}` : ` · ${t("exceeds")}`}`, okCls)}
      ${metric(t("max_inst"), fRM(r.maxNewInstalment))}
      ${metric(t("max_fin"), fRM(maxFin))}
      ${metric(t("disposable"), fRM(r.disposableIncome), r.disposableIncome !== null && r.disposableIncome < 0 ? "bad" : "")}
    </div>
    <h3>${esc(t("s_points"))}</h3>${flagList(r.flags)}`;
}

// ---------- 3. SME ----------
function viewSme() {
  const proposed = monthlyInstalment({ principal: SME.amount, annualRatePct: SME.rate, tenureMonths: SME.tenure, method: SME.method });
  const existing = SAMPLE_SME_FACILITIES.reduce((s, f) => s + f.monthly_instalment, 0);
  const r = analyseSme(SAMPLE_SME_PERIODS, { existingMonthlyInstalments: existing, proposedMonthlyInstalment: proposed });
  const keys = ["gross_margin", "net_margin", "current_ratio", "gearing", "interest_cover", "debtor_days", "revenue_growth"] as const;
  const cell = (pi: number, key: string) => {
    const rr = r.periods[pi].ratios.find((q) => q.key === key);
    if (!rr || rr.value === null) return `<td class="n note">—</td>`;
    const v = rr.unit === "pct" ? pct(rr.value) : rr.unit === "x" ? x(rr.value) : rr.unit === "days" ? String(Math.round(rr.value)) : fRM(rr.value);
    return `<td class="n">${esc(v)}${rr.status ? ` <span class="pill ${rr.status}">${esc(rr.status === "good" ? L("ok", "良好") : rr.status === "watch" ? L("watch", "留意") : L("concern", "关注"))}</span>` : ""}</td>`;
  };
  const latest = r.latest!;
  $("#main").innerHTML = `
    <h2>${esc(SME.name)}</h2>
    <p class="sub">${esc(t("sme_financing"))} · ${esc(SME.ref)} · ${esc(fRM(SME.amount))} · ${SME.tenure} ${esc(t("months"))} · ${SME.rate}% ${esc(t(SME.method))}</p>
    <div class="grid">
      ${metric(`${t("revenue")} (${latest.period_end.slice(0, 4)})`, fRM(latest.values.revenue ?? null))}
      ${metric(t("net_profit"), fRM(latest.values.net_profit ?? null))}
      ${metric(t("ebitda"), fRM(r.dscr.ebitda))}
      ${metric(t("ocf"), fRM(latest.values.operating_cash_flow ?? null), (latest.values.operating_cash_flow ?? 0) < 0 ? "bad" : "")}
      ${metric(t("dscr_existing"), x(r.dscr.dscrExisting))}
      ${metric(t("dscr_after"), x(r.dscr.dscrAfter), r.dscr.dscrAfter !== null && r.dscr.dscrAfter < THRESHOLDS.dscr_min ? "bad" : "good")}
      ${metric(t("annual_debt"), fRM((r.dscr.existingAnnualDebtService ?? 0) + (r.dscr.proposedAnnualDebtService ?? 0)))}
      ${metric(t("instalment"), fRM(proposed))}
    </div>
    <h3>${esc(L("Key ratios", "主要比率"))}</h3>
    <div class="card table-wrap"><table><thead><tr><th>${esc(t("item"))}</th>${r.periods.map((p) => `<th class="n">${esc(t("fy"))} ${esc(p.period_end.slice(0, 4))}</th>`).join("")}</tr></thead>
      <tbody>${keys.map((k) => `<tr><td>${esc(t(k))}</td>${r.periods.map((_, i) => cell(i, k)).join("")}</tr>`).join("")}</tbody></table>
      <p class="note">${esc(L(`Rules of thumb, not any bank's policy: current ratio ≥ ${THRESHOLDS.current_ratio_min}×, gearing ≤ ${THRESHOLDS.gearing_max}×, interest cover ≥ ${THRESHOLDS.interest_cover_min}×, DSCR ≥ ${THRESHOLDS.dscr_min}×, debtor days ≤ ${THRESHOLDS.debtor_days_max}.`, `常用经验值，并非任何银行政策：流动比率 ≥ ${THRESHOLDS.current_ratio_min} 倍，负债比率 ≤ ${THRESHOLDS.gearing_max} 倍，利息覆盖率 ≥ ${THRESHOLDS.interest_cover_min} 倍，DSCR ≥ ${THRESHOLDS.dscr_min} 倍，应收账款天数 ≤ ${THRESHOLDS.debtor_days_max}。`))}</p></div>
    <h3>${esc(t("s_points"))}</h3>${flagList(r.flags)}`;
}

// ---------- 4. Credit ----------
function viewCredit() {
  const r = analyseCredit({ bureau: "ccris", subject: "individual", report_date: null, score: null, bankruptcy: false, legal_cases: 0, dishonoured_cheques: 0, enquiries_12m: 2, facilities: CREDIT_FACILITIES }, null);
  $("#main").innerHTML = `
    <h2>${esc(PL.name)} · CCRIS</h2>
    <p class="sub">${esc(L("Synthetic CCRIS report typed in by the consultant (the real app also reads uploaded reports for you to confirm).", "顾问输入的虚构 CCRIS 报告（正式系统也可读取上传的报告，由你确认后使用）。"))}</p>
    <div class="grid">
      ${metric(t("assessment"), BAND_LABEL[r.band][lang === "zh" ? "zh" : "en"], r.band === "clean" ? "good" : r.band === "watch" ? "" : "bad")}
      ${metric(t("facilities"), String(r.totals.count))}
      ${metric(t("total_limit"), fRM(r.totals.limit))}
      ${metric(t("outstanding"), fRM(r.totals.outstanding))}
      ${metric(t("worst_arrears"), r.worstArrears === null ? "—" : `${r.worstArrears} ${t("month_one")}`)}
      ${metric(t("usage"), pct(r.revolvingUtilisationPct))}
    </div>
    <h3>${esc(t("facilities"))}</h3>
    <div class="card table-wrap"><table><thead><tr><th>${esc(t("facility"))}</th><th class="n">${esc(t("outstanding"))}</th><th class="n">${esc(t("instalment"))}</th><th>${esc(t("conduct"))}</th></tr></thead><tbody>
      ${r.facilities.map((f) => `<tr><td>${esc(FACILITY_TYPES[f.facility_type][lang === "zh" ? "zh" : "en"])}<div class="note">${esc(f.lender)}</div></td><td class="n">${fRM(f.outstanding)}</td><td class="n">${fRM(f.instalment)}</td><td class="conduct">${esc(f.conduct_12m)}</td></tr>`).join("")}
    </tbody></table></div>
    <h3>${esc(t("s_points"))}</h3>${flagList(r.flags)}`;
}

// ---------- 5. WhatsApp drafts ----------
function viewMsg() {
  const purposes = Object.entries(PURPOSES) as [Purpose, (typeof PURPOSES)[Purpose]][];
  const docs = Object.entries(DOC_ITEMS).filter(([, d]) => !d.sme);
  $("#main").innerHTML = `
    <h2>${esc(L("WhatsApp follow-up drafts", "WhatsApp 跟进草稿"))}</h2>
    <p class="sub">${esc(L("Drafts are for the consultant to check, edit and send themselves. The app never sends messages and never promises approval.", "草稿由顾问检查、修改后自行发送。系统不会自动发送讯息，也绝不承诺批核。"))}</p>
    <div class="card"><div class="row">
      <label>${esc(L("Message for", "讯息用途"))}<select id="m-p">${purposes.map(([k, p]) => `<option value="${k}" ${k === msg.purpose ? "selected" : ""}>${esc(lang === "zh" ? p.zh : p.en)}</option>`).join("")}</select></label>
      <label>${esc(L("Language", "语言"))}<select id="m-l"><option value="en" ${msg.lang === "en" ? "selected" : ""}>English</option><option value="zh" ${msg.lang === "zh" ? "selected" : ""}>中文</option></select></label>
    </div>
    <div id="m-docs" class="checks">${docs.map(([k, d]) => `<label><input type="checkbox" value="${k}" ${msg.docs.includes(k) ? "checked" : ""}>${esc(lang === "zh" ? d.zh : d.en)}</label>`).join("")}</div></div>
    <div id="m-out"></div>`;
  $("#m-p").addEventListener("change", (e) => { msg.purpose = (e.target as HTMLSelectElement).value as Purpose; outMsg(); });
  $("#m-l").addEventListener("change", (e) => { msg.lang = (e.target as HTMLSelectElement).value as MsgLang; outMsg(); });
  $("#m-docs").addEventListener("change", () => {
    msg.docs = [...document.querySelectorAll<HTMLInputElement>("#m-docs input:checked")].map((i) => i.value);
    outMsg();
  });
  outMsg();
}
function outMsg() {
  $("#m-docs").style.display = msg.purpose === "doc_request" ? "" : "none";
  const instalment = monthlyInstalment({ principal: PL.amount, annualRatePct: PL.rate, tenureMonths: PL.tenure, method: PL.method });
  const d = buildMessage(msg.purpose, msg.lang, {
    customerName: PL.name, senderName: "Chloe (demo)", caseRef: PL.ref, caseType: "personal_loan", status: "under_analysis",
    bank: PL.bank, amount: PL.amount, tenureMonths: PL.tenure, ratePct: PL.rate, method: PL.method, instalment, docs: msg.docs,
    appointment: msg.purpose === "appointment" ? { date: null, time: null, place: null } : null,
  });
  if (d.blocked) {
    $("#m-out").innerHTML = `<ul class="flags"><li class="warning">${esc(d.blocked)}</li></ul>`;
    return;
  }
  $("#m-out").innerHTML = `
    ${d.missing.length ? `<ul class="flags"><li class="warning">${esc(L("Still to fill in before sending: ", "发送前仍需填写："))}${esc(d.missing.join(", "))}</li></ul>` : ""}
    <div class="card"><textarea id="m-text" aria-label="Draft">${esc(d.body)}</textarea>
    <div id="m-check" class="note"></div>
    <p><button type="button" class="btn" id="m-copy">${esc(L("Copy text", "复制文字"))}</button></p></div>`;
  const check = () => {
    const hits = forbiddenHits($<HTMLTextAreaElement>("#m-text").value);
    $("#m-check").innerHTML = hits.length
      ? `<ul class="flags"><li class="error">${esc(L("This wording promises approval and would be refused by the app.", "这段文字承诺批核，系统会拒绝保存。"))}</li></ul>`
      : esc(L("Tip: try typing “guaranteed approval” to see the safety check.", "提示：试试输入「保证批」看看安全检查。"));
  };
  $("#m-text").addEventListener("input", check);
  check();
  $("#m-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($<HTMLTextAreaElement>("#m-text").value); $("#m-copy").textContent = L("Copied", "已复制"); }
    catch { $<HTMLTextAreaElement>("#m-text").select(); }
  });
}

// ---------- 6. About ----------
function viewAbout() {
  const items = lang === "zh"
    ? ["客户、公司与案件管理（含状态记录和跟进提醒）", "个人贷款 DSR：可为每家银行设定方法、收入认可比例、信用卡计算方式", "还款模拟器：平息与递减利率、还款表、实际年利率", "中小企业财务分析：比率、DSCR、趋势及红旗提示", "文件上传与本地 OCR 读取，资料须由顾问确认后才会使用", "CTOS／CCRIS 报告分析", "中英文或双语 PDF 报告", "WhatsApp 跟进草稿（中英文，绝不自动发送）", "加密备份与还原；所有资料只存在顾问自己的电脑"]
    : ["Customers, companies and cases, with status history and follow-up reminders", "Personal loan DSR with a configurable method per bank (income recognition, credit-card rule, tiers)", "Repayment simulator: flat and reducing rates, schedule, effective rate", "SME financial analysis: ratios, DSCR, trends and red flags", "Document upload with local OCR; extracted figures are used only after the consultant confirms them", "CTOS / CCRIS report analysis", "PDF reports in English, 中文 or both", "WhatsApp follow-up drafts in EN / 中文, never sent automatically", "Encrypted backup and restore; all data stays on the consultant's own PC"];
  $("#main").innerHTML = `
    <h2>${esc(L("About this demo", "关于本演示"))}</h2>
    <div class="card"><p>${esc(L("Chloe Finance Workstation is a private, local tool for analysing Malaysian personal loan and SME financing cases. This public page shows its calculation engine running on synthetic sample customers. The real app runs only on the consultant's own computer, behind a login, and keeps customer data there.", "Chloe Finance Workstation 是用于分析马来西亚个人贷款和中小企业融资案件的私人本地工具。本公开页面展示其计算引擎在虚构样本客户上的运作。正式系统只在顾问自己的电脑上运行，需要登录，客户资料也只存在那里。"))}</p>
    <ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
    <p class="note">${esc(L("Everything on this page is synthetic. Names marked [SAMPLE] are not real people or companies. Figures are indicative only; approval, amount, rate and tenure are decided by the bank.", "本页所有资料均为虚构，标有 [SAMPLE] 的名字并非真实人物或公司。数字仅供参考；批核、金额、利率和年限由银行决定。"))}</p></div>`;
}

const VIEWS: Record<string, () => void> = { sim: viewSim, dsr: viewDsr, sme: viewSme, credit: viewCredit, msg: viewMsg, about: viewAbout };
function render() {
  chrome();
  const main = $("#main");
  const fresh = main.cloneNode(false) as HTMLElement; // drop old listeners
  main.replaceWith(fresh);
  VIEWS[tab]();
}

document.querySelector(".lang")!.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  lang = b.dataset.lang as Lang;
  msg.lang = lang;
  render();
});
document.getElementById("tabs")!.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-tab]");
  if (!b) return;
  tab = b.dataset.tab!;
  history.replaceState(null, "", `#${tab}`);
  render();
});
const fromHash = location.hash.slice(1);
if (fromHash in VIEWS) tab = fromHash;
window.addEventListener("hashchange", () => {
  const h = location.hash.slice(1);
  if (h in VIEWS && h !== tab) { tab = h; render(); }
});
render();
