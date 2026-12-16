# SDO Sagay Document Tracking System (DTS)

A division-wide document tracking app for the Schools Division Office. Record documents,
assign a tracking number, route them between the division offices and the schools, and
keep a full history of every move.

**Scope:** 28 division offices and 67 schools. The division offices follow the ACTION SLIP
hierarchy: units directly under **OSDS** (ASDS, LEGAL, ICT, AOV, ACCOUNTING, BUDGET), the
units under **AOV** (HR, Property & Supply, RECORDS, CASH, PROCUREMENT), PAYROLL under
ACCOUNTING, the units under the **CID Chief** (EPS, LRMDS, ALS, PSDS), and the units under the **SGOD
Chief** (EPS, Planning & Research, M&E, HRD, Social Mobilization, Educational Facilities,
DRRM, School Health & Nutrition, Youth Formation). Most documents originate from a school
and are routed back to it. Every office and every school has its own login.

**Stack:**

- **Frontend:** React 19 + Vite 7 + TypeScript, React Router 7, TanStack Query, Tailwind CSS 4
- **Backend:** Express 5 + TypeScript
- **Database:** MySQL 8.4 LTS via Prisma
- **Auth:** local accounts (bcrypt password hash + httpOnly JWT cookie)

## How it runs

```
Staff PCs (LAN)  ──HTTP──▶  Node app (port 3000)
                              ├── serves the built React SPA
                              └── /api  ──Prisma──▶  MySQL (localhost)
```

In development the Vite dev server (port 5173) serves the UI and proxies `/api` to the
API server on port 3000. In production a single Node process serves both the built SPA
and the API.

## Project layout

```
osds-dts/
  server/            Express API + Prisma
    prisma/          schema, migrations, seed (offices, schools, accounts)
    src/             routes, auth, visibility scope, tracking number generator
  web/               React SPA
    src/pages/       Login, Dashboard, Documents, Detail, New
    src/components/  Layout, RouteDialog, badges
```

## Accounts and routing model

**Who logs in**

- One account per division office (username = office code, e.g. `legal`).
- One shared account per school (username = school code, e.g. `gles`), used by that
  school's designated staff.
- Admin and demo accounts for setup and testing.
- Accounts are local (bcrypt hash + httpOnly JWT cookie). Users belong to exactly one
  office or school, so every document action is attributed to that unit.

**Routing rules**

| Where the document is | What you can do |
|-----------------------|-----------------|
| **OSDS** | Choose **With instruction** to open the **ACTION SLIP**, or pick one of the five outcomes to route to a single office/school |
| **Any other division office** | **Forward** (first move) or **Return** (already moved) the document to one office or school, choosing **For signature / approval / Signed / Unsigned / Unsigned for processing / For revision**. No instructions |
| **A school** | Submit a new document to **OSDS only**. Schools cannot route to other schools — only division offices can route to a school |
| **Destination of a transfer** | See it in **Incoming**, click **Receive**, then act on it from **Current** |

- The five routing outcomes are the same for every division office: **For signature /
  approval, Signed, Unsigned, Unsigned for processing, For revision**. Schools submit with
  no outcome, so their transfer shows **In transit** until OSDS receives it.
- **With instruction** is a sixth status available **only when the document is at OSDS**.
  It opens the ACTION SLIP: grouped destination checkboxes and one common instruction
  checklist. The checked instructions apply to every checked destination.
- ACTION SLIP destinations: ASDS, LEGAL, ICT, ACCOUNTING, BUDGET; under **AOV** — HR,
  PROPERTY & SUPPLY, RECORDS, CASH; under the **CID Chief** — EPS, LRMDS, ALS, PSDS; under
  the **SGOD Chief** — EPS, PLANNING & RESEARCH, M&E, HRD, SOCIAL MOBILIZATION, EDUCATIONAL
  FACILITIES, DRRM, SCHOOL HEALTH AND NUTRITION, YOUTH FORMATION; and **SCHOOL HEAD**, which
  is shown as the **last group at the very bottom** of the slip.
- **AOV, CID Chief, and SGOD Chief are selectable on their own** (their heading is a
  checkbox) for documents routed only to the head. Their sub-units can still be selected
  individually, and each has its own login.
- **SCHOOL HEAD** is a single slip label that routes to **RECORDS**, the releasing section,
  and it sits at the very bottom of the ACTION SLIP.
- Each checked slip destination gets its own independent copy, all with the same content,
  instructions, and **one shared tracking number** (no `-2`/`-3` suffixes). Each copy is
  received, routed, completed, or archived separately.
- On the **Routed** tab a multi-destination route appears as **one line** with a badge for
  every destination, rather than one line per copy. The status summarises the group: the
  shared outcome when all copies agree, **Received** once every copy has been received, and
  **In transit** while any copy is still waiting.
- Instructions are hidden from every non-OSDS step and stripped from non-OSDS requests.
- The status of a document that has been received is **On hand** when it is back with the
  office/school that made it, and **Received** for any other destination. This is why a
  newly recorded document shows **On hand** rather than **Received**.
- The allowed statuses and school restrictions are enforced on the server, so the rules
  hold no matter what the browser sends.
- Archiving a document on routing is not part of the flow yet; it can be added later.

**Document tabs**

Every office and school works from four tabs. The **dashboard** is the main entry point and
links to each tab, so there is no separate Documents item in the top navigation:

| Tab | Shows |
|-----|-------|
| **Incoming documents** | Documents transferred to your unit that are **waiting to be received** |
| **Current documents** | Documents on your desk — **On hand** if your unit made them, **Received** otherwise. The current-office column is hidden here because it is always your unit |
| **Routed** | Documents your unit has transferred out, one line per tracking number. Status reads **In transit** (or the chosen outcome) until the destination receives it, then **Received**. A multi-office ACTION SLIP route shows every destination on that single line |
| **Completed / Archived** | Documents marked completed or archived |

Routing no longer hands a document straight to the destination. The transfer lands in the
destination's **Incoming** tab, and someone there must click **Receive** before it moves to
**Current** and before it can be routed again. Any office or school can **Complete** or
**Archive** a document it currently holds; both close the document and move it to the
**Completed / Archived** tab.

**Office summary**

The **Summary** item in the top navigation reports, for each office: documents
**received**, **routed out**, **on hand now**, **awaiting receipt**, **completed**, and
**archived**. Click an office to see the actual documents behind each number, using the
**Received / Routed out / Completed / Archived** tabs.

- **OSDS and admin** see every division office, with a toggle for schools or all units.
- **Every other office or school** sees only its own summary.
- The per-office chips on the dashboard also link straight to that office's summary.
- *Received* counts documents the office has accepted; *Routed out* counts documents it has
  sent on. A document that is still waiting in Incoming is counted under *Awaiting receipt*
  and moves to *Received* once accepted.

**Monthly summary**

The **Monthly** item (or **Monthly summary** on the Summary page) shows three month-by-month
matrices for the selected year:

- **Summary of documents received** — documents accepted per month, grouped by document type.
- **Summary of documents routed per office** — documents sent out per office, by month.
- **Summary of routed status** — routed documents per outcome (signed, with instruction,
  in transit, for revision, unsigned, etc.), by month.

Use the **Year** selector to switch years. **OSDS and admin** can also narrow all three
matrices to a single office or school; everyone else is always limited to their own office.
Each matrix has a per-row total, a monthly total, and a grand total.

**Visibility**

- **OSDS and admin** see every document across the division.
- **Every other office and school** see only documents they created, currently hold, or
  have handled in the past. Detailed views and actions are scoped the same way.

> Change every default office/school password before real use — the seed passwords are
> shared and public.

## Already configured on this PC

A user-space MySQL 8.4 instance is installed, migrated, and seeded. It runs on port
**3307** because XAMPP's MySQL already occupies 3306 on this PC.

- Binaries: `C:\Users\jomac\mysql\server`
- Data: `C:\Users\jomac\mysql\data`
- Credentials (root + `dts_app`): `C:\Users\jomac\mysql\credentials.txt`
- `server/.env` already points at the `dts` database
- Starts automatically at logon via the Startup folder

Control it with:

```powershell
C:\Users\jomac\mysql\mysql-control.cmd status
C:\Users\jomac\mysql\mysql-control.cmd stop
C:\Users\jomac\mysql\mysql-control.cmd start
```

The install steps below are for a clean setup on the office server, where MySQL should run
as a proper Windows service (requires an elevated shell).

## First-time setup (Windows)

### 1. Install MySQL 8.4 LTS

Download the MySQL Installer and choose **Server only** (or Server + Shell). During setup,
set a root password and keep the default port `3306`.

### 2. Create the database and app user

Open MySQL Shell / Command Line Client as root and run:

```sql
CREATE DATABASE dts CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'dts_app'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
GRANT ALL PRIVILEGES ON dts.* TO 'dts_app'@'localhost';
FLUSH PRIVILEGES;
```

### 3. Configure environment

```powershell
Copy-Item server\.env.example server\.env
```

Edit `server/.env`:

```
DATABASE_URL="mysql://dts_app:choose-a-strong-password@127.0.0.1:3306/dts"
JWT_SECRET="paste-a-long-random-string"
PORT=3000
COOKIE_SECURE=false
```

If another MySQL instance (XAMPP, etc.) already uses 3306, either stop it or run your new
instance on 3307 and use `...@127.0.0.1:3307/dts` in `DATABASE_URL`.

### 4. Install, create tables, and seed

From the repo root:

```powershell
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
```

`db:deploy` applies the SQL migration in `server/prisma/migrations` and does not need a
shadow database. `npm run db:push` is available for quick local schema experiments, but
don't mix it with migrations on the same database.

### 5. Run in development

```powershell
npm run dev
```

- UI: http://localhost:5173
- API: http://localhost:3000

### Default accounts (change after setup)

**Division offices** — username is the lowercase office code, password `office123` (the
`records` login is the older demo account with password `records123`). A printable list is in
[`OFFICE-LOGINS.md`](OFFICE-LOGINS.md).

| Username    | Office                                              |
|-------------|-----------------------------------------------------|
| osds        | Office of the Schools Division Superintendent       |
| asds        | Assistant Schools Division Superintendent           |
| legal       | Legal Unit                                          |
| ict         | Information and Communications Technology           |
| aov         | Administrative & General Services (AOV)             |
| accounting  | Accounting Unit                                     |
| budget      | Budget Unit                                         |
| cid         | Curriculum Implementation Division (CID Chief)      |
| sgod        | School Governance and Operations Division (SGOD Chief)|
| personnel   | Human Resource Management (HR)                      |
| supply      | Property & Supply                                   |
| records     | Records Unit (password `records123`)                |
| cash        | Cash Unit                                           |
| procurement | Procurement Unit                                    |
| payroll     | Payroll Unit                                        |
| cid-eps     | Education Program Supervisor (CID)                  |
| lrmds       | Learning Resource Management and Development System |
| als         | Alternative Learning System                         |
| psds        | Public Schools District Supervisor                  |
| sgod-eps    | Education Program Supervisor (SGOD)                 |
| planning    | Planning & Research                                 |
| me          | Monitoring & Evaluation                             |
| hrd         | Human Resource Development                          |
| soc_mob     | Social Mobilization                                 |
| educ_fac    | Educational Facilities                              |
| drrm        | Disaster Risk Reduction and Management              |
| school_health | School Health and Nutrition                       |
| youth       | Youth Formation                                     |

**Schools** — username is the lowercase school code (generated from the school name,
e.g. `gles` for General Luna Elementary School), password `school123`. Run
`npm run db:seed` to print/refresh the list, or open the `offices` table to see every code.

**Demo / admin accounts:**

| Username | Password    | Role  | Office  |
|----------|-------------|-------|---------|
| admin    | admin123    | ADMIN | OSDS    |
| records  | records123  | STAFF | RECORDS |
| staff    | staff123    | STAFF | SUPPLY  |

The seed only creates/updates these accounts; it does not reset passwords you have
already changed.

## Running it for the division (local server)

1. Build once:

   ```powershell
   npm run build
   ```

2. Start the app:

   ```powershell
   npm start
   ```

   The app listens on `0.0.0.0:3000` and serves the built UI.

3. Let other PCs reach it:
   - Give the host PC a **reserved LAN IP** (DHCP reservation or static IP).
   - Allow inbound **TCP 3000** in Windows Firewall:
     ```powershell
     New-NetFirewallRule -DisplayName "SDO SAGAY DTS" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
     ```
   - Users open `http://<host-ip>:3000`.

4. Keep it running after logout/reboot with **nssm** (recommended) or PM2:

   ```powershell
   nssm install OSDS-DTS "C:\Program Files\nodejs\node.exe" "C:\Users\jomac\osds-dts\server\dist\index.js"
   nssm set OSDS-DTS AppDirectory "C:\Users\jomac\osds-dts\server"
   nssm start OSDS-DTS
   ```

## Backups

Back up the database nightly to a second drive or network share:

```powershell
mysqldump --single-transaction -u dts_app -p dts > D:\backups\dts-$(Get-Date -Format yyyyMMdd).sql
```

Schedule that command with Task Scheduler, and also back up `server/.env` and the repo
folder. Test a restore once in a while.

## Schema changes later

For a versioned change, edit `server/prisma/schema.prisma`, then create a migration with a
MySQL user that can create a shadow database:

```powershell
npm -w server exec prisma migrate dev --name describe_the_change
```

Commit the new folder under `server/prisma/migrations` and run `npm run db:deploy` on the
server. For throwaway local experiments only, `npm run db:push` applies the schema without
recording a migration.

## Notes

- This is metadata-only for now. Scanned files can be added later with a private upload
  folder served through an authenticated route, or MinIO.
- Every routing/status change is stored in `document_events`, so the history is never
  overwritten when a document moves.
- Document visibility is scoped by office/school (see **Accounts and routing model**);
  OSDS and admin see the whole division. Roles are stored on `users` so finer
  permissions can be added later.
