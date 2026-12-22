export type SlaInfo = {
  slaDays: number | null
  dueAt: string | null
  status: 'NO_SLA' | 'ON_TIME' | 'DUE_SOON' | 'OVERDUE' | 'COMPLETED_ON_TIME' | 'COMPLETED_LATE'
  daysLeft: number | null
}

function ymd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function isWorkingDay(d: Date, holidays: Set<string>): boolean {
  const dow = d.getDay()
  if (dow === 0 || dow === 6) return false
  return !holidays.has(ymd(d))
}

export function addWorkingDays(start: Date, days: number, holidays: Set<string> = new Set()): Date {
  const d = new Date(start)
  d.setHours(0, 0, 0, 0)
  let remaining = Math.max(0, Math.floor(days))
  // Move forward by N working days. Weekends/holidays are skipped.
  while (remaining > 0) {
    d.setDate(d.getDate() + 1)
    if (isWorkingDay(d, holidays)) remaining -= 1
  }
  // Due at end of the due working day (local time).
  d.setHours(23, 59, 59, 999)
  return d
}

export function countWorkingDaysLeft(from: Date, due: Date, holidays: Set<string> = new Set()): number {
  const a = new Date(from)
  a.setHours(0, 0, 0, 0)
  const b = new Date(due)
  b.setHours(0, 0, 0, 0)
  if (a.getTime() === b.getTime()) return 0
  const dir = a < b ? 1 : -1
  let cur = new Date(a)
  let count = 0
  while ((dir === 1 && cur < b) || (dir === -1 && cur > b)) {
    cur.setDate(cur.getDate() + dir)
    if (isWorkingDay(cur, holidays)) count += dir
  }
  return count
}

export function computeSla(input: {
  docDate: Date | string
  createdAt?: Date | string
  completedAt?: Date | string | null
  archivedAt?: Date | string | null
  status?: string
  slaDays?: number | null
  holidays?: Set<string>
}): SlaInfo {
  const slaDays = typeof input.slaDays === 'number' && input.slaDays > 0 ? input.slaDays : null
  if (!slaDays) return { slaDays: null, dueAt: null, status: 'NO_SLA', daysLeft: null }

  const start = new Date(input.docDate)
  if (Number.isNaN(start.getTime())) return { slaDays, dueAt: null, status: 'NO_SLA', daysLeft: null }
  const holidays = input.holidays ?? new Set<string>()
  const due = addWorkingDays(start, slaDays, holidays)
  const end = input.completedAt ? new Date(input.completedAt) : input.archivedAt ? new Date(input.archivedAt) : new Date()
  const msLeft = due.getTime() - end.getTime()
  const daysLeft = countWorkingDaysLeft(end, due, holidays)
  const done = input.status === 'COMPLETED' || input.status === 'ARCHIVED' || Boolean(input.completedAt || input.archivedAt)

  let status: SlaInfo['status']
  if (done) status = msLeft >= 0 ? 'COMPLETED_ON_TIME' : 'COMPLETED_LATE'
  else if (msLeft < 0) status = 'OVERDUE'
  else if (daysLeft <= 1) status = 'DUE_SOON'
  else status = 'ON_TIME'

  return { slaDays, dueAt: due.toISOString(), status, daysLeft }
}
