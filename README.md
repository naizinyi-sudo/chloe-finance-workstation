# Chloe Finance Workstation

**The problem it solves:** Personal Loan and SME customer information is scattered across Excel, PDFs, photos and
WhatsApp, and DSR / ratio calculations done by hand are slow, error-prone and inconsistent.
**The fix:** one private web app on your own PC. Every customer and case lives in one place, documents are confirmed by you before
use, calculations run on a tested deterministic engine, and bilingual reports and messages are generated for you to edit.

> Status: **All 6 phases complete and tested.** Login, dashboard, customers, companies and cases (Phase 1); the DSR engine,
> configurable bank DSR rules, the repayment simulator and analysis history (Phase 2); the SME financial analyzer (Phase 3);
> document upload with local text reading (OCR) and review before use (Phase 4); the CTOS/CCRIS credit report analyzer
> and English / 中文 / bilingual PDF reports (Phase 5); WhatsApp follow-up drafts, encrypted backup & restore, password change
> and a security review (Phase 6). AI explanations are off, as agreed.

---

## Where your data lives (100% local, no cloud)

| What | Where |
|---|---|
| Database (customers, cases, history) | `%LOCALAPPDATA%\ChloeFinanceWorkstation\chloe-finance.db` |
| Uploaded documents | `%LOCALAPPDATA%\ChloeFinanceWorkstation\documents\` |
| PDF reports | `%LOCALAPPDATA%\ChloeFinanceWorkstation\reports\` |
| Backups (encrypted) | `%LOCALAPPDATA%\ChloeFinanceWorkstation\backups\` |
| App code | this folder |

The data folder is deliberately **outside OneDrive**, so customer data is never uploaded anywhere. It is on this PC only,
which means **you must back it up**: see section 6. The Dashboard reminds you when your last backup is more than 7 days old.
To use a different folder, create `.env.local` with `DATA_DIR=C:\your\folder` (see `.env.example`).

The app only accepts connections from this PC (it binds to `127.0.0.1`), so other devices on your Wi-Fi cannot open it.

## 1. Installation (one time)

Node.js 22.5 or newer is required (it provides the built-in SQLite database). It is already installed on this PC. Nothing else is needed: no database server, no Docker, no accounts.

## 2. Start the app

Double-click **`Start Chloe Finance.cmd`** in this folder. The first time, it installs and prepares the app (about a minute).
It then opens your browser at <http://127.0.0.1:3100> and keeps running while the black window is open. Close the window to stop the app.

Tip: right-click the file → *Show more options* → *Send to* → *Desktop (create shortcut)* for a desktop icon.
See section 6b for starting it automatically, updating, and moving to a new PC.

## 3. First run: create your account

The first time, the app shows **"Create your private account"**. Enter your email and a strong password
(at least 12 characters, with upper-case and lower-case letters and a number). Only **one** account can ever be created. After that, the setup page is locked.

Security built in:
- Passwords are stored only as a salted scrypt hash, never as plain text.
- After 5 wrong passwords, sign-in is locked for 15 minutes.
- Sessions expire after 12 hours. The session cookie is HTTP-only and same-site strict.
- Every change is written to an append-only audit log that cannot be edited or deleted.

**Change your password:** **Account** in the menu. This also signs out any other browser.
**Forgot your password?** There is deliberately no email reset, because nothing leaves your PC. Ask me for help; do not delete the database.

## 4. How to use it (Phase 1)

1. **Try it safely:** on the Dashboard, click **Load sample data**. This adds two clearly labelled **[SAMPLE]** synthetic customers:
   one Personal Loan case and one SME case. **Remove sample data** deletes only those records.
2. **Add a real customer:** go to **Customers → New customer**. Leave unknown fields blank. They show as *"Not provided"* and are never guessed.
3. **SME customers:** on the customer page, use **+ Add company** first, then **+ New financing case**, choose *SME Financing*, and pick the company.
4. **Track a case:** open the case to edit the amount, tenure, rate, rate method (flat or reducing) and next follow-up date.
   A yellow box lists any information that is still missing. Change the status with a note, and every change appears in the case history.
5. The **Dashboard** shows cases by status, the active pipeline in RM, and follow-ups that are due or overdue.
6. Amounts accept `50000`, `50,000` or `RM 50,000` and are rounded to the sen. Anything unclear, such as `30k`, is **rejected, not guessed**.
7. Deleting anything asks you to confirm first.

## 4b. Personal Loan analysis (Phase 2)

1. **Set your bank's DSR method once:** go to **DSR rules** and edit *"Starting default (please edit)"*, or create one rule set per bank.
   You can set net or gross income, up to 3 income tiers with limits, credit cards as a % of balance or the actual payment,
   recognition % for commission, rental and business income, and an optional minimum disposable income.
2. Open a case and go to the **Income, commitments & DSR** tab.
   - Add each income line (gross and/or net) and each commitment. Tick **Settle with new loan** for debts the new financing will pay off.
   - Choose the bank's rule set for this case. Results update instantly: recognised income, commitments, new instalment, DSR before
     and after, the limit, max affordable instalment and financing, and disposable income.
   - Red **Missing / invalid** items are never guessed. The result shows **Provisional** until you fix them.
3. **Repayment simulator** tab: try any amount, rate, tenure and method. You see flat vs reducing, the effective rate, a tenure comparison
   with DSR for each option, and the full month-by-month schedule. **Use these terms for the case** updates the case after asking you to confirm.
4. **Save to analysis history** freezes the inputs, the rule set and the results. The **Analysis history** tab lists every snapshot.
   Later edits never change a saved snapshot.

Every formula is written out in `docs/FORMULAS.md` with a worked example. Run `npm test` to re-check the engine (22 tests).

## 4c. SME financing analysis (Phase 3)

1. Open an SME case and go to the **SME financials** tab.
2. **+ Add financial period**: choose the year-end date, the length (12 months, or for example 6 for half-year management accounts) and whether it is audited.
   Then type the figures from the accounts in full RM. Leave anything you don't have **blank**. Blank is never treated as zero.
   Add two or more years to see trends and growth.
3. Under **Company's existing financing facilities**, add the company's term loans, hire purchase, overdraft and trade lines with their monthly instalments.
   The director's own loans stay on the **Director DSR** tab.
4. The summary shows revenue, profit, EBITDA, operating cash flow, current ratio, gearing, and **DSCR before and after the new financing**
   (the amount, rate and tenure come from Case details). Below it are missing items, figures that don't add up, and potential red flags,
   followed by the full ratio table for each year.
5. **Save SME analysis to history** freezes everything for later reference.

Thresholds are common rules of thumb, not any bank's policy. See `docs/FORMULAS.md`.

## 4d. Documents: upload, read and review (Phase 4)

1. Open a case and go to the **Documents** tab. Choose the document type, pick a PDF, JPG or PNG (up to 8 MB), and click **Upload and read**.
   - PDFs with selectable text are read directly. Photos, screenshots and scans are read with **OCR on this PC** (English and Malay).
     Nothing is sent to the internet. A phone photo takes a few seconds.
   - Scanned PDFs have no text layer. Upload photos or screenshots of the pages instead.
2. The review page shows the document beside the **values found**, each with the exact line it was read from.
   - Nothing is used in a calculation until you **Confirm** it. Correct a value before confirming if it was misread. **Reject** anything wrong.
   - Values marked **Check carefully** (low OCR confidence, or the number was on the next line) must be confirmed one by one.
     **Confirm N high-confidence** confirms only the clearer ones, after you have checked them.
   - Built-in checks: payslip *gross − deductions = net*; bank statement *opening + credits − debits = closing*;
     financial statements in RM'000 are detected and multiplied by 1,000 (you confirm).
3. When nothing is pending:
   - **Payslip → Add to Income & DSR** adds one income line with the confirmed gross and net pay. You are warned if the same payslip was already added.
   - **Financial statements → Apply to SME financials** fills an existing year (confirmed values replace matching figures) or creates a new year.
4. Automatic detection covers payslips, EA forms, bank statement totals and financial statements. Other types (IC, SSM, CTOS, CCRIS)
   are stored with their text for reference. A CTOS score found in an uploaded report is proposed for you to confirm; once confirmed
   it is pre-filled on the Credit report tab.
5. **Open original / Download** works only while you are signed in. **Delete document** permanently removes the file from this PC
   (figures already applied to the case stay). Deleting a customer also deletes their files.

## 4e. Credit reports: CTOS / CCRIS (Phase 5)

1. Open a case → **Credit report** tab → **Add a credit report**. Choose CCRIS or CTOS, individual/director or company, and type
   the report date, CTOS score, bankruptcy, legal cases, dishonoured cheques and credit applications in the last 12 months.
   **Leave anything you have not checked blank.** Blank is shown as "not checked" and makes the result *Provisional*; it is never treated as clean.
2. Add each facility listed in the report: type, lender, limit, outstanding, monthly instalment, the **12-month conduct** exactly as
   CCRIS shows it (most recent month first, e.g. `000100000000`; `-` for a month with no data), and tick Special attention /
   Legal action / Restructured (AKPK) where shown. Invalid conduct (letters, more than 12 months) is refused.
3. The app shows the worst arrears, months in arrears, card/overdraft usage, totals and an **indicative band**:
   *Clean*, *Watch* (minor items to explain), *Concern* (e.g. 2 months in arrears, currently in arrears, AKPK, usage of 90% or more, CTOS score below 600)
   or *Serious* (e.g. 3+ months in arrears, legal action, bankruptcy, special attention).
   The full rules are in `docs/FORMULAS.md` ("Credit reports"). They are rules of thumb and **not a bank's decision**.
4. **Cross-check:** if the instalments in the credit report are more than RM 50 above the commitments on the DSR tab, you are warned
   that a commitment may be missing from the DSR.
5. **Save credit analysis to history** keeps a frozen snapshot.

## 4f. PDF reports in English, 中文 or both (Phase 5)

1. Open a case → **PDF reports**. Tick the language(s), the sections, and type optional notes in English and/or 中文.
   Notes are printed exactly as typed and are not translated.
2. **Create report** makes one PDF per language, saved as a new version (v1, v2…). Older versions are never changed.
3. Every report contains:
   - the case summary;
   - a **masked IC** (e.g. `900101-**-**78`; tick "Show full IC number" only if needed);
   - the sections you chose;
   - "Points to note" and "Information still needed" (built from the calculation flags; missing figures show as "—", never estimated);
   - an **Important notice** in both languages: indicative only, not a bank decision, **approval is not guaranteed**, and confidential under PDPA 2010.
4. Sample cases print a red **SYNTHETIC TEST DATA** banner and a "SAMPLE" watermark on every page.
5. **Open / Download** work only while you are signed in. Nothing is sent to anyone: you check the PDF and share it yourself.
   Deleting a report, a customer or the sample data removes the PDF files from this PC.
6. Chinese text uses a font already in Windows (DengXian, or Microsoft YaHei / SimHei). On a PC without them, set
   `REPORT_FONT_REGULAR` (and optionally `REPORT_FONT_BOLD`) in `.env.local` to the path of a Chinese .ttf/.ttc font.

## 4g. WhatsApp follow-up drafts (Phase 6)

1. Open a case → **WhatsApp drafts**. Set **Sign messages as** once (your name).
2. Choose what the message is for:
   - request documents (tick which ones);
   - general follow-up;
   - appointment reminder;
   - indicative repayment;
   - submitted to bank;
   - bank approved / declined.
   Then choose English or 中文 (default: the customer's preferred language) and click **Create draft**.
3. Check and edit the text. Anything the app does not know (e.g. the bank name, your name) appears as a **[placeholder]** and is never made up.
   - **Copy text**, then **Open WhatsApp chat** opens a chat with the customer's number. You paste and press send yourself.
   - The link carries the number only, never the message text. It is off for sample customers and for numbers that are not valid.
4. **The app never sends anything.** After you send it yourself, click **I have sent this** to keep a record.
   This is refused while [placeholders] remain.
5. Safety rules:
   - "Indicative repayment" uses the tested instalment and always says approval is not guaranteed.
   - "Bank approved/declined" can only be created when the case status says so.
   - Edits that promise approval (e.g. "guaranteed approval", "保证批", "一定批") are refused.

## 5. Replacing sample data with your own authorised data
Click **Remove sample data** on the Dashboard, then add customers through the forms. Only enter data the customer
has authorised you to collect (PDPA 2010).

## 6. Backup and restore (Phase 6)

**Create a backup:** menu → **Backup & restore**.
- Type a backup password twice and click **Create backup now**.
- Then click **Download** and save the file (`.cfwbak`) to an encrypted USB drive or another safe place away from this PC.
- Do this at least weekly, and before any update.

**What a backup contains:**
- Everything: customers, cases, analyses, settings, uploaded documents and PDF reports, in **one encrypted file**
  (AES-256-GCM, key from your password via scrypt).
- Without the password the file is unreadable. **The password is not stored anywhere. If you forget it, that backup cannot be opened.**
  Write it down and keep it apart from the USB drive.
- The database copy is taken safely while the app is running (`VACUUM INTO`), so nothing waiting in the database's write-ahead log (WAL) is missed.

**Restore:** on the same page, open **Restore this backup…**, enter its password and type `RESTORE`.
- Before anything is replaced, the whole file is checked: password, every file's checksum, the encryption tag (a file that is damaged or altered is refused) and the database's integrity.
- Your current data is then saved automatically as `before-restore-….cfwbak` (same password). If the swap fails, your current data is put back.
- After a restore, everyone must sign in again, with the login from the backup.
- A backup on a USB drive: use **Add backup file** to copy it into the list first.

## 6b. Running it day to day ("deployment")

The app is designed to run **only on this PC** and is not published anywhere. Nothing here changes that.

- **Daily use:** double-click `Start Chloe Finance.cmd`. It runs the optimised production build and listens only on `127.0.0.1:3100`, so other devices on your Wi-Fi cannot reach it.
- **Start automatically at sign-in (optional):** press `Win + R`, type `shell:startup`, press Enter, and put a shortcut to `Start Chloe Finance.cmd` in that folder.
- **After I change the code (an update):**
  1. Make a backup.
  2. Close the black window.
  3. Delete the `.next` folder in this project folder.
  4. Start again. The start script rebuilds automatically. Database updates (migrations) apply by themselves on first start.
- **Moving to a new PC:**
  1. Make a backup on the old PC.
  2. Copy this project folder (or reinstall it) and the `.cfwbak` file to the new PC.
  3. Install Node.js 22+ and start the app.
  4. Create a temporary account.
  5. **Backup & restore → Add backup file → Restore.** Sign in with your original login.
- **Using it from your phone or laptop (private, via Tailscale):** see section 6c. The app is never put on the public internet.
- **Chinese PDF font missing** (only on a PC without the standard Windows Chinese fonts): set `REPORT_FONT_REGULAR` in `.env.local` (section 4f).

## 6c. Private access from your phone or laptop (Tailscale)

The app and all data stay on this PC. **Tailscale** links your own signed-in devices into a private network. Only those
devices can open the app, at a private `https://<pc-name>.<your-network>.ts.net` address. Nobody else on the internet can see it.

**Your address:** saved in `MY-LINKS.txt` in this folder (kept off GitHub). It works only on your Tailscale devices.

**One-time setup:**
1. On this PC, download Tailscale for Windows from the official site, <https://tailscale.com/download>. Install it and sign in.
   A Google or Microsoft account with two-step verification turned on is best.
2. On your phone, install **Tailscale** from the App Store / Google Play and sign in with the **same** account.
3. Turn on the private https address (one command in PowerShell on this PC; administrator rights are not needed):
   `tailscale serve --bg 3100`
   The first time, it may show a link asking you to enable **HTTPS certificates** for your network. Open it, click enable, and run the command again.
4. `tailscale serve status` shows your address. On the phone, with Tailscale switched on, open that address and sign in to the app as usual.

**Day to day:**
- This PC must be on, awake, and running the app (the black window). To stop the PC sleeping, use Settings → System → Power → Sleep: Never (while plugged in).
- The phone needs Tailscale switched on.

**Rules:**
- **Never** point `tailscale funnel` at port 3100 (the real app). Funnel is used **only** for the public demo in section 6d.
- Don't invite other people to your Tailscale network, and don't share this PC with them.
- Lost phone? Remove it at <https://login.tailscale.com/admin/machines> and change your app password (**Account**).
- To switch remote access off: `tailscale serve reset`.

## 6d. Public demo for friends (synthetic data only)

A **separate copy** of the app, for showing others. It has its own data folder (`%LOCALAPPDATA%\ChloeFinanceWorkstation-Demo`), only [SAMPLE] customers, its own login (in `DEMO-LOGIN.txt` in this folder) and its own port (3200). It never touches your real app or real customer data.

- **Link to share:** your private address with `:8443` added (see `MY-LINKS.txt`). It is public: anyone with the link sees the login page. Send the friend the link **and** the demo login from `DEMO-LOGIN.txt`.
- **Demo mode:**
  - A red "PUBLIC DEMO" banner (EN/中文) shows on every page.
  - Document upload, backup, restore and password change are switched off, so nobody can store files on this PC or lock you out.
  - Everything else (DSR, simulator, SME, credit, PDF reports, WhatsApp drafts) works on the sample data.
- **It runs only while this PC is on and the demo is running.**
- **Switch the public link off when the friend is done:**
  `tailscale funnel --https=8443 off`
  Then close the demo window. To delete the demo completely, also delete the `ChloeFinanceWorkstation-Demo` folder.
- **Start the demo again later** (PowerShell in this folder):
  `$env:DATA_DIR="$env:LOCALAPPDATA\ChloeFinanceWorkstation-Demo"; $env:DEMO_MODE='1'; npx next start -H 127.0.0.1 -p 3200`
  Then turn the link back on: `tailscale funnel --bg --https=8443 http://127.0.0.1:3200`

## 6e. Code on GitHub

The program code (not your data) is saved in a **public** GitHub repository, as you chose. The link is in `MY-LINKS.txt`.
- **What's on GitHub:** only code, docs and synthetic test files.
- **What's never on GitHub:** customer data, documents, reports and backups (they live in `%LOCALAPPDATA%`, outside this folder), and `DEMO-LOGIN.txt` / `MY-LINKS.txt` (listed in `.gitignore`).
- **Because it is public,** never put a password, API key or customer detail into any file in this folder.
- **To save changes to GitHub after an update** (PowerShell in this folder):
  1. `git add -A`
  2. `git commit -m "describe the change"`
  3. `git push`

## 6f. Public showcase page (GitHub Pages)

<https://naizinyi-sudo.github.io/chloe-finance-workstation/> is a free public web page, safe to share with anyone.
- **What it does:** runs the app's own tested calculation engine (simulator, DSR, SME, CTOS/CCRIS, WhatsApp drafts) in the browser, in EN / 中文.
- **What it uses:** **synthetic [SAMPLE] data only.** No server, no login, nothing saved or sent.
- **Source:** the `demo/` folder.
- **To update it after a change:**
  1. Run `npx vite build --config demo/vite.config.ts`.
  2. Publish the contents of `demo/dist` (plus an empty `.nojekyll` file) to the `gh-pages` branch. Or ask me to do it.

## 7. Phase 1 test results (12 Dec 2026, run on a throwaway test copy, then deleted)

| Test | Result |
|---|---|
| First-run setup rejects a weak password | ✅ |
| Account created, then setup page locked (no second account possible) | ✅ |
| Pages blocked when signed out; forged session cookie redirected to login and no data returned | ✅ |
| 5 wrong passwords lock sign-in; even the correct password is refused during lockout | ✅ |
| Sample data loads; dashboard shows 2 customers, 2 active cases, RM 850,000 pipeline, 1 overdue follow-up | ✅ |
| Create customer; blank fields shown as "Not provided" | ✅ |
| Edit customer (job title, language) | ✅ |
| Search customers | ✅ |
| SME case without company is refused with a clear message | ✅ |
| Amount "30k" refused; "RM 30,000" stored as 30000; "35000.555" rounded to 35000.56 | ✅ |
| Status change with note saved in history | ✅ |
| Delete asks for confirmation; Cancel keeps the record; OK deletes it | ✅ |
| Add company, then SME case linked to it; missing-information warning shown | ✅ |
| Remove sample data deletes only [SAMPLE] records, and the test customer is kept | ✅ |
| Password stored as scrypt hash; audit log cannot be deleted | ✅ |

## 8. Phase 2 test results (12 Dec 2026, throwaway test copy, then deleted)

| Test | Result |
|---|---|
| 22 automated engine tests (flat, reducing, 0% rate, inverse, effective rate, tiers, haircuts, missing data, over-limit) | ✅ 22/22 |
| [SAMPLE] DSR on screen matches the hand calculation: 6,450 / 2,630 / 1,104.17 / 40.78% / 57.89% / 1,885 / 85,358.49 / 2,715.83 | ✅ |
| Commitment with no instalment → named red flag, excluded, result marked **Provisional** | ✅ |
| New rule set (65% limit, commission 50%, cards by payment) → 5,950 income, 56.04% DSR, card flagged missing | ✅ |
| Tier income levels entered out of order → rejected with message | ✅ |
| Simulator: flat 1,104.17 vs reducing 978.31; 36-month row 1,659.72; schedule ends at 0.00; "abc" amount refused | ✅ |
| "Use these terms for the case" asks to confirm, then updates the case | ✅ |
| DSR analysis and simulation saved to history; the older snapshot keeps its original figures | ✅ |
| Production build | ✅ |

## 9. Phase 3 test results (12 Dec 2026, throwaway test copy, then deleted)

| Test | Result |
|---|---|
| 35 automated tests (13 new SME: every ratio, DSCR, flags, missing data, derived totals, unbalanced sheet, negative equity, 6-month annualising) | ✅ 35/35 |
| [SAMPLE] Harimau Trading on screen matches the hand calculation (EBITDA 320,000; DSCR 2.87× → 1.24×; current ratio 1.56×; debtor days 93) | ✅ |
| Red flags shown: DSCR below 1.25×, slow collection, profit without cash | ✅ |
| "abc" and a negative cost of sales are refused with a clear message | ✅ |
| 6-month unaudited period that doesn't balance → balance-sheet error, missing items named, annualised, result **Provisional** | ✅ |
| Facility with no instalment → DSCR not calculated and flagged | ✅ |
| Delete a period asks to confirm first; cancel keeps it | ✅ |
| SME snapshot saved to history with ratios and DSCR | ✅ |
| Company facilities stay off the Director DSR; Personal Loan case unchanged (57.89%) | ✅ |
| Remove sample data also removes its statements and facilities (0 rows left) | ✅ |
| Production build | ✅ |

## 10. Phase 4 test results (12 Dec 2026, throwaway test copy, then deleted)

| Test | Result |
|---|---|
| 58 automated tests (23 new: amount parsing, file-type check, real offline OCR of a synthetic payslip, synthetic PDF statements, RM'000, Malay labels, bank reconciliation, "never guesses" cases) | ✅ 58/58 |
| File that is not really a PDF (renamed) → refused | ✅ |
| Synthetic payslip photo → OCR 94%, all 11 values correct, cross-check passed | ✅ |
| "abc" refused; an edited value is marked "Confirmed (edited) · read as …" | ✅ |
| Bulk confirm skips values that were rejected or need careful checking | ✅ |
| Payslip → income line on the DSR tab; applying twice warns first | ✅ |
| Synthetic financial statement PDF → all 23 figures and the year-end read correctly (note numbers ignored, brackets handled) | ✅ |
| Apply to an existing year: "0 added, 1 replaced" (only the edited revenue changed); duplicate new year refused | ✅ |
| Blurred low-quality image (OCR 2%) → no values proposed, clear warning | ✅ |
| Same file uploaded again under another name → refused | ✅ |
| Document file signed out → sent to login; forged session cookie → 401 refused | ✅ |
| Delete document and Remove sample data → files removed from disk, audit trail kept | ✅ |
| App force-closed → database recovers fully on next start (integrity check OK) | ✅ |
| Production build | ✅ |

## 11. Phase 5 test results (12 Dec 2026, throwaway test copy, then deleted)

| Test | Result |
|---|---|
| 85 automated tests (27 new: conduct parsing, bands, "not checked" never clean, cross-check, every DSR/SME/credit message has 中文, IC masking, EN/中文/bilingual report content, real PDF rendering read back, missing glyph fix) | ✅ 85/85 |
| [SAMPLE] CCRIS: 4 facilities, RM 445,000 limits, RM 378,500 outstanding, RM 2,750/month, worst arrears 1 month, card usage 53.33%, band "Watch" | ✅ |
| Credit snapshot saved to history and shown in the history list | ✅ |
| PDF in English, 中文 and bilingual: figures match the tested engine (RM 1,104.17; DSR 40.78% → 57.89%; max RM 85,358.49) | ✅ |
| 中文 PDF: every heading, label and flag in Chinese; notes printed only in their own language | ✅ |
| IC masked by default; SYNTHETIC banner and watermark on every page; disclaimer says approval is not guaranteed | ✅ |
| SME bilingual PDF: 2-year ratios, DSCR 2.87× → 1.24×, red flags, "No income has been entered" listed as information still needed | ✅ |
| Found and fixed during testing: a long bold value overlapped the next row; "1 months"; the minus sign printed as a gap; a director with no income was reported as "negative disposable income" (now: income missing) | ✅ fixed and retested |
| PDF download: signed in → PDF (no-store); signed out → login; forged cookie → 401; unknown report → 404 | ✅ |
| Remove sample data → all report PDFs deleted from disk (0 left) | ✅ |
| Production build | ✅ |

## 12. Phase 6 test results (12 Dec 2026, throwaway production copy, then deleted)

| Test | Result |
|---|---|
| 110 automated tests (25 new: every draft type in EN and 中文, placeholders for missing data, approval-promise checker, phone numbers; backup round trip, wrong password, a changed byte anywhere, truncated file, path-escape attempt) | ✅ 110/110 |
| SME document request (EN): exactly the 3 ticked SME documents, [your name] placeholder flagged, WhatsApp link off for sample customer | ✅ |
| "I have sent this" refused while [placeholders] remain; accepted after filling in | ✅ |
| Edit adding "you are guaranteed approval" → refused | ✅ |
| "Bank approved" on a case still collecting documents → refused | ✅ |
| 中文 indicative repayment: RM 50,000 · 60个月（5年）· 6.5% 平息 → RM 1,104.17, "不保证获得批核" | ✅ |
| Backup: mismatched passwords refused; created with DB + PDFs; downloaded file contains no readable names, PDF or database text | ✅ |
| Non-backup file uploaded → refused; real backup uploaded ("USB copy") → listed, nothing restored yet | ✅ |
| Backup download/upload with a forged session cookie → 401 | ✅ |
| Deleted all data → restore with wrong password refused; "restore" in lower case refused | ✅ |
| Restore: customers, cases, sent draft and both PDF reports back; safety backup created; signed out and signed back in; no temp folders left | ✅ |
| Password change: wrong current password refused; change works and keeps this browser signed in | ✅ |
| Production pages carry a strict Content-Security-Policy | ✅ |
| Found and fixed during testing: a form submitted before the page finished loading caused a server error ("Origin: null" from the old Referrer-Policy). Now `same-origin`; retested with a plain form post | ✅ fixed and retested |
| Production build | ✅ |

## Still open
- **Your own DSR rule:** the "Starting default (please edit)" rule set is a placeholder. Tell me your rule, or edit it under **DSR rules**, before using results with customers.
- The dependency audit flags PostCSS inside Next.js 15 (build-time only, not reachable in this app). Fixing it needs a Next.js 16 upgrade; see `docs/SECURITY.md`.
- The old `supabase/` folder is from the first plan and is not used. It holds no data and can be deleted.

See `docs/SCHEMA.md` for the documented database schema.
