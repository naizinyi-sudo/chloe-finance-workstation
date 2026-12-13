"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { all, get, newId, run, NOW } from "@/lib/db";
import { deleteDocumentFile } from "@/lib/documents";
import { deleteReportFile } from "@/lib/reports";
import { audit } from "@/lib/audit";
import { str, money } from "@/lib/format";
import { EMPLOYMENT_TYPES, ENTITY_TYPES } from "@/lib/constants";

const enc = encodeURIComponent;

function customerFields(form: FormData) {
  const fullName = str(form, "full_name");
  if (!fullName) throw new Error("Full name is required");
  const email = str(form, "email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Email "${email}" looks invalid`);
  const employment = str(form, "employment_type");
  if (employment && !(employment in EMPLOYMENT_TYPES)) throw new Error("Invalid employment type");
  const start = str(form, "employment_start");
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error("Employment start date is invalid");
  return {
    full_name: fullName,
    ic_number: str(form, "ic_number"),
    phone: str(form, "phone"),
    email,
    address: str(form, "address"),
    preferred_language: str(form, "preferred_language") === "zh" ? "zh" : "en",
    employer_name: str(form, "employer_name"),
    job_title: str(form, "job_title"),
    employment_type: employment,
    employment_start: start,
    notes: str(form, "notes"),
  };
}

export async function createCustomer(form: FormData) {
  await requireUser();
  const id = newId();
  let err: string | null = null;
  try {
    const f = customerFields(form);
    const cols = Object.keys(f);
    run(
      `INSERT INTO customers (id, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")})`,
      id,
      ...Object.values(f),
    );
    audit("customer", id, "create");
  } catch (e) {
    err = (e as Error).message;
  }
  if (err) redirect(`/customers/new?error=${enc(err)}`);
  revalidatePath("/customers");
  redirect(`/customers/${id}?ok=${enc("Customer created")}`);
}

export async function updateCustomer(id: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const f = customerFields(form);
    const res = run(
      `UPDATE customers SET ${Object.keys(f).map((k) => `${k} = ?`).join(", ")}, updated_at = ${NOW} WHERE id = ?`,
      ...Object.values(f),
      id,
    );
    if (res.changes === 0) throw new Error("Customer not found");
    audit("customer", id, "update", { fields: Object.keys(f) });
  } catch (e) {
    err = (e as Error).message;
  }
  if (err) redirect(`/customers/${id}/edit?error=${enc(err)}`);
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}?ok=${enc("Customer updated")}`);
}

export async function deleteCustomer(id: string) {
  await requireUser();
  const c = get<{ full_name: string }>("SELECT full_name FROM customers WHERE id = ?", id);
  if (!c) redirect(`/customers?error=${enc("Customer not found")}`);
  const files = all<{ storage_path: string }>("SELECT storage_path FROM documents WHERE customer_id = ?", id);
  const pdfs = all<{ pdf_path: string | null }>("SELECT rv.pdf_path FROM report_versions rv JOIN cases c ON c.id = rv.case_id WHERE c.customer_id = ?", id);
  run("DELETE FROM customers WHERE id = ?", id);
  files.forEach((f) => deleteDocumentFile(f.storage_path));
  pdfs.forEach((p) => deleteReportFile(p.pdf_path));
  audit("customer", id, "delete", { full_name: c.full_name, documents: files.length, reports: pdfs.length });
  revalidatePath("/customers");
  redirect(`/customers?ok=${enc(`Customer "${c.full_name}" and all linked cases deleted`)}`);
}

export async function createCompany(customerId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const name = str(form, "company_name");
    if (!name) throw new Error("Company name is required");
    const entity = str(form, "entity_type");
    if (entity && !(entity in ENTITY_TYPES)) throw new Error("Invalid entity type");
    const id = newId();
    run(
      `INSERT INTO companies (id, customer_id, company_name, ssm_reg_no, entity_type, industry, date_incorporated, paid_up_capital, customer_role, address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      customerId,
      name,
      str(form, "ssm_reg_no"),
      entity,
      str(form, "industry"),
      str(form, "date_incorporated"),
      money(form, "paid_up_capital", "Paid-up capital"),
      str(form, "customer_role"),
      str(form, "address"),
    );
    audit("company", id, "create");
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/customers/${customerId}`);
  redirect(`/customers/${customerId}?${err ? `error=${enc(err)}` : `ok=${enc("Company added")}`}`);
}

export async function deleteCompany(customerId: string, companyId: string) {
  await requireUser();
  run("DELETE FROM companies WHERE id = ? AND customer_id = ?", companyId, customerId);
  audit("company", companyId, "delete");
  revalidatePath(`/customers/${customerId}`);
  redirect(`/customers/${customerId}?ok=${enc("Company removed")}`);
}
