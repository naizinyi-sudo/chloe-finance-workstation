import { requireUser } from "@/lib/auth";
import { Flash } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { changePassword } from "./actions";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const u = await requireUser();
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-2xl font-semibold">Account</h1>
      <Flash ok={ok} error={error} />
      <section className="card space-y-3">
        <p className="text-sm text-slate-600">Signed in as <strong>{u.email}</strong>.</p>
        <h2 className="font-semibold">Change login password</h2>
        <form action={changePassword} className="space-y-3">
          <div><label className="label">Current password</label><input className="input" type="password" name="current" autoComplete="current-password" required /></div>
          <div><label className="label">New password (min 12, upper + lower case + number)</label><input className="input" type="password" name="new" autoComplete="new-password" required minLength={12} /></div>
          <div><label className="label">New password again</label><input className="input" type="password" name="new2" autoComplete="new-password" required minLength={12} /></div>
          <SubmitButton pendingText="Changing…">Change password</SubmitButton>
        </form>
        <p className="text-xs text-slate-500">Your login password and your backup passwords are separate. Changing this one does not change existing backups.</p>
      </section>
    </div>
  );
}
