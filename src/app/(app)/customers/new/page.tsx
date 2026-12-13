import Link from "next/link";
import { CustomerForm } from "@/components/CustomerForm";
import { Flash } from "@/components/Badges";
import { createCustomer } from "../actions";

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/customers" className="text-sm text-slate-500 hover:underline">← Customers</Link>
      <h1 className="mb-4 mt-1 text-2xl font-semibold">New customer</h1>
      <Flash error={error} />
      <CustomerForm action={createCustomer} submitLabel="Create customer" />
    </div>
  );
}
