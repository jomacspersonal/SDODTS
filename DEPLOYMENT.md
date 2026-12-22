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
3. Install and build:
   ```powershell
   npm install
   npm run db:generate
   npm run db:deploy
   npm run build
   ```
4. Start API (production):
   ```powershell
   npm run start -w server
   ```
5. Serve web build (`web/dist`) via IIS/reverse proxy, or a static server. Proxy `/api` to `http://127.0.0.1:3000`.

## 3) First-run security (important)
- Change default passwords immediately.
- The app now supports **forced password change** (`mustChangePassword`).
  - New users created by admin require password change.
  - Admin password resets require password change on next login.
- Recommended: set `mustChangePassword=true` for all seeded/default accounts before go-live.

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

## 5) ARTA / Audit notes
- Audit logs are recorded for key document/admin actions (`audit_logs`).
- ARTA SLA starter is enabled per document type (`slaDays`, calendar-day due date/status).
- Before full ARTA reporting rollout, confirm:
  - SLA days per document type
  - start/pause/stop rules
  - official working-days/holiday policy

## 6) Go-live QA checklist
- Login as OSDS, CID, SGOD, school, admin/super admin.
- School creates/submits document to OSDS.
- OSDS routes (single + ACTION SLIP multi-destination).
- Destination receives, forwards, completes, archives.
- Confirm overdue alerts and SLA badges.
- Confirm audit log entries are created.
- Confirm password reset forces password change.
- Confirm backup file is created and restore test works.
