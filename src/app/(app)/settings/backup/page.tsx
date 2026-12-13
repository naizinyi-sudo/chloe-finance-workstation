import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { backupsDir, lastBackupAt, listBackups } from "@/lib/backup";
import { Flash } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { BackupUpload } from "@/components/BackupUpload";
import { createBackupAction, deleteBackupAction, restoreBackupAction } from "./actions";

const mb = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export default async function BackupPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  await requireUser();
  const files = listBackups();
  const last = lastBackupAt();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-2xl font-semibold">Backup &amp; restore</h1>
      <Flash ok={ok} error={error} />

      <section className="card space-y-3">
        <h2 className="font-semibold">Create a backup</h2>
        <p className="text-sm text-slate-600">
          One encrypted file with <strong>everything</strong>: customers, cases, analyses, settings, uploaded documents and PDF reports.
          It is locked with the password you choose here (AES-256). <strong>The password is not stored anywhere. If you forget it, the backup cannot be opened.</strong>
        </p>
        <p className="text-sm text-slate-600">Last backup: <strong>{last ? formatDateTime(last) : "never"}</strong></p>
        <form action={createBackupAction} className="grid items-end gap-3 md:grid-cols-3">
          <div><label className="label">Backup password (min 12, upper + lower case + number)</label><input className="input" type="password" name="password" autoComplete="new-password" required minLength={12} /></div>
          <div><label className="label">Type it again</label><input className="input" type="password" name="password2" autoComplete="new-password" required minLength={12} /></div>
          <SubmitButton pendingText="Creating backup…">Create backup now</SubmitButton>
        </form>
        <p className="text-xs text-slate-500">
          Then click <strong>Download</strong> and save the file to an encrypted USB drive or another safe place away from this PC. A backup that stays only on this PC does not protect you if the PC is lost or broken.
          Backups are kept in <code>{backupsDir()}</code> (outside OneDrive).
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Backups on this PC</h2>
        {files.length === 0 ? <p className="text-sm text-slate-500">None yet.</p> : (
          <div className="space-y-3">
            {files.map((f) => (
              <div key={f.name} className="rounded-md border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div><strong className="font-mono">{f.name}</strong> · {mb(f.size)} · {formatDateTime(f.modified)}</div>
                  <div className="flex gap-3">
                    <a className="text-brand-700 hover:underline" href={`/settings/backup/file/${encodeURIComponent(f.name)}`}>Download</a>
                    <form action={deleteBackupAction.bind(null, f.name)}>
                      <SubmitButton className="text-rose-700 hover:underline" pendingText="…" confirmMessage={`Delete ${f.name} from this PC? Copies you downloaded elsewhere are not affected.`}>Delete</SubmitButton>
                    </form>
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-slate-600">Restore this backup…</summary>
                  <form action={restoreBackupAction.bind(null, f.name)} className="mt-2 space-y-2 rounded-md bg-rose-50 p-3">
                    <p className="text-sm text-rose-900">
                      Restoring <strong>replaces all current data</strong> with the contents of this backup. Before anything is replaced, the file is fully checked
                      and your current data is saved automatically as a <code>before-restore-…</code> backup (with the same password). You will need to sign in again
                      with the login from the backup.
                    </p>
                    <div className="grid items-end gap-3 md:grid-cols-3">
                      <div><label className="label">Backup password</label><input className="input" type="password" name="password" autoComplete="off" required /></div>
                      <div><label className="label">Type RESTORE to confirm</label><input className="input" name="confirm" autoComplete="off" required /></div>
                      <SubmitButton className="btn-danger" pendingText="Checking and restoring…" confirmMessage={`Replace ALL current data with ${f.name}?`}>Restore</SubmitButton>
                    </div>
                  </form>
                </details>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Restore from a USB drive or another PC</h2>
        <p className="text-sm text-slate-600">Choose a <code>.cfwbak</code> file to copy it into the list above. Nothing is restored until you click Restore and enter its password.</p>
        <BackupUpload />
      </section>
    </div>
  );
}
