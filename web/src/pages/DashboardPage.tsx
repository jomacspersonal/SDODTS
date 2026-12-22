import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Archive, FileText, Inbox, Plus, Send } from 'lucide-react'
import { api } from '../lib/api'
import { useOffices } from '../lib/hooks'
import { useAuth } from '../auth/AuthProvider'
import StatusBadge from '../components/StatusBadge'
import type { DashboardSummary, DocumentListItem, Office } from '../lib/types'

type PerOffice = { office: Office; count: number }
type Tab = 'incoming' | 'current' | 'routed' | 'completed'

const TABS: Array<{ key: Tab; label: string; icon: typeof Inbox }> = [
  { key: 'incoming', label: 'Incoming', icon: Inbox },
  { key: 'current', label: 'Current', icon: FileText },
  { key: 'routed', label: 'Routed', icon: Send },
  { key: 'completed', label: 'Completed / Archived', icon: Archive },
]

const DIVISIONS = [
  { key: 'OSDS', label: 'OSDS', sub: 'Office of the Schools Division Superintendent' },
  { key: 'CID', label: 'CID', sub: 'Curriculum Implementation Division' },
  { key: 'SGOD', label: 'SGOD', sub: 'School Governance and Operations Division' },
] as const

function divisionKey(office: Office, byId: Map<number, Office>): 'OSDS' | 'CID' | 'SGOD' | 'OTHER' {
  let current: Office | undefined = office
  const seen = new Set<number>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    if (current.code === 'OSDS' || current.code === 'CID' || current.code === 'SGOD') return current.code
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return office.kind === 'SCHOOL' ? 'OTHER' : 'OSDS'
}

function fmtDate(iso?: string) {
  if (!iso) return '-'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString()
}

export default function DashboardPage() {
  const { user } = useAuth()
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'
  const [tab, setTab] = useState<Tab>('incoming')

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardSummary>('/dashboard/summary'),
  })
  const { data: offices } = useOffices()
  const docsQuery = useQuery({
    queryKey: ['dashboard', 'docs', tab, user?.officeId, user?.role],
    queryFn: () => api<{ items: DocumentListItem[]; total: number }>('/documents?tab=' + tab + '&page=1&pageSize=8'),
  })

  const cards = [
    { label: 'Incoming documents', value: data?.incoming ?? 0, hint: 'Waiting to be received', icon: Inbox, to: '/documents?tab=incoming', key: 'incoming' as Tab },
    { label: 'Current documents', value: data?.current ?? 0, hint: 'With your office or school', icon: FileText, to: '/documents?tab=current', key: 'current' as Tab },
    { label: 'Routed', value: data?.routed ?? 0, hint: 'Transferred out, not yet back', icon: Send, to: '/documents?tab=routed', key: 'routed' as Tab },
    { label: 'Completed / Archived', value: data?.completed ?? 0, hint: 'Closed documents', icon: Archive, to: '/documents?tab=completed', key: 'completed' as Tab },
  ]

  const perOffice = data?.perOffice ?? []
  const byId = new Map<number, Office>((offices ?? perOffice.map((r) => r.office)).map((o) => [o.id, o]))
  const groups = new Map<string, PerOffice[]>()
  for (const row of perOffice) {
    const key = divisionKey(row.office, byId)
    const list = groups.get(key) ?? []
    list.push(row)
    groups.set(key, list)
  }
  for (const list of groups.values()) list.sort((a, b) => b.count - a.count)
  const orderedGroups = [
    ...DIVISIONS.map((d) => ({ ...d, items: groups.get(d.key) ?? [] })),
    ...(groups.get('OTHER')?.length ? [{ key: 'OTHER', label: 'Schools / Others', sub: 'Schools and other units', items: groups.get('OTHER') ?? [] }] : []),
  ].filter((g) => g.items.length > 0)
  const maxCount = Math.max(1, ...perOffice.map((x) => x.count))
  const docItems = docsQuery.data?.items ?? []

  return (
    <div>
      <div className="mb-6 overflow-hidden rounded-2xl border border-sky-100 bg-gradient-to-r from-sky-800 via-sky-700 to-cyan-700 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-100/90">SDO Sagay</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight">Document Tracking Dashboard</h1>
              <p className="mt-2 max-w-2xl text-sm text-sky-50/90">
                Monitor incoming, current, routed, and completed documents for your office.
              </p>
            </div>
          </div>
          <Link to="/documents/new" className="inline-flex items-center gap-2 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-sky-800 shadow-sm transition-colors hover:bg-sky-50">
            <Plus size={16} /> New document
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon
          const active = tab === card.key
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => setTab(card.key)}
              className={`group rounded-xl border bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${active ? 'border-sky-400 ring-2 ring-sky-100' : 'border-slate-200 hover:border-sky-300'}`}
            >
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">{card.label}</span>
                <span className={`rounded-xl p-2.5 ring-1 ${active ? 'bg-sky-700 text-white ring-sky-700' : 'bg-gradient-to-br from-sky-50 to-cyan-50 text-sky-700 ring-sky-100'}`}>
                  <Icon size={18} />
                </span>
              </div>
              <div className="text-4xl font-bold tracking-tight text-slate-900">{isLoading ? '—' : card.value.toLocaleString()}</div>
              <p className="mt-2 text-sm text-slate-500">{card.hint}</p>
              <div className="mt-4 text-sm font-medium text-sky-700 group-hover:text-sky-900">{active ? 'Showing below' : 'Click to preview'}</div>
            </button>
          )
        })}
      </div>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Documents</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">Documents per tab</h2>
            <p className="mt-1 text-sm text-slate-500">Quick view of documents in the selected tab.</p>
          </div>
          <Link to={`/documents?tab=${tab}`} className="text-sm font-medium text-sky-700 hover:text-sky-900">Open full {TABS.find((t) => t.key === tab)?.label.toLowerCase()} tab →</Link>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map((t) => {
            const Icon = t.icon
            const count = t.key === 'incoming' ? data?.incoming : t.key === 'current' ? data?.current : t.key === 'routed' ? data?.routed : data?.completed
            return (
              <button key={t.key} type="button" onClick={() => setTab(t.key)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${tab === t.key ? 'bg-sky-800 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                <Icon size={15} /> {t.label}
                <span className={`rounded-full px-2 py-0.5 text-xs ${tab === t.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>{isLoading ? '—' : (count ?? 0)}</span>
              </button>
            )
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Tracking No.</th>
                <th className="py-2 pr-3">Document Type</th>
                <th className="py-2 pr-3">Subject</th>
                {(tab === 'incoming' || tab === 'current') ? (
                  <>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2 pr-3">Created By</th>
                    {tab === 'current' && <th className="py-2 pr-3">Status</th>}
                    <th className="py-2 pr-3">{tab === 'current' ? 'Date received/created' : 'Date Forwarded'}</th>
                  </>
                ) : (
                  <>
                    <th className="py-2 pr-3">{tab === 'routed' ? 'Destination' : 'Current Office'}</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Date</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {docsQuery.isLoading && (
                <tr><td colSpan={7} className="py-6 text-center text-slate-500">Loading documents...</td></tr>
              )}
              {!docsQuery.isLoading && docItems.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-slate-500">No documents in this tab.</td></tr>
              )}
              {docItems.map((doc) => (
                <tr key={doc.id} className="border-b border-slate-100 hover:bg-slate-50/80">
                  <td className="py-2.5 pr-3 font-medium text-sky-800">
                    <Link to={`/documents/${doc.id}`} className="hover:underline">{doc.trackingNo}</Link>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{doc.docType || '-'}</td>
                  <td className="py-2.5 pr-3 text-slate-800">
                    <Link to={`/documents/${doc.id}`} className="hover:underline">{doc.subject}</Link>
                  </td>
                  {(tab === 'incoming' || tab === 'current') ? (
                    <>
                      <td className="py-2.5 pr-3 text-slate-600 max-w-[280px]"><div className="truncate" title={doc.content || ''}>{doc.content || '-'}</div></td>
                      <td className="py-2.5 pr-3 text-slate-600">{doc.createdBy?.fullName || '-'}</td>
                      {tab === 'current' && <td className="py-2.5 pr-3"><StatusBadge status={doc.status} /></td>}
                      <td className="py-2.5 pr-3 text-slate-600">{fmtDate(doc.arrivedAt || doc.createdAt)}</td>
                    </>
                  ) : (
                    <>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {tab === 'routed' && doc.destinations?.length
                          ? doc.destinations.map((d) => d.office?.code || '').filter(Boolean).filter((v: string, i: number, a: string[]) => a.indexOf(v) === i).join(', ')
                          : doc.currentOffice?.code || '-'}
                      </td>
                      <td className="py-2.5 pr-3"><StatusBadge status={doc.status} /></td>
                      <td className="py-2.5 pr-3 text-slate-600">{fmtDate(doc.docDate)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {isSuperAdmin && (
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Office workload</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">Active documents per office / school</h2>
              <p className="mt-1 text-sm text-slate-500">Where documents are currently waiting for action, grouped by functional division. (Super admin only)</p>
            </div>
            {!isLoading && perOffice.length > 0 && (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">
                <span className="font-semibold text-slate-900">{perOffice.length}</span> offices with active docs
              </div>
            )}
          </div>

          {isLoading && <p className="text-sm text-slate-500">Loading...</p>}
          {!isLoading && perOffice.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No active documents yet.</p>
          )}

          <div className="space-y-6">
            {orderedGroups.map((group) => (
              <div key={group.key}>
                <div className="mb-3 flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex rounded-lg bg-sky-800 px-2.5 py-1 text-xs font-bold tracking-wide text-white">{group.label}</span>
                    <span className="text-sm text-slate-500">{group.sub}</span>
                  </div>
                  <div className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs font-medium text-slate-400">{group.items.length}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {group.items.map(({ office, count }) => {
                    const pct = Math.round((count / maxCount) * 100)
                    return (
                      <Link key={office.id} to={`/reports/offices/${office.id}`} className="group rounded-xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4 transition-all hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-md">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold text-white shadow-sm" style={{ backgroundColor: office.color || '#64748b' }}>{office.code.slice(0, 3)}</span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{office.code}</p>
                              <p className="truncate text-xs text-slate-500">{office.name}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-2xl font-bold tracking-tight text-slate-900">{count}</p>
                            <p className="text-[11px] text-slate-500">active</p>
                          </div>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: office.color || '#0ea5e9' }} />
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
