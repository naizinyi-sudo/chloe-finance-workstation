"use server";

import { redirect } from "next/navigation";
import { get } from "@/lib/db";
import {
  accountExists,
  createAccount,
  endSession,
  isLockedOut,
  passwordProblem,
  recordAttempt,
  startSession,
  verifyPassword,
} from "@/lib/auth";
import { audit } from "@/lib/audit";

const enc = encodeURIComponent;

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (isLockedOut()) redirect(`/login?error=${enc("Too many failed attempts. Try again in 15 minutes.")}`);

  const user = get<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = ?", email);
  const ok = !!user && verifyPassword(password, user.password_hash);
  recordAttempt(ok);
  // Same message for every failure so the form doesn't reveal which emails exist.
  if (!ok) redirect(`/login?error=${enc("Invalid email or password")}`);
  await startSession(user!.id);
  audit("auth", user!.id, "sign_in");
  redirect("/");
}

export async function signOut() {
  await endSession();
  redirect("/login");
}

/** First-run only: creates the single authorised account. Refuses once an account exists. */
export async function createFirstAccount(formData: FormData) {
  if (accountExists()) redirect(`/login?error=${enc("An account already exists. Only one user is allowed.")}`);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  let err: string | null = null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err = "Enter a valid email address";
  else if (password !== confirm) err = "Passwords do not match";
  else err = passwordProblem(password);
  if (err) redirect(`/setup?error=${enc(err)}`);
  const id = createAccount(email, password);
  audit("auth", id, "account_created");
  await startSession(id);
  redirect("/");
}
