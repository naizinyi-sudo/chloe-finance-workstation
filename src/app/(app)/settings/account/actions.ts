"use server";

import { redirect } from "next/navigation";
import { get, run } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertNotDemo } from "@/lib/demo";
import { hashPassword, isLockedOut, passwordProblem, recordAttempt, requireUser, startSession, verifyPassword } from "@/lib/auth";

const enc = encodeURIComponent;

export async function changePassword(form: FormData) {
  const u = await requireUser();
  let err: string | null = null;
  try {
    assertNotDemo("Changing the password");
    if (isLockedOut()) throw new Error("Too many wrong passwords. Wait 15 minutes and try again.");
    const cur = String(form.get("current") ?? "");
    const next = String(form.get("new") ?? "");
    const next2 = String(form.get("new2") ?? "");
    const row = get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", u.id);
    if (!row || !verifyPassword(cur, row.password_hash)) {
      recordAttempt(false);
      throw new Error("Current password is wrong");
    }
    const problem = passwordProblem(next);
    if (problem) throw new Error(problem);
    if (next !== next2) throw new Error("The two new passwords do not match");
    if (next === cur) throw new Error("The new password must be different");
    run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(next), u.id);
    run("DELETE FROM sessions WHERE user_id = ?", u.id); // signs out every other browser
    await startSession(u.id);
    audit("user", u.id, "password_change", {});
  } catch (e) {
    err = (e as Error).message;
  }
  redirect(`/settings/account?${err ? `error=${enc(err)}` : `ok=${enc("Password changed. Other signed-in browsers were signed out.")}`}`);
}
