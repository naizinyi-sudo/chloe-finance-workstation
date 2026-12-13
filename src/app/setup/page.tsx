import { redirect } from "next/navigation";
import { accountExists } from "@/lib/auth";
import { SubmitButton } from "@/components/SubmitButton";
import { createFirstAccount } from "../login/actions";

export const dynamic = "force-dynamic";

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (accountExists()) redirect("/login");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 to-brand-700 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-xl">
        <h1 className="text-lg font-semibold text-brand-900">Welcome to Chloe Finance Workstation</h1>
        <p className="mb-5 mt-1 text-sm text-slate-600">
          Create your private account. This is a one-time step, and only <strong>one</strong> account can ever be created.
          All data stays on this PC.
        </p>
        {error && <p className="mb-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <form action={createFirstAccount} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email (used as your login name)</label>
            <input className="input" id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Password (min 12 characters, upper- and lower-case letters and a number)</label>
            <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={12} required />
          </div>
          <div>
            <label className="label" htmlFor="confirm">Confirm password</label>
            <input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required />
          </div>
          <SubmitButton className="btn-primary w-full" pendingText="Creating…">Create my account</SubmitButton>
        </form>
      </div>
    </main>
  );
}
