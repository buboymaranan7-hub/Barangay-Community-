# Kalinga

**An Integrated Barangay Management and Community Services Information System**

Kalinga expands the original Barangay Lost and Found application into a single web portal for residents, barangay staff, and administrators. It uses Node.js, Express, Turso/libSQL (`@libsql/client`), HTML, CSS, and browser JavaScript.

## Included modules

- Resident registration/login, Turso-backed remembered sessions, password change, and account recovery settings.
- Existing Lost and Found feed, image uploads, admin approval queue, comments, claims, private messages, notifications, and undo actions.
- Barangay announcements with categories and priority levels.
- Editable barangay profile, Facebook/Instagram/website links, and emergency, barangay, police, and health hotlines.
- Confidential incident reports and mediation-date requests. Reports are visible to the reporting resident and authorized staff/admin only.
- Document and service appointment requests for Barangay Clearance, Certificate of Indigency, Residency, and other services. The app prevents two active requests from reserving the same date/time.
- Community concerns and service requests with optional photo uploads and staff status/response updates.
- Community groups, membership, and group discussions.
- TODA/tricycle availability maintained by authorized staff/admin.
- Staff profiles, availability schedules, and clock-in/clock-out records.
- Ayuda/food assistance beneficiary records, unique reference codes, one-time claim requests, and staff identity verification before marking a stub claimed.

## Requirements

- Node.js 20 or newer (Node.js 22 LTS recommended)
- npm
- A modern browser

## Windows setup

1. Extract the ZIP and open the project folder in VS Code.
2. Create a Turso database and copy its database URL and authentication token.
3. Open Terminal in the project folder. If PowerShell blocks `npm.ps1`, use `npm.cmd`.
4. Install dependencies:

   ```powershell
   npm.cmd install
   ```

5. Create `.env` from the template:

   ```powershell
   Copy-Item .env.example .env
   ```

6. Open `.env`. Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, a strong unique `SESSION_SECRET`, and change `ADMIN_PASSWORD`. Keep `.env` private.
7. Migrate the existing SQLite data into Turso (see the migration section below) before starting the application.
8. Start the application:

   ```powershell
   npm.cmd start
   ```

9. Open `http://localhost:3000`.

If port 3000 is already in use, close the other server window or change `PORT` in `.env`.

## Administrator account

The migrated database should contain the existing `Barangay Admin` account, so the sample `ADMIN_NAME` matches it. When upgrading that database, the existing administrator password is preserved. If starting with a fresh database, the account is created using `ADMIN_NAME` and `ADMIN_PASSWORD`. To intentionally reset an existing administrator password from `.env`, set `ADMIN_RESET_PASSWORD=true` for one startup, then change it back to `false`. Keep `.env` private.

## Staff accounts

1. A staff member first needs an existing resident account.
2. Sign in as administrator and open **Users**. The user cards display the account ID.
3. Open **Staff Portal**, enter that account ID and the staff position, then grant staff access.
4. The staff member should log out and log in again so the new staff role is loaded into the session.
5. Staff can then record attendance and post their own availability. Staff permissions are separate from administrator permissions.

## Important workflows

### Announcements and contact information

Administrators can publish, edit, and delete announcements. The same page contains the editable barangay name/address, social media URLs, and hotline numbers. Only publish verified official contact information.

### Incident reports

Residents can submit a confidential report and preferred mediation date. Reports are not shown in the public feed. Authorized staff can update the status. This is not an emergency dispatch tool; urgent safety matters should be directed to the appropriate emergency service.

### Document appointments

Residents submit their name, address, contact number, requested document/service, purpose, and preferred date/time. Staff can approve, reject, mark ready, or mark released. The prototype reserves an active appointment time globally; it does not yet calculate live office capacity or staff-specific appointment slots.

### Community concerns

Residents can submit a concern, location, description, and optional photo. Staff can assign a status and response. Uploaded photos are stored in `uploads/`.

### Transportation

Staff/admin enter the TODA name, available units, and total units. Citizens can view the latest reported figures. The count is only as current as the latest update and is not a live GPS/dispatch tracker.

### Ayuda and food assistance

Administrators add eligible beneficiaries to a program. The system generates a unique reference code. A resident submits the code to request a claim; it is **not** marked claimed at that point. Authorized staff must compare the claimant's identity with the official beneficiary record in person, then verify or reject the request. A verified stub cannot be claimed again. Do not store government ID numbers or ID photos in this prototype.

## Turso setup and existing SQLite data migration

The application now uses `@libsql/client` and Turso. Configure `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `.env` before starting the server. The original `data/barangay-lost-found.sqlite` file is retained as the source database and is not modified by the application.

To transfer the existing SQLite records into Turso:

1. Stop the old application and make a separate backup of the entire project folder, including `data/` and `uploads/`.
2. Create a Turso database and set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `.env`.
3. From the project folder, run `npm install`.
4. Run `npm run migrate:data`. To use another source database path, run `npm run migrate:data -- "C:\path\to\barangay-lost-found.sqlite"`.
5. Review the row counts reported by the migration script, then run `npm start`.

The migration utility initializes the current application schema on Turso, then copies records (including user password hashes and existing session rows) from the SQLite source into the matching tables. It preserves primary keys and uses primary-key upserts so rerunning the migration does not delete parent rows. It is safe to rerun for a retry, but keep the original SQLite database and a separate backup until the migrated application has been verified. Uploaded image/document files remain in `uploads/` and must be deployed alongside the application; they are not stored in SQLite/Turso.

### Database implementation note

Existing route handlers and their endpoint contracts are retained. A small worker-thread compatibility adapter executes their existing prepared-statement calls through `@libsql/client` on a dedicated worker, so the route logic, authorization checks, and synchronous transaction callback structure remain intact while database storage moves to Turso. Each transaction callback is executed inside a libSQL write transaction. The worker bridge is synchronous from the route's perspective; this avoids a risky blanket rewrite of more than 100 routes and middleware functions. For production systems with high concurrency, the routes should later be refactored to native async/await queries to avoid blocking the Express event loop during remote database round trips.

Turso data snapshots created before destructive Ayuda program deletion are JSON logical exports under `backups/`, not native SQLite database files. Protect this folder because it can contain personal data.

## Project structure

```text
kalinga/
├── public/                 # HTML, CSS, browser JavaScript, background assets
├── workers/                # Existing worker-thread filter
├── uploads/                # Existing and new uploaded images
├── data/                   # Original SQLite source database (migration input)
├── .env.example
├── db.js                   # Existing + additive schema applied to Turso
├── libsql-db.js            # Turso/libSQL database adapter
├── libsql-worker.js        # Worker that runs @libsql/client requests
├── libsql-session-store.js # Turso-backed session persistence
├── migrate-sqlite-to-turso.js # Existing SQLite data migration
├── server.js               # Express API and role checks
├── structures.js           # Existing data structures
├── parallel.js             # Existing worker-thread integration
├── package.json
└── README.md
```

## Prototype limitations and deployment notes

This is an educational/local prototype, not a production-ready government system. Before public deployment, add HTTPS, CSRF protection, rate limiting, a production session store with appropriate scaling, strict upload signature validation/image re-encoding, audit logs, backups, access reviews, and a documented privacy/retention policy. Confirm applicable barangay and Philippine privacy requirements with the responsible officials. Attendance clock events are application timestamps and should not be treated as tamper-proof proof of physical presence. Beneficiary identity verification must remain a human staff process.

Community registration is name-and-password based in this existing project; a name alone does not prove residency or identity. For real use, add a barangay-approved registration and verification process.

## Ayuda Assistance enhancements

The Ayuda module now includes:
- Assistance program setup with category, description, distribution date/time/location, budget, and optional automatic public announcement.
- Bulk beneficiary registration (one name per line), unique private reference codes, and duplicate checks within each program.
- Beneficiary search by name, reference code, or household reference, plus claim-status filtering.
- Separate eligibility status (eligible, pending, ineligible) and claim status (eligible, pending verification, claimed).
- Staff verification records and distribution audit history.
- Printable beneficiary/claim stubs from the beneficiary directory.
- Per-program counts for registered, eligible, pending, and distributed beneficiaries.

Automatic announcements are published only when the auto-announcement option is checked and a distribution date is supplied. Public announcements contain schedule information only; private beneficiary names and claim reference codes are not posted.

For a fresh setup, open PowerShell in the folder containing `package.json`, then run `npm.cmd install` and `npm.cmd start`. Open `http://localhost:3000`.


## Ayuda identity verification and private claim stubs

The Ayuda resident flow no longer asks residents to enter a reference number. A logged-in resident selects an assistance program, enters the name shown in the approved public announcement, selects an ID type, and uploads an ID image. The browser attempts OCR using Tesseract.js; OCR is only a text-reading aid and is not treated as proof of identity. Authorized staff must compare the uploaded ID with the approved beneficiary record and approve or reject the request.

After staff approval, the claimant can open **My Verified Claim Stub** and print their private reference number. Reference numbers are not included in public announcements or resident-facing beneficiary lists. The administrator's protected directory continues to display private codes for administrative purposes.

When automatic announcements are enabled, the public announcement is updated after bulk beneficiary registration with beneficiary names only, plus the schedule and instructions. Do not publish ID numbers, contact details, household references, or claim reference numbers. Publishing beneficiary names can still reveal personal information; obtain the appropriate consent/authority and follow the barangay's privacy policy.

Uploaded ID images are stored in the private `uploads` folder and are served only through an authenticated staff endpoint while a request is pending. The image file is deleted after staff review. Configure secure backups, HTTPS, access controls, and a retention policy before using this with real resident IDs.


## Latest Ayuda interface updates
- Standardized text fields, dropdowns, text areas, and action buttons in the Ayuda section.
- Added a modern upload-ID presentation.
- Removed the allocated-budget field from the program setup form.
- Saving an assistance program now automatically creates or updates its public Ayuda announcement.
- Registering eligible beneficiaries updates the same program announcement with the participant names.
- Announcement heading format: `PROGRAM NAME (DATE TIME)` followed by `ELIGIBLE PARTICIPANTS:` and the names.
- Public announcements do not include private claim reference numbers or ID information.

Run `npm.cmd install` and `npm.cmd start` from the folder containing `package.json`.


## Ayuda Assistance updates

The Ayuda module now groups program setup, bulk registration, beneficiary directory, verification requests, claim-stub tracking, and distribution history into clearer sections. Staff and administrators can update stub/distribution status, including in-person collection at the Barangay Hall. The private claim stub is formatted for browser printing or saving as PDF.

Deleting a program is administrator-only and requires confirmation in the interface. Before removal, the server creates a separate JSON logical snapshot of the Turso database in the project's `backups/` directory. The deletion removes the program, its beneficiaries, related verification requests/audit rows, and its Ayuda announcement. Keep the `backups/` directory protected and include it in the normal server backup routine.

### Ayuda administration interface updates

The Ayuda admin and staff workspaces are organized into blue icon tabs instead of numbered sections. Administrators can open **Programs & Claimants**, choose a program, and approve or reject each registered claimant. New bulk registrations begin in **Pending approval** until an administrator makes a decision. The Beneficiary Directory searches by name/reference/household and filters by approval status. The main sidebar navigation has its own vertical scroll area on shorter screens so all modules remain reachable.


## Recent Ayuda, Announcements, Transportation, and Community Group Improvements

- Ayuda identity submissions are accepted even when the submitted name does not exactly match the program list. Unmatched submissions create a pending beneficiary record for manual staff/admin review; identity verification and eligibility approval remain separate decisions. The ID form clears when the user navigates away, hides the browser tab, or logs out.
- Logging out asks for confirmation.
- Admin announcements support photo and document attachments, official advisory links, emergency types, severity, pinning, and expiration. Expired announcements are automatically excluded from the active feed. Publishing sends in-app notifications to registered users.
- Emergency announcements are visually highlighted, with Critical alerts receiving the strongest emphasis and automatic pinning.
- TODA records include available/occupied counts, update timestamps, contact details, routes, estimated waiting times, terminal addresses/map links, and availability history. An assigned representative can update their own terminal record.
- Community groups support join requests and approvals, group profile photos, group announcements, image/document sharing, event scheduling, group search, reactions, inappropriate-content reports, member removal, and moderator assignment.

