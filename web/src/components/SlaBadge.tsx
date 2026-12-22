import type { SlaInfo } from '../lib/types'

const MAP: Record<string, { label: string; cls: string }> = {
  ON_TIME: { label: 'On time', cls: 'bg-emerald-100 text-emerald-800' },
  DUE_SOON: { label: 'Due soon', cls: 'bg-amber-100 text-amber-800' },
  OVERDUE: { label: 'Overdue (SLA)', cls: 'bg-red-100 text-red-700' },
  COMPLETED_ON_TIME: { label: 'Within SLA', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
  COMPLETED_LATE: { label: 'Late (SLA)', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' },
}

export default function SlaBadge({ sla }: { sla?: SlaInfo | null }) {
  if (!sla || sla.status === 'NO_SLA') return null
  const m = MAP[sla.status]
  if (!m) return null
  const days = sla.daysLeft
  const extra = days === null ? '' : days < 0 ? ` ${Math.abs(days)}d late` : days === 0 ? ' today' : ` ${days}d left`
  return <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold ${m.cls}`}>{m.label}{sla.status === 'ON_TIME' || sla.status === 'DUE_SOON' || sla.status === 'OVERDUE' ? extra : ''}</span>
}
