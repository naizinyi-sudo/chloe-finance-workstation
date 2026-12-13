const myr = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", minimumFractionDigits: 2 });

export function formatMYR(v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) ? myr.format(n) : "—";
}

export function formatDate(v: string | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-MY", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(v: string | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-MY", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Parse optional form text into a value; empty -> null. */
export function str(form: FormData, key: string): string | null {
  const v = form.get(key);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

/** Parse an optional MYR/number field. Accepts "12,345.60" or "RM 12345". Throws on garbage (never guesses). */
export function num(form: FormData, key: string, label: string): number | null {
  const s = str(form, key);
  if (s === null) return null;
  const cleaned = s.replace(/^RM\s*/i, "").replace(/,/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n)) throw new Error(`${label}: "${s}" is not a valid number`);
  return n;
}

/** Optional MYR amount, rounded to sen (2 decimals). */
export function money(form: FormData, key: string, label: string): number | null {
  const n = num(form, key, label);
  return n === null ? null : Math.round(n * 100) / 100;
}
