# Encore

An event ticket booking SPA for fans and organisers. Explore upcoming shows, combine filters, book multiple tickets and manage reservations. Administrators can create, edit and delete events and add capacity.

![Event catalogue](screenshots/events.png)
![Booking history](screenshots/bookings.png)
![Admin form](screenshots/admin.png)
<img src="screenshots/mobile.png" width="320" alt="Catalogue on mobile">

## Run locally

Use Node.js 24.24 or a compatible Node 24 release with node:sqlite, npm and Git. If you received a bundle, first run `git clone Sujan-Sasmal.bundle encore` and `cd encore`. From the project root run

```sh
npm ci
npm run build
npm start -- --seed
```

Open http://127.0.0.1:3000 and choose Sign up. Use an email address and a password of 8–128 characters. Vite compiles React, Tailwind and bundled fonts into dist. Express serves that directory and the API together. Rebuild after UI edits. Restart with npm start after server edits. The optional --seed flag inserts six fictional events with future dates, skipping existing codes. Use it once per fresh database.

### Administrator

Stop the server and create a new account using a private email and password. In PowerShell run

```powershell
$env:ADMIN_EMAIL = Read-Host "New admin email"
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", (Read-Host "Password" -AsSecureString)).Password
npm start -- --admin
Remove-Item Env:ADMIN_PASSWORD
Remove-Item Env:ADMIN_EMAIL
npm start
```

In Bash run

```bash
read -r -p "New admin email: " ADMIN_EMAIL
read -rs -p "Password: " ADMIN_PASSWORD
ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" npm start -- --admin
unset ADMIN_PASSWORD ADMIN_EMAIL
npm start
```

Sign out and sign in with the new account. Public registration always creates a regular user. PORT defaults to 3000. DB_FILE defaults to encore.db in the working directory. Use the same DB_FILE for setup and normal runs.

## API and decisions

Express and TypeScript use a persistent SQLite file. POST /api/auth/register and /api/auth/login accept email and password as JSON and return email, role and token. Send Authorization: Bearer <token> on all remaining routes. Passwords use scrypt with a random salt. Opaque session tokens expire after 24 hours and are stored hashed on the server. Sign out clears the tab's session storage. Tokens remain valid until expiry.

| Method | Path | Behaviour |
|---|---|---|
| GET | /api/events | Upcoming events in chronological order |
| GET | /api/events/search | Combine name, venue, category, from, to, minPrice and maxPrice |
| POST | /api/events | Admin creates an event |
| PUT | /api/events/:id | Admin replaces event details. The UI sends expectedSeats to detect stale inventory |
| DELETE | /api/events/:id | Admin removes an event without booking history |
| POST | /api/events/:id/add-seats | Admin sends {"seats":5} |
| POST | /api/events/:id/book | Send {"tickets":2} |
| GET | /api/bookings/me | Personal history with original totals |
| POST | /api/bookings/:id/cancel | Owner cancels a confirmed future booking once |

Example event body

```json
{"name":"Open Studio","code":"OS1","category":"Art","venue":"Studio 5","date":"2030-07-15T12:00:00Z","price":350.50,"seats":40}
```

Event codes are case insensitive. Dates are stored in UTC and displayed in local time. Search uses inclusive UTC calendar dates (YYYY-MM-DD). API prices are INR. Integer paise prevent rounding errors when calculating totals. BEGIN IMMEDIATE serializes inventory checks and writes for bookings and cancellations. Events with even cancelled bookings are retained for history. Editing details changes the event information visible in booking history.

This is a local assessment build. Before public deployment, add TLS, rate limits, session revocation and asynchronous password hashing. The current synchronous database and password operations target modest local traffic.

## Verification

Run npm test for API integration tests on a temporary file. Run npm run build, npx playwright install chromium and npm run ui for the browser journey. Set CHROME to an executable path to use an existing Chromium. The browser test uses a temporary server and database and refreshes screenshots. See [test report](TEST-REPORT.txt). API scenarios share one ordered fixture and should run together.

## My AI Usage

ChatGPT (Codex) read the assessment, designed the schema, wrote the tests and implementation, ran the suite, debugged browser selectors, inspected screenshots and prepared this documentation and Git history. The user selected the complete build option. The implementation was AI-generated throughout. AI-assisted commits include a co-author trailer.

The test-first workflow exposed a stale inventory problem during review. A failing regression test showed that saving an older admin form could restore seats already sold. The UI now sends the original count and the server rejects a mismatch. Browser automation also exposed ambiguous form labels. These checks improved the result, though a passing suite cannot establish production readiness. The candidate should review the code, add their own reflection and be prepared to explain the transaction boundaries and design choices.

See prompts/ for conversation material. Before submission include the full original ChatGPT export or public share link for this session and every additional session. The included visible-message copy ends before packaging and is incomplete.
