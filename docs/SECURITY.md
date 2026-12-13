# Security review: Chloe Finance Workstation (Phase 6, 12 Dec 2026)

Scope: the whole app as built in Phases 1–6, running on one Windows PC for one user, holding Malaysian customers' personal and financial
data (PDPA 2010). Method: code review of every page, server action and file route, automated tests, and manual tests against a
throwaway production build.

## How the data is protected

| Risk | Protection | Checked |
|---|---|---|
| Someone on the same Wi-Fi opens the app | Server listens on `127.0.0.1` only (`npm start` / `npm run dev`) | config |
| Data synced to the cloud by accident | Data folder is `%LOCALAPPDATA%\ChloeFinanceWorkstation`, outside OneDrive. The project folder holds code and synthetic test fixtures only | ✅ no `.db`, `.cfwbak` or `.env` in the project |
| Password guessing | scrypt-hashed passwords; 5 failures lock sign-in (and password change) for 15 minutes | Phase 1 test |
| Stolen / forged session | Random 256-bit token, only its SHA-256 stored; HTTP-only, SameSite=Strict, Secure in production; 12-hour expiry; changing the password ends all other sessions | forged cookie → 401 / login |
| A page or action used without signing in | Every server action calls `requireUser()` first (except sign-in, sign-out, first setup); every file route checks the session | ✅ scripted check of all actions and 4 routes |
| Cross-site request forgery | SameSite=Strict cookie; Next.js server actions verify Origin; the backup upload route checks Origin = Host | ✅ |
| Malicious content in the browser | Strict Content-Security-Policy (only this app's scripts/styles/images; forms only post to this app; no framing); `X-Frame-Options: DENY`; `nosniff`; uploaded files served with a sandbox CSP | ✅ header present in production |
| App URLs (with case ids) leaking to other sites | `Referrer-Policy: same-origin`; the WhatsApp link carries only the phone number, never the message | ✅ |
| Malicious uploaded files | Type checked by content (magic bytes), 8 MB limit, stored under random names, never executed, path-traversal-proof storage paths | Phase 4 tests |
| Backup file stolen (e.g. lost USB drive) | AES-256-GCM, key from the backup password via scrypt (N=2^15); password never stored; nothing readable inside without it | ✅ test + manual check (no names, PDF or DB text in file) |
| Damaged or tampered backup restored | GCM tag + per-file SHA-256 + SQLite integrity check before anything is replaced; paths inside the archive restricted to the data folders; automatic safety backup; roll back on failure | ✅ 1-byte-change, truncation and path-escape tests |
| Records altered without trace | Append-only audit log (database triggers block edit/delete) for every create/change/delete/download/backup/restore | Phase 1 test |
| Customer data in logs | No `console.log` of data anywhere in the app | ✅ |
| Approval promised to a customer | Report disclaimer on every PDF; message drafts never promise approval and edits that do are refused | ✅ tests |
| Messages sent without consent | The app has no sending capability; drafts are copied and sent by the consultant | by design |

## Findings and what was done

| # | Finding | Severity | Action |
|---|---|---|---|
| 1 | `Referrer-Policy: no-referrer` made browsers send `Origin: null` on plain (pre-JavaScript) form submissions; the server-action check then failed with a 500 error | Medium (availability) | **Fixed**: changed to `same-origin`, retested |
| 2 | No Content-Security-Policy | Low–medium | **Fixed**: strict CSP on all pages (file downloads excluded so the PDF viewer works) |
| 3 | Daily start script ran the development server | Low | **Fixed**: start script now builds once and runs the production server |
| 4 | No way to change the login password | Low | **Fixed**: Account page, with lockout on wrong current password and sign-out of other sessions |
| 5 | `npm audit`: PostCSS (bundled inside Next.js 15) has advisories about processing untrusted CSS | Low here | **Accepted for now**: PostCSS only compiles this app's own CSS at build time; no user-supplied CSS reaches it. Fix requires a major upgrade to Next.js 16; plan it as a separate, tested update |
| 6 | No forgotten-password reset | By design | Nothing leaves the PC, so there is no email reset. Keep the password safe; ask for help rather than deleting the database |
| 8 | Remote access requested (13 Dec 2026) | Design decision | **Tailscale Serve** chosen (owner's choice, option A): the app still listens on `127.0.0.1` only; Tailscale gives HTTPS to the owner's own signed-in devices; no public address, no port opened on the router; data never leaves this PC. The backup-upload Origin check now honours `X-Forwarded-Host` (safe because only a process on this PC can reach the server). Tested behind a stand-in proxy: setup, sign-in, server actions incl. a plain no-JavaScript form post, backup create/download/upload work; an upload from a mismatched address is refused (403). `tailscale funnel` (public) must never be used |
| 9 | Public demo requested (13 Dec 2026) | Design decision | Owner chose a public live demo. It is a **separate instance**: own data folder with synthetic data only, own login, port 3200, `DEMO_MODE=1` (banner; upload, backup, restore and password change refused server-side; tested). Only port 8443 → 3200 is on Funnel; the real app (443 → 3100) stays tailnet-only. Residual risk: the demo is internet-facing code on this PC; turn Funnel off when not needed |
| 7 | Data at rest on this PC is not encrypted by the app | Residual risk | Use Windows BitLocker (or Device Encryption) on this PC and a password-protected Windows account. Backups are always encrypted |

## Your part (things the app cannot do for you)
1. Turn on **BitLocker / Device Encryption** (Settings → Privacy & security → Device encryption) and keep a Windows sign-in password.
2. Make a backup at least weekly, download it, keep it **off** this PC, and keep the backup password separately.
3. Lock the PC (`Win + L`) when you step away. The app session lasts up to 12 hours.
4. Only enter data your customer has authorised (PDPA 2010). Remove sample data before real use.
5. Don't expose the app to the network or internet. If that is ever needed, it requires HTTPS, a reverse proxy, a firewall review and your explicit approval.
