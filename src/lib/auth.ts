import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { get, run, newId, NOW } from "./db";

export const SESSION_COOKIE = "cfw_session";
const SESSION_HOURS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export type User = { id: string; email: string };

// ---------- passwords (scrypt, salted) ----------
const N = 16384, R = 8, PAR = 1, KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEYLEN, { N, r: R, p: PAR });
  return `scrypt$${N}$${R}$${PAR}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt") return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(password, Buffer.from(salt, "base64"), expected.length, { N: +n, r: +r, p: +p });
  return timingSafeEqual(expected, actual);
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 12) return "Password must be at least 12 characters";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw))
    return "Password must include upper-case, lower-case letters and a number";
  return null;
}

// ---------- account ----------
export function accountExists(): boolean {
  return (get<{ n: number }>("SELECT COUNT(*) AS n FROM users")?.n ?? 0) > 0;
}

// ---------- brute-force protection ----------
export function isLockedOut(): boolean {
  const lastOk = get<{ t: string | null }>("SELECT MAX(created_at) AS t FROM login_attempts WHERE success = 1")?.t ?? "";
  const fails = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM login_attempts WHERE success = 0 AND created_at > ?
       AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-${LOCK_MINUTES} minutes')`,
    lastOk,
  )?.n ?? 0;
  return fails >= MAX_FAILED;
}
export function recordAttempt(success: boolean) {
  run("INSERT INTO login_attempts (success) VALUES (?)", success);
}

// ---------- sessions ----------
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  run(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now','+${SESSION_HOURS} hours'))`,
    sha(token),
    userId,
  );
  run(`DELETE FROM sessions WHERE expires_at < ${NOW}`);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return (
    get<User>(
      `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ${NOW}`,
      sha(token),
    ) ?? null
  );
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  jar.delete(SESSION_COOKIE);
}

export function createAccount(email: string, password: string): string {
  const id = newId();
  run("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)", id, email, hashPassword(password));
  return id;
}
