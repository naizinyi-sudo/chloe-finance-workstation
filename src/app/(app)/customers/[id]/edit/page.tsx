import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import type { Customer } from "@/lib/types";
import { CustomerForm } from "@/components/CustomerForm";
import { Flash } from "@/components/Badges";
import { updateCustomer } from "../../actions";

export default async function EditCustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  await requireUser();
  const customer = get<Customer>("SELECT * FROM customers WHERE id = ?", id);
  if (!customer) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/customers/${id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
      <h1 className="mb-4 mt-1 text-2xl font-semibold">Edit customer</h1>
      <Flash error={error} />
      <CustomerForm action={updateCustomer.bind(null, id)} initial={customer} submitLabel="Save changes" />
    </div>
  );
}
