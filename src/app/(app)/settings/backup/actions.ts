"use server";

import fs from "node:fs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser, passwordProblem } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { backupPath, createBackup, restoreBackup } from "@/lib/backup";
import { BackupError } from "@/lib/backup-core";
import { assertNotDemo } from "@/lib/demo";

const enc = encodeURIComponent;
const back = (q: string): never => redirect(`/settings/backup?${q}`);

export async function createBackupAction(form: FormData) {
  await requireUser();
  let msg: string;
  let ok = false;
  try {
    assertNotDemo("Backup");
    const pw = String(form.get("password") ?? "");
    const pw2 = String(form.get("password2") ?? "");
    const problem = passwordProblem(pw);
    if (problem) throw new Error(problem.replace("Password", "Backup password"));
    if (pw !== pw2) throw new Error("The two backup passwords do not match");
    const r = await createBackup(pw);
    msg = `Backup created: ${r.name} (${r.files} files, ${(r.bytes / 1024 / 1024).toFixed(1)} MB). Download it and keep it somewhere safe, away from this PC. Keep the password separately: without it the backup cannot be opened.`;
    ok = true;
  } catch (e) {
    msg = (e as Error).message;
  }
  revalidatePath("/settings/backup");
  back(`${ok ? "ok" : "error"}=${enc(msg)}`);
}

export async function deleteBackupAction(name: string) {
  await requireUser();
  try {
    fs.rmSync(backupPath(name), { force: true });
    audit("backup", name, "delete", {});
  } catch (e) {
    back(`error=${enc((e as Error).message)}`);
  }
  revalidatePath("/settings/backup");
  back(`ok=${enc(`Deleted ${name}`)}`);
}

export async function restoreBackupAction(name: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  let done = "";
  try {
    assertNotDemo("Restore");
    if (String(form.get("confirm") ?? "").trim() !== "RESTORE") throw new Error('Type RESTORE (in capitals) to confirm');
    const pw = String(form.get("password") ?? "");
    if (!pw) throw new Error("Enter the backup password");
    const r = await restoreBackup(name, pw);
    done = `Restored ${name} (${r.files} files). Your previous data was saved first as ${r.safetyBackup}. Please sign in again.`;
  } catch (e) {
    err = e instanceof BackupError ? e.message : (e as Error).message;
  }
  if (err) back(`error=${enc(err)}`);
  redirect(`/login?ok=${enc(done)}`);
}
