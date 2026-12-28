# SDO Sagay DTS - Deployment / Rollout Checklist

## 1) Prerequisites (office server)
- Windows Server/PC (always on during office hours)
- Node.js LTS (same major as dev machine)
- MySQL 8.4 (or compatible 8.x) with secure root/password
- LAN access to the server (static IP recommended)

## 2) App setup
1. Copy project to server (e.g. `C:\apps\osds-dts`).
2. Create `server/.env` from `server/.env.example`:
   - `DATABASE_URL="mysql://USER:PASSWORD@127.0.0.1:3307/dts"`
   - `JWT_SECRET="<long-random-secret>"`
   - `PORT=3000`
   - `NODE_ENV=production`
   - `COOKIE_SECURE=true` (only when served over HTTPS; keep `false` for plain HTTP/LAN)
3. Install and build:
   ```powershell
   npm install
   npm run db:generate
   npm run db:deploy
   npm run build
   ```
4. Start (production, single process serves API + built web):
   ```powershell
   npm run start
   ```
   The server serves `web/dist` and the API on the same port (`PORT`, default 3000).
5. For LAN/office use, point users to `http://<server-ip>:3000`.
   If you use IIS/reverse proxy + HTTPS, proxy `/` and `/api` to `http://127.0.0.1:3000` and set `COOKIE_SECURE=true`.

## 3) First-run security (important)
- Change default passwords immediately.
- The app supports **forced password change** (`mustChangePassword`).
  - New users created by admin require password change.
  - Admin password resets require password change on next login.
- Before go-live, use **Admin → User logins → Force password change (all)** (or set `mustChangePassword=true` for seeded/default accounts).
- Do **not** commit real `.env` files.

## 4) MySQL backup / restore
### Backup (manual)
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup-db.ps1 -MysqlBin "C:\mysql\mysql-8.4.8-winx64\bin" -Port 3307 -User root -Database dts -OutDir "C:\backups\dts"
```

### Restore (test on a copy first)
```powershell
# example
mysql --host=127.0.0.1 --port=3307 --user=root -p < C:\backups\dts\dts-YYYYMMDD-HHMMSS.sql
```

### Backup policy
- Schedule daily backup (Task Scheduler).
- Keep at least 30 daily copies.
- Test restore monthly (or before rollout).

## 5) ARTA / Audit / routing notes
- Audit logs are recorded for key document/admin actions (`audit_logs`).
- ARTA SLA is **working days** (Mon–Fri, excluding configured holidays), due at end of the due working day. SLA starts when the document is **routed/arrived** at the office (fallback: created). No pause/stop-clock rules yet (except weekends/holidays).
- Load official holidays in **Admin → Holidays** (AOV can also manage holidays). Keep the holiday calendar updated yearly.
- Companion documents (OBR, Voucher, IRS, Procurement docs, Payroll, etc.) are recorded under the same tracking number and do not create duplicate document counts.
- SGOD/CID sub-units are attention-only (not routable DTS destinations); AOV sub-units remain routable for normal routing.
- Before full ARTA reporting rollout, confirm:
  - SLA days per document type
  - start/pause/stop rules
  - official working-days/holiday policy
  - breach-reason workflow (not yet implemented)
  - printable compliance report is available in Summary (verify totals/policy before audit use)

## 6) Go-live QA checklist
- Login as OSDS, CID, SGOD, school, admin/super admin.
- School creates/submits document to OSDS.
- OSDS routes (single + ACTION SLIP multi-destination).
- ACTION SLIP for SGOD/CID/AOV: chief receives one DTS copy; selected sub-units appear as For/Attention.
- Route with companion docs (e.g. Budget adds OBR, Accounting adds Voucher) and confirm they appear in history/print.
- Destination receives, forwards, completes, archives.
- Confirm overdue alerts and SLA badges (including holiday-aware due dates).
- Confirm audit log entries are created.
- Confirm password reset / force-password-change works.
- Confirm backup file is created and restore test works.

## 7) Migration note
- Fresh DB: use `npm run db:deploy`.
- If cloning a DB that was previously synced with `db:push` (dev), check migration status before `db:deploy` to avoid duplicate-column errors; mark already-applied migrations as applied only when schema matches.
