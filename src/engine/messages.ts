/**
 * WhatsApp follow-up drafts in English and 中文 (pure, deterministic, no AI).
 * Rules:
 *  - Drafts are only ever shown to the consultant to edit, copy and send themselves. Nothing is sent automatically.
 *  - Never promise or imply approval. Figures are always called indicative / subject to the bank.
 *  - Missing information is never invented: a visible [placeholder] is inserted and listed in `missing`.
 */

export type MsgLang = "en" | "zh";
export type Purpose = "doc_request" | "follow_up" | "appointment" | "indicative" | "submitted" | "bank_approved" | "bank_declined";

export const PURPOSES: Record<Purpose, { en: string; zh: string; hint: string }> = {
  doc_request: { en: "Request documents", zh: "索取文件", hint: "Ask for the documents you tick below." },
  follow_up: { en: "General follow-up", zh: "一般跟进", hint: "Friendly check-in about the next step." },
  appointment: { en: "Appointment / call reminder", zh: "预约／通话提醒", hint: "Needs the date and time." },
  indicative: { en: "Indicative repayment", zh: "参考月供", hint: "Shares the indicative instalment. Needs amount, rate, tenure and method on the case." },
  submitted: { en: "Application submitted to bank", zh: "已提交银行", hint: "Only after you have actually submitted it." },
  bank_approved: { en: "Bank has approved", zh: "银行已批核", hint: "Only when the case status is “Approved by bank”." },
  bank_declined: { en: "Bank has declined", zh: "银行未批核", hint: "Only when the case status is “Rejected by bank”." },
};

export const DOC_ITEMS: Record<string, { en: string; zh: string; sme?: boolean }> = {
  ic: { en: "Copy of IC (front and back)", zh: "身份证正反面副本" },
  payslip: { en: "Latest 3 months' payslips", zh: "最近3个月的工资单" },
  ea: { en: "Latest EA form", zh: "最新的 EA 表格" },
  bank_personal: { en: "Latest 6 months' personal bank statements (salary account)", zh: "最近6个月的个人银行月结单（入薪户口）" },
  epf: { en: "Latest EPF statement", zh: "最新的公积金（EPF）结单" },
  ctos_consent: { en: "Signed CTOS / CCRIS consent form", zh: "已签署的 CTOS／CCRIS 查询同意书" },
  commitments: { en: "Latest statements for existing loans and credit cards", zh: "现有贷款及信用卡的最新结单" },
  ssm: { en: "SSM company profile (Form 9, 24, 49 or Section 14, 58, 78)", zh: "SSM 公司资料（Form 9、24、49 或 Section 14、58、78）", sme: true },
  fs: { en: "Audited financial statements for the last 2 years", zh: "最近2年的经审计财务报表", sme: true },
  mgmt: { en: "Latest management accounts (year to date)", zh: "最新的管理账目（年初至今）", sme: true },
  bank_company: { en: "Latest 6 months' company bank statements", zh: "最近6个月的公司银行月结单", sme: true },
  tax: { en: "Latest Form B / BE / C and tax assessment", zh: "最新的报税表（Form B／BE／C）及税务评估", sme: true },
};

export interface MsgContext {
  customerName: string;
  senderName: string | null;
  caseRef: string;
  caseType: "personal_loan" | "sme_financing";
  status: string;
  bank: string | null;
  amount: number | null;
  tenureMonths: number | null;
  ratePct: number | null;
  method: "flat" | "reducing" | null;
  instalment: number | null; // from the tested loan engine, never computed here
  docs: string[]; // keys of DOC_ITEMS
  appointment: { date: string | null; time: string | null; place: string | null } | null;
}

export interface Draft {
  body: string;
  missing: string[]; // human-readable list of placeholders still in the text
  blocked: string | null; // a reason this purpose cannot be used for this case (e.g. status not approved)
}

const rm = (v: number) => `RM ${v.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Words that must never appear in a draft (affirmative approval promises). Checked in tests and at runtime. */
export const FORBIDDEN = [/guarantee(d)? (approval|to be approved)/i, /sure (to )?(get )?approv/i, /confirm(ed)? approv(e|al)(?! by the bank)/i, /100% approv/i, /保证批/, /一定(会)?批/, /肯定(会)?批/];
export function forbiddenHits(text: string): string[] {
  const t = text.replace(/not guaranteed|no guarantee|is not a guarantee|不保证/gi, "");
  return FORBIDDEN.filter((re) => re.test(t)).map(String);
}

const fmtDate = (iso: string, lang: MsgLang) => {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  if (lang === "zh") return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（星期${"日一二三四五六"[d.getDay()]}）`;
  return d.toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};

export function buildMessage(purpose: Purpose, lang: MsgLang, c: MsgContext): Draft {
  const missing: string[] = [];
  /** value or a visible placeholder that is reported as missing */
  const v = (val: string | null | undefined, en: string, zh: string) => {
    if (val !== null && val !== undefined && String(val).trim() !== "") return String(val);
    missing.push(en);
    return lang === "en" ? `[${en}]` : `[${zh}]`;
  };
  const zh = lang === "zh";
  const name = v(c.customerName, "customer name", "客户姓名");
  const me = v(c.senderName, "your name", "您的名字");
  const hi = zh ? `${name} 您好，` : `Hi ${name},`;
  const sign = zh ? `\n\n${me}` : `\n\nThank you.\n${me}`;
  const product = zh ? (c.caseType === "sme_financing" ? "公司融资" : "个人贷款") : c.caseType === "sme_financing" ? "business financing" : "personal loan";
  const lines: string[] = [hi, ""];
  let blocked: string | null = null;

  switch (purpose) {
    case "doc_request": {
      const items = c.docs.filter((k) => k in DOC_ITEMS);
      if (!items.length) missing.push("documents to request (tick at least one)");
      lines.push(zh ? `为了跟进您的${product}申请，麻烦您提供以下文件：` : `To proceed with your ${product} application, could you please send me the following:`);
      items.forEach((k, i) => lines.push(`${i + 1}. ${DOC_ITEMS[k][lang]}`));
      if (!items.length) lines.push(zh ? "1. [请选择文件]" : "1. [choose documents]");
      lines.push("", zh ? "清晰的照片或 PDF 都可以。如有任何问题，欢迎随时联系我。" : "Clear photos or PDFs are fine. Let me know if you have any questions.");
      break;
    }
    case "follow_up":
      lines.push(
        zh
          ? `想跟进一下您的${product}申请（编号 ${c.caseRef}）。请问您方便的时候可以回复我吗？我会向您说明下一步。`
          : `Just following up on your ${product} application (ref ${c.caseRef}). When you have a moment, please reply and I'll go through the next step with you.`,
      );
      break;
    case "appointment": {
      const a = c.appointment ?? { date: null, time: null, place: null };
      const date = a.date ? fmtDate(a.date, lang) : v(null, "date", "日期");
      const time = v(a.time, "time", "时间");
      lines.push(zh ? `提醒您我们约在 ${date} ${time}` : `A reminder of our appointment on ${date} at ${time}`);
      if (a.place) lines[lines.length - 1] += zh ? `，地点：${a.place}。` : `, at ${a.place}.`;
      else lines[lines.length - 1] += zh ? "（电话／线上）。" : " (by phone / online).";
      lines.push("", zh ? "如需更改时间，请告诉我。" : "Please let me know if you need to change the time.");
      break;
    }
    case "indicative": {
      const amt = c.amount !== null ? rm(c.amount) : v(null, "amount", "金额");
      const ten = c.tenureMonths !== null ? (zh ? `${c.tenureMonths}个月（${(c.tenureMonths / 12).toFixed(c.tenureMonths % 12 ? 1 : 0)}年）` : `${c.tenureMonths} months`) : v(null, "tenure", "年限");
      const rate = c.ratePct !== null ? `${c.ratePct}%` : v(null, "rate", "利率");
      const meth = c.method ? (zh ? (c.method === "flat" ? "平息" : "递减余额") : c.method === "flat" ? "flat" : "reducing balance") : v(null, "rate method", "计息方式");
      const inst = c.instalment !== null ? rm(c.instalment) : v(null, "monthly instalment", "月供");
      lines.push(
        zh
          ? `根据目前的资料，${amt}、${ten}、年利率 ${rate}（${meth}）的参考月供约为 ${inst}。`
          : `Based on the information so far, for ${amt} over ${ten} at ${rate} p.a. (${meth}), the indicative monthly instalment is about ${inst}.`,
        "",
        zh
          ? "这只是参考数字，最终的批核、金额、利率和年限由银行决定，不保证获得批核。"
          : "This is only an indication. The final approval, amount, rate and tenure are decided by the bank, and approval is not guaranteed.",
      );
      break;
    }
    case "submitted":
      lines.push(
        zh
          ? `您的${product}申请（编号 ${c.caseRef}）已提交给 ${v(c.bank, "bank name", "银行名称")}。银行审核期间可能会联系您或要求补充文件，我会随时通知您进展。`
          : `Your ${product} application (ref ${c.caseRef}) has been submitted to ${v(c.bank, "bank name", "银行名称")}. The bank may contact you or ask for more documents while it reviews the application. I'll keep you updated.`,
      );
      break;
    case "bank_approved":
      if (c.status !== "approved" && c.status !== "disbursed") blocked = "The case status is not “Approved by bank”. Update the status first if the bank has really approved it.";
      lines.push(
        zh
          ? `好消息：${v(c.bank, "bank name", "银行名称")} 已通知我们，您的${product}申请（编号 ${c.caseRef}）已获批核。请留意银行发出的批核信（Letter of Offer），签署前请仔细阅读条款，有任何疑问欢迎问我。`
          : `Good news: ${v(c.bank, "bank name", "银行名称")} has informed us that your ${product} application (ref ${c.caseRef}) is approved. Please look out for the bank's Letter of Offer and read the terms carefully before signing. Happy to go through it with you.`,
      );
      break;
    case "bank_declined":
      if (c.status !== "rejected") blocked = "The case status is not “Rejected by bank”.";
      lines.push(
        zh
          ? `很抱歉通知您，${v(c.bank, "bank name", "银行名称")} 这次未能批核您的${product}申请（编号 ${c.caseRef}）。我们可以一起看看原因和其他选择，请告诉我您方便的时间。`
          : `I'm sorry to let you know that ${v(c.bank, "bank name", "银行名称")} was not able to approve your ${product} application (ref ${c.caseRef}) this time. We can look at the reasons and other options together. Let me know a good time to talk.`,
      );
      break;
  }
  const body = (lines.join("\n") + sign).replace(/\n{3,}/g, "\n\n");
  return { body, missing: [...new Set(missing)], blocked };
}

/** Malaysian mobile → digits for a wa.me link, or null if it doesn't look like a valid phone number. Never guessed. */
export function waNumber(phone: string | null): string | null {
  if (!phone) return null;
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("0")) d = `6${d}`; // 012-345 6789 → 6012…
  if (!/^\d{10,15}$/.test(d)) return null;
  return d;
}
