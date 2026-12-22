import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Inbox,
  Send,
} from 'lucide-react'
import OfficeBadge from '../components/OfficeBadge'
import StatusBadge from '../components/StatusBadge'
import { api } from '../lib/api'
import { fmtDate } from '../lib/format'
import type {
  OfficeSummary,
  OfficeSummaryResponse,
  OfficeTotals,
  ReportDocument,
  ReportDocumentsResponse,
  TypeCount,
} from '../lib/types'

const LIST_KINDS = [
  { value: 'received', label: 'Received' },
  { value: 'routed', label: 'Routed out' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
] as const
type ListKind = (typeof LIST_KINDS)[number]['value']

const STATS: Array<{
  key: keyof OfficeTotals
  label: string
  hint: string
  icon: typeof Inbox
  tone: string
}> = [
  { key: 'received', label: 'Received', hint: 'Documents received', icon: Inbox, tone: 'bg-sky-50 text-sky-700' },
  { key: 'routed', label: 'Routed out', hint: 'Documents sent out', icon: Send, tone: 'bg-emerald-50 text-emerald-700' },
  { key: 'onHand', label: 'On hand now', hint: 'Currently held', icon: FileText, tone: 'bg-indigo-50 text-indigo-700' },
  { key: 'awaiting', label: 'Awaiting receipt', hint: 'In their Incoming tab', icon: Clock, tone: 'bg-amber-50 text-amber-700' },
  { key: 'completed', label: 'Completed', hint: 'Marked completed', icon: CheckCircle2, tone: 'bg-teal-50 text-teal-700' },
  { key: 'archived', label: 'Archived', hint: 'Marked archived', icon: Archive, tone: 'bg-slate-100 text-slate-700' },
]

export function StatCards({ summary }: { summary: OfficeTotals }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {STATS.map((stat) => {
        const Icon = stat.icon
        return (
          <div
            key={stat.key}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {stat.label}
              </span>
              <span className={`rounded-lg p-1.5 ${stat.tone}`}>
                <Icon size={15} />
              </span>
            </div>
            <div className="text-2xl font-bold tracking-tight text-slate-900">
              {summary[stat.key].toLocaleString()}
            </div>
            <p className="mt-1 text-xs text-slate-500">{stat.hint}</p>
          </div>
        )
      })}
    </div>
  )
}

function EventDetail({ kind, doc }: { kind: ListKind; doc: ReportDocument }) {
  const event = doc.events?.[0]
  if (!event) return <span className="text-slate-400">—</span>

  if (kind === 'received') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
        {event.fromOffice ? (
          <>
            from <OfficeBadge office={event.fromOffice} />
          </>
        ) : (
          'received'
        )}
        <span className="text-slate-400">•</span>
        {fmtDate(event.createdAt)}
      </span>
    )
  }

  if (kind === 'routed') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
        {event.toOffice ? (
          <>
            to <OfficeBadge office={event.toOffice} />
          </>
        ) : (
          'routed'
        )}
        <span className="text-slate-400">•</span>
        {fmtDate(event.createdAt)}
      </span>
    )
  }

  return (
    <span className="text-xs text-slate-600">
      {kind === 'completed' ? 'Completed' : 'Archived'} {fmtDate(event.createdAt)}
    </span>
  )
}

/**
 * The stat cards plus the document list behind them. Shared by the main
 * Summary page (when a regular office views its own numbers) and the
 * per-office drill-down.
 */
export function OfficeReport({
  summary,
  showBack = false,
}: {
  summary: OfficeSummary
  showBack?: boolean
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialKind = (searchParams.get('kind') as ListKind) || 'received'
  const [kind, setKind] = useState<ListKind>(LIST_KINDS.some((k) => k.value === initialKind) ? initialKind : 'received')
  const [page, setPage] = useState(1)
  const docType = searchParams.get('docType') ?? ''

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reports', 'documents', summary.id, kind, page, docType],
    queryFn: () => {
      const params = new URLSearchParams({
        kind,
        page: String(page),
        pageSize: '15',
      })
      if (docType) params.set('docType', docType)
      return api<ReportDocumentsResponse>(
        `/reports/offices/${summary.id}/documents?${params.toString()}`
      )
    },
  })

  function selectKind(next: ListKind) {
    setKind(next)
    setPage(1)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('kind', next)
    setSearchParams(nextParams)
  }

  function clearDocType() {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('docType')
    setSearchParams(nextParams)
    setPage(1)
  }

  const documents = data?.items ?? []
  const total = data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / (data?.pageSize ?? 15)))

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <OfficeBadge office={summary} />
          <div>
            <h1 className="text-xl font-bold text-slate-900">{summary.name}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {summary.kind === 'SCHOOL' ? 'School' : 'Division office'} summary
            </p>
          </div>
        </div>
        {showBack && (
          <Link
            to="/reports/offices"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
          >
            <ArrowLeft size={16} /> All offices
          </Link>
        )}
      </div>

      <StatCards summary={summary} />

      <TypeBreakdownCard summary={summary} onPick={(nextKind, type) => {
        setKind(nextKind)
        setPage(1)
        const nextParams = new URLSearchParams(searchParams)
        nextParams.set('kind', nextKind)
        nextParams.set('docType', type)
        setSearchParams(nextParams)
      }} />

      <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 p-4">
          {docType && (
            <span className="mr-2 inline-flex items-center gap-2 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200">
              Type: {docType}
              <button type="button" onClick={clearDocType} className="rounded bg-white px-1.5 py-0.5 text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100">Clear</button>
            </span>
          )}
          {LIST_KINDS.map((entry) => (
            <button
              key={entry.value}
              onClick={() => selectKind(entry.value)}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                kind === entry.value
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:bg-sky-50 hover:text-sky-800'
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {isError && (
          <p className="m-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error instanceof Error ? error.message : 'Unable to load documents.'}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-separate border-spacing-0 text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                {['Tracking no.', 'Date', 'Type', 'Subject', 'Status', 'Current office', 'Detail', ''].map(
                  (header, index) => (
                    <th
                      key={`${header}-${index}`}
                      className="border-b border-slate-700 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider"
                    >
                      {header}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    Loading documents…
                  </td>
                </tr>
              )}

              {!isLoading && documents.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="font-medium text-slate-700">No documents here yet</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {kind === 'received'
                        ? 'Documents received by this office will appear here.'
                        : `Documents it has ${kind} will appear here.`}
                    </p>
                  </td>
                </tr>
              )}

              {documents.map((doc, index) => (
                <tr
                  key={doc.id}
                  className={`transition-colors hover:bg-sky-50 ${
                    index % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                  }`}
                >
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <Link
                      to={`/documents/${doc.id}`}
                      className="font-semibold text-sky-800 hover:underline"
                    >
                      {doc.trackingNo}
                    </Link>
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 align-top text-slate-600">
                    {fmtDate(doc.docDate)}
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                      {doc.docType || '—'}
                    </span>
                  </td>
                  <td className="max-w-md border-b border-slate-100 px-3 py-3 align-top leading-6 text-slate-700">
                    <Link to={`/documents/${doc.id}`} className="hover:text-sky-800 hover:underline">
                      {doc.subject}
                    </Link>
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <StatusBadge status={doc.status} />
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <OfficeBadge office={doc.currentOffice} />
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <EventDetail kind={kind} doc={doc} />
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 align-top text-right">
                    <Link
                      to={`/documents/${doc.id}`}
                      className="text-xs font-medium text-sky-700 hover:underline"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {total === 0 ? 'No documents' : `${(page - 1) * 15 + 1}–${Math.min(page * 15, total)} of ${total}`}{' '}
            · page {page} of {pageCount}
          </span>
          <span className="flex gap-2">
            <button
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={page >= pageCount}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </span>
        </div>
      </section>
    </div>
  )
}



function TypeBreakdownCard({ summary, onPick }: { summary: OfficeSummary; onPick: (kind: 'received' | 'routed', type: string) => void }) {
  const rows = (() => {
    const map = new Map<string, { type: string; received: number; routed: number }>()
    for (const { type, count } of (summary.receivedByType ?? []) as TypeCount[]) map.set(type, { type, received: count, routed: 0 })
    for (const { type, count } of (summary.routedByType ?? []) as TypeCount[]) {
      const row = map.get(type) ?? { type, received: 0, routed: 0 }
      row.routed = count
      map.set(type, row)
    }
    return [...map.values()].sort((a,b)=> b.received+b.routed - (a.received+a.routed) || a.type.localeCompare(b.type))
  })()
  if (rows.length === 0) return null
  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">Received & routed by document type</h2>
        <p className="mt-1 text-sm text-slate-500">Click a received or routed count to filter the document list below.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-slate-800 text-white">
            <tr>
              {['Document type','Received','Routed out','Total'].map((h,i)=>(
                <th key={h} className={`px-3 py-3 text-xs font-semibold uppercase tracking-wider ${i===0?'text-left':'text-right'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.type} className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                <td className="border-b border-slate-100 px-3 py-2.5 font-medium text-slate-700">{row.type}</td>
                <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums">
                  {row.received ? <button type="button" onClick={()=>onPick('received', row.type)} className="font-semibold text-sky-700 hover:underline">{row.received.toLocaleString()}</button> : <span className="text-slate-300">0</span>}
                </td>
                <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums">
                  {row.routed ? <button type="button" onClick={()=>onPick('routed', row.type)} className="font-semibold text-sky-700 hover:underline">{row.routed.toLocaleString()}</button> : <span className="text-slate-300">0</span>}
                </td>
                <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-slate-800">{(row.received+row.routed).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
export default function OfficeReportPage() {
  const { id } = useParams()
  const officeId = Number(id)

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reports', 'offices', 'ALL'],
    queryFn: () => api<OfficeSummaryResponse>('/reports/offices?kind=ALL'),
  })

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading office summary…</p>
  }

  if (isError) {
    return (
      <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
        {error instanceof Error ? error.message : 'Unable to load the office summary.'}
      </p>
    )
  }

  const summary = data?.offices.find((office) => office.id === officeId)
  if (!summary) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="font-medium text-slate-700">Office summary not available</p>
        <p className="mt-1 text-sm text-slate-500">
          It may not exist, or you do not have access to it.
        </p>
        <Link to="/reports/offices" className="mt-4 inline-block text-sm font-medium text-sky-700 hover:underline">
          Back to summaries
        </Link>
      </div>
    )
  }

  return <OfficeReport summary={summary} showBack />
}
