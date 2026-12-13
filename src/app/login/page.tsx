import { redirect } from "next/navigation";
import { signIn } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { accountExists, currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  if (!accountExists()) redirect("/setup");
  if (await currentUser()) redirect("/");
  const { error, ok } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 to-brand-700 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-brand-600 text-xl font-bold text-white">C</div>
          <h1 className="text-lg font-semibold text-brand-900">Chloe Finance Workstation</h1>
          <p className="text-xs text-slate-500">Private, single-user access only</p>
        </div>
        {error && <p className="mb-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {ok && <p className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{ok.slice(0, 400)}</p>}
        <form action={signIn} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <SubmitButton className="btn-primary w-full" pendingText="Signing in…">Sign in</SubmitButton>
        </form>
      </div>
    </main>
  );
}
