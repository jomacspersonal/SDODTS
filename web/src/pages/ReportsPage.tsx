import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpDown, CalendarDays, ChevronDown, ChevronRight, Layers3, Search, X } from 'lucide-react'
import OfficeBadge from '../components/OfficeBadge'
import { api } from '../lib/api'
import type { OfficeSummaryResponse, TypeCount } from '../lib/types'
import { OfficeReport, StatCards } from './OfficeReportPage'

const KIND_OPTIONS = [
  { value: 'DIVISION_OFFICE', label: 'Division offices' },
  { value: 'SCHOOL', label: 'Schools' },
  { value: 'ALL', label: 'All' },
] as const
type KindFilter = (typeof KIND_OPTIONS)[number]['value']
type SortKey = 'name' | 'received' | 'routed' | 'onHand' | 'awaiting'

type BreakdownRow = { type: string; received: number; routed: number }

function combineTypes(received: TypeCount[], routed: TypeCount[]): BreakdownRow[] {
  const rows = new Map<string, BreakdownRow>()
  for (const { type, count } of received) rows.set(type, { type, received: count, routed: 0 })
  for (const { type, count } of routed) {
    const row = rows.get(type) ?? { type, received: 0, routed: 0 }
    row.routed = count
    rows.set(type, row)
  }
  return [...rows.values()].sort((a, b) => b.received + b.routed - (a.received + a.routed) || a.type.localeCompare(b.type))
}

function TypePills({ received, routed }: { received: TypeCount[]; routed: TypeCount[] }) {
  const rows = combineTypes(received, routed).slice(0, 3)
  if (rows.length === 0) return <span className="text-xs text-slate-400">No activity</span>
  return (
    <div className="flex flex-wrap gap-1.5">
      {rows.map((row) => (
        <span key={row.type} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200" title={`${row.type}: ${row.received} received, ${row.routed} routed`}>
          <span className="max-w-[140px] truncate">{row.type}</span>
          <span className="text-slate-500">{row.received + row.routed}</span>
        </span>
      ))}
      {combineTypes(received, routed).length > 3 && (
        <span className="rounded-full bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 ring-1 ring-sky-100">+{combineTypes(received, routed).length - 3} more</span>
      )}
    </div>
  )
}

function CountLink({ officeId, kind, type, count }: { officeId: number; kind: 'received' | 'routed'; type: string; count: number }) {
  if (!count) return <span className="text-slate-300">0</span>
  return (
    <Link
      to={`/reports/offices/${officeId}?kind=${kind}&docType=${encodeURIComponent(type)}`}
      onClick={(event) => event.stopPropagation()}
      className="font-semibold text-sky-700 hover:underline"
      title={`View ${count} ${kind} ${type} document(s)`}
    >
      {count.toLocaleString()}
    </Link>
  )
}

function OfficeTypeBreakdown({ officeId, received, routed }: { officeId: number; received: TypeCount[]; routed: TypeCount[] }) {
  const rows = combineTypes(received, routed)
  if (rows.length === 0) return <p className="px-4 py-4 text-sm text-slate-500">No received or routed documents recorded for this office yet.</p>
  return (
    <div className="max-h-72 overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2 text-left font-semibold">Document type</th>
            <th className="px-4 py-2 text-right font-semibold">Received</th>
            <th className="px-4 py-2 text-right font-semibold">Routed out</th>
            <th className="px-4 py-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="px-4 py-2 font-medium text-slate-700">{row.type}</td>
              <td className="px-4 py-2 text-right tabular-nums"><CountLink officeId={officeId} kind="received" type={row.type} count={row.received} /></td>
              <td className="px-4 py-2 text-right tabular-nums"><CountLink officeId={officeId} kind="routed" type={row.type} count={row.routed} /></td>
              <td className="px-4 py-2 text-right tabular-nums font-semibold text-slate-800">{(row.received + row.routed).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}


function ComplianceReport() {
  const [year, setYear] = useState(new Date().getFullYear())
  const { data, isLoading, error } = useQuery({
    queryKey: ['reports','compliance',year],
    queryFn: () => api<any>(`/reports/compliance?year=${year}`),
  })
  const rows = data?.rows ?? []
  const totals = data?.totals
  return (
    <section className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm print:border-0 print:shadow-none">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:p-5 sm:flex-row sm:items-end sm:justify-between print:border-b print:p-0 print:pb-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">ARTA / SLA compliance report</h2>
          <p className="mt-1 text-sm text-slate-500">SLA starts when routed/arrived. Excludes weekends and configured holidays. No pause/stop rules applied.</p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <label className="text-sm text-slate-600">Year</label>
          <input type="number" value={year} onChange={(e)=>setYear(Number(e.target.value)||new Date().getFullYear())} className="w-28 rounded-lg border border-slate-300 px-2 py-2 text-sm" />
          <button onClick={()=>window.print()} className="rounded-lg bg-sky-800 px-3 py-2 text-sm font-medium text-white hover:bg-sky-900">Print</button>
        </div>
      </div>
      {isLoading && <p className="p-4 text-sm text-slate-500">Loading...</p>}
      {error && <p className="p-4 text-sm text-red-600">Failed to load compliance report.</p>}
      {!isLoading && !error && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                {['Office','Received','Completed on time','Completed late','Pending on time','Pending overdue','No SLA'].map((h,i)=> (
                  <th key={h} className={`px-3 py-3 text-xs font-semibold uppercase tracking-wider ${i===0?'text-left':'text-right'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r:any, idx:number)=> (
                <tr key={r.officeId} className={idx%2===0?'bg-white':'bg-slate-50'}>
                  <td className="border-b border-slate-100 px-3 py-2.5 font-medium text-slate-700">{r.code} <span className="font-normal text-slate-500">- {r.name}</span></td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums">{r.received}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-emerald-700">{r.completedOnTime}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-rose-700">{r.completedLate}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums">{r.pendingOnTime}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-amber-700">{r.pendingOverdue}</td>
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-500">{r.noSla}</td>
                </tr>
              ))}
              {rows.length===0 && <tr><td colSpan={7} className="px-3 py-4 text-sm text-slate-500">No routed/received records for this year.</td></tr>}
            </tbody>
            {totals && (
              <tfoot className="bg-slate-100 font-semibold text-slate-800">
                <tr>
                  <td className="px-3 py-3">Total</td>
                  <td className="px-3 py-3 text-right tabular-nums">{totals.received}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{totals.completedOnTime}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-rose-700">{totals.completedLate}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{totals.pendingOnTime}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-amber-700">{totals.pendingOverdue}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{totals.noSla}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  )
}
export default function ReportsPage() {
  const [kind, setKind] = useState<KindFilter>('DIVISION_OFFICE')
  const [expanded, setExpanded] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('received')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')
  const navigate = useNavigate()

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reports', 'offices', kind],
    queryFn: () => api<OfficeSummaryResponse>(`/reports/offices?kind=${kind}`),
  })

  const offices = data?.offices ?? []
  const totals = data?.totals
  const typeRows = totals ? combineTypes(totals.receivedByType ?? [], totals.routedByType ?? []) : []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = offices.filter((o) => !q || o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q))
    list.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1
      if (sortBy === 'name') return dir * a.name.localeCompare(b.name)
      return dir * ((a[sortBy] as number) - (b[sortBy] as number)) || a.name.localeCompare(b.name)
    })
    return list
  }, [offices, search, sortBy, sortDir])

  function toggleSort(key: SortKey) {
    if (sortBy === key) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    else { setSortBy(key); setSortDir(key === 'name' ? 'asc' : 'desc') }
  }

  if (isLoading) return <p className="text-sm text-slate-500">Loading office summary…</p>
  if (isError) return <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error instanceof Error ? error.message : 'Unable to load the office summary.'}</p>
  if (offices.length === 1) return <OfficeReport summary={offices[0]} />

  const scopeLabel = kind === 'ALL' ? 'All offices and schools' : kind === 'SCHOOL' ? 'Schools' : 'Division offices'

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Office summary</h1>
          <p className="mt-1 text-sm text-slate-500">See how many documents each office received and routed, including document type. Open an office for full details.</p>
        </div>
        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Summary scope">
          {KIND_OPTIONS.map((option) => (
            <button key={option.value} onClick={() => { setKind(option.value); setExpanded(null) }} className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${kind === option.value ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-sky-50 hover:text-sky-800'}`}>
              {option.label}
            </button>
          ))}
          <Link to="/reports" className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900">
            <CalendarDays size={16} /> Monthly summary
          </Link>
        </nav>
      </div>

      {totals && (
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Totals · {scopeLabel}</p>
            <p className="text-xs text-slate-400">{offices.length} office{offices.length === 1 ? '' : 's'}</p>
          </div>
          <StatCards summary={totals} />
        </div>
      )}

      {typeRows.length > 0 && (
        <section className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start gap-3 border-b border-slate-200 p-4 sm:p-5">
            <span className="rounded-lg bg-indigo-50 p-2 text-indigo-700"><Layers3 size={18} /></span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Received &amp; routed by document type</h2>
              <p className="mt-1 text-sm text-slate-500">Totals for {scopeLabel.toLowerCase()}. Expand an office below for its own type breakdown.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-slate-800 text-white">
                <tr>
                  {['Document type', 'Received', 'Routed out', 'Total'].map((header, index) => (
                    <th key={header} className={`px-3 py-3 text-xs font-semibold uppercase tracking-wider ${index === 0 ? 'text-left' : 'text-right'}`}>{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {typeRows.map((row, index) => (
                  <tr key={row.type} className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                    <td className="border-b border-slate-100 px-3 py-2.5 font-medium text-slate-700">{row.type}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-700">{row.received.toLocaleString()}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-700">{row.routed.toLocaleString()}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-slate-800">{(row.received + row.routed).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-semibold text-slate-800">
                <tr>
                  <td className="px-3 py-3">Total</td>
                  <td className="px-3 py-3 text-right tabular-nums">{(totals?.received ?? 0).toLocaleString()}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{(totals?.routed ?? 0).toLocaleString()}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{((totals?.received ?? 0) + (totals?.routed ?? 0)).toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      <ComplianceReport />

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Per-office breakdown</h2>
            <p className="mt-1 text-sm text-slate-500">Top document types are shown per office. Expand a row for the full type breakdown, or open the office for document details.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative block">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search office..." className="w-56 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
              {search && <button type="button" onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={14} /></button>}
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600">
              <ArrowUpDown size={14} className="text-slate-400" />
              <span className="text-slate-500">Sort</span>
              <select value={`${sortBy}:${sortDir}`} onChange={(e) => { const [k, d] = e.target.value.split(':') as [SortKey, 'asc' | 'desc']; setSortBy(k); setSortDir(d) }} className="bg-transparent font-medium text-slate-700 outline-none">
                <option value="received:desc">Most received</option>
                <option value="routed:desc">Most routed</option>
                <option value="onHand:desc">Most on hand</option>
                <option value="awaiting:desc">Most awaiting</option>
                <option value="name:asc">Name A–Z</option>
                <option value="name:desc">Name Z–A</option>
              </select>
            </label>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="m-4 rounded-lg bg-slate-50 px-4 py-8 text-center">
            <p className="font-medium text-slate-700">No offices match “{search}”</p>
            <p className="mt-1 text-sm text-slate-500">Try a different office name or code.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-separate border-spacing-0 text-sm">
              <thead className="bg-slate-800 text-white">
                <tr>
                  {[
                    { label: 'Office / school', key: 'name' as const, align: 'left' },
                    { label: 'Received', key: 'received' as const, align: 'right' },
                    { label: 'Routed out', key: 'routed' as const, align: 'right' },
                    { label: 'On hand', key: 'onHand' as const, align: 'right' },
                    { label: 'Awaiting', key: 'awaiting' as const, align: 'right' },
                    { label: 'Top document types', key: null, align: 'left' },
                    { label: 'Details', key: null, align: 'right' },
                  ].map((header) => (
                    <th key={header.label} className={`border-b border-slate-700 px-3 py-3 text-xs font-semibold uppercase tracking-wider ${header.align === 'right' ? 'text-right' : 'text-left'}`}>
                      {header.key ? (
                        <button type="button" onClick={() => toggleSort(header.key!)} className="inline-flex items-center gap-1 hover:text-sky-200">
                          {header.label}
                          <ArrowUpDown size={12} className={sortBy === header.key ? 'text-sky-300' : 'text-slate-400'} />
                        </button>
                      ) : header.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((office, index) => {
                  const expandedRow = expanded === office.id
                  const rowTone = index % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                  const typeCount = combineTypes(office.receivedByType ?? [], office.routedByType ?? []).length
                  return (
                    <FragmentRows key={office.id} office={office} rowTone={rowTone} expandedRow={expandedRow} typeCount={typeCount} onToggle={() => setExpanded((c) => (c === office.id ? null : office.id))} onOpen={() => navigate(`/reports/offices/${office.id}`)} />
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
          Showing {filtered.length} of {offices.length} {scopeLabel.toLowerCase()}.
        </div>
      </section>
    </div>
  )
}

function FragmentRows({ office, rowTone, expandedRow, typeCount, onToggle, onOpen }: {
  office: OfficeSummaryResponse['offices'][number]
  rowTone: string
  expandedRow: boolean
  typeCount: number
  onToggle: () => void
  onOpen: () => void
}) {
  return (
    <>
      <tr className={`transition-colors hover:bg-sky-50 ${rowTone}`}>
        <td className="border-b border-slate-100 px-3 py-3">
          <div className="flex items-center gap-2.5">
            <OfficeBadge office={office} />
            <div className="min-w-0">
              <button type="button" onClick={onOpen} className="text-left font-medium text-slate-800 hover:text-sky-800 hover:underline">{office.name}</button>
              <p className="text-xs text-slate-400">{office.code}</p>
            </div>
          </div>
        </td>
        <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums font-semibold text-slate-800">{office.received.toLocaleString()}</td>
        <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">{office.routed.toLocaleString()}</td>
        <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">{office.onHand.toLocaleString()}</td>
        <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">{office.awaiting.toLocaleString()}</td>
        <td className="border-b border-slate-100 px-3 py-3">
          <div className="flex items-center gap-2">
            <TypePills received={office.receivedByType ?? []} routed={office.routedByType ?? []} />
            {typeCount > 0 && (
              <button type="button" onClick={onToggle} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50" aria-expanded={expandedRow}>
                {expandedRow ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {expandedRow ? 'Hide' : `All ${typeCount}`}
              </button>
            )}
          </div>
        </td>
        <td className="border-b border-slate-100 px-3 py-3 text-right">
          <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-800">
            Open
          </button>
        </td>
      </tr>
      {expandedRow && (
        <tr className={rowTone}>
          <td colSpan={7} className="border-b border-slate-200 px-4 py-4">
            <div className="rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
                <p className="text-sm font-semibold text-slate-800">Document types — {office.name} <span className="font-normal text-slate-400">({office.code})</span></p>
                <p className="text-xs text-slate-500">Click a count to view those documents</p>
              </div>
              <OfficeTypeBreakdown officeId={office.id} received={office.receivedByType ?? []} routed={office.routedByType ?? []} />
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
