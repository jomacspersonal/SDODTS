import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, CheckCircle2, Copy, FileText, Inbox, Plus, Search, Send, Trash2 } from 'lucide-react'
import OfficeBadge from '../components/OfficeBadge'
import RouteDialog from '../components/RouteDialog'
import StatusBadge from '../components/StatusBadge'
import SlaBadge from '../components/SlaBadge'

function OverdueBadge({ arrivedAt, status, pendingReceipt }: { arrivedAt?: string; status: string; pendingReceipt?: boolean }) {
  if (!arrivedAt || status === 'COMPLETED' || status === 'ARCHIVED') return null
  const hours = Math.floor((Date.now() - new Date(arrivedAt).getTime()) / 36e5)
  if (hours >= 72) {
    return <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">{pendingReceipt ? 'Not received 72h+' : 'Overdue 72h+'}</span>
  }
  if (hours >= 24) {
    return <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{pendingReceipt ? 'Not received 24h+' : '24h+ in office'}</span>
  }
  return null
}
import { api } from '../lib/api'
import { useToast } from '../components/ToastProvider'
import { DOCUMENT_TABS, STATUS_LABELS, type DocumentTab } from '../lib/constants'
import { fmtDate, fmtDuration, fmtMoney } from '../lib/format'
import type { DashboardSummary, DocStatus, DocumentListItem, Paginated } from '../lib/types'

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text) } catch { /* ignore */ }
}

const ICON_BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100'

const TAB_HINTS: Record<DocumentTab, string> = {
  incoming: 'Documents transferred to your office or school that are waiting to be received.',
  current:
    'Documents on your desk — shown as On hand if your office or school made them, Received otherwise.',
  routed:
    'Documents your office or school has transferred out. Status shows In transit until the destination receives it.',
  completed: 'Documents that have been completed or archived.',
}

function actionLabel(doc: DocumentListItem): string {
  if (doc.currentOffice?.kind === 'SCHOOL') return 'Submit to OSDS'
  if (doc.currentOffice?.code === 'OSDS') return 'Route document'
  return 'Forward document'
}

/**
 * A multi-destination route is one line. Show the shared status when every
 * destination agrees, otherwise summarise: Received once all destinations
 * have received it, otherwise still In transit.
 */
function routeStatus(doc: DocumentListItem): DocStatus {
  const destinations = doc.destinations
  if (!destinations || destinations.length <= 1) return doc.status
  const statuses = new Set(destinations.map((destination) => destination.status))
  if (statuses.size === 1) return destinations[0].status
  if (destinations.every((destination) => !destination.pendingReceipt)) return 'RECEIVED'
  return 'IN_TRANSIT'
}

// Document type filter options are loaded from the API.

const SORT_OPTIONS = [
  { value: 'overdue', label: 'Overdue first' },
  { value: 'longest', label: 'Longest in office' },
  { value: 'newest', label: 'Newest in office' },
  { value: 'docDateDesc', label: 'Document date (newest)' },
  { value: 'docDateAsc', label: 'Document date (oldest)' },
  { value: 'docTypeAsc', label: 'Document type (A-Z)' },
  { value: 'docTypeDesc', label: 'Document type (Z-A)' },
] as const

export default function DocumentsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: DocumentTab = DOCUMENT_TABS.some((entry) => entry.value === rawTab)
    ? (rawTab as DocumentTab)
    : 'current'
  const query = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const sort = params.get('sort') ?? 'overdue'
  const docTypeFilter = params.get('docType') ?? ''
  const overdueOnly = params.get('overdue') === '1'

  const [input, setInput] = useState(query)
  const [routing, setRouting] = useState<DocumentListItem | null>(null)
  const [confirmAction, setConfirmAction] = useState<{ type: 'complete' | 'archive'; doc: DocumentListItem } | null>(null)
  const [confirmReceive, setConfirmReceive] = useState<DocumentListItem | null>(null)
  const [receiveRemarks, setReceiveRemarks] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [confirmBulkReceive, setConfirmBulkReceive] = useState(false)
  const [bulkRemarks, setBulkRemarks] = useState('')
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const { data: summary } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardSummary>('/dashboard/summary'),
  })
  const tabCounts: Record<DocumentTab, number | undefined> = {
    incoming: summary?.incoming,
    current: summary?.current,
    routed: summary?.routed,
    completed: summary?.completed,
  }

  const { data: docTypeData } = useQuery({
    queryKey: ['document-types'],
    queryFn: () => api<{ items: Array<{ id: number; name: string }> }>('/document-types'),
  })
  const docTypeOptions = (docTypeData?.items ?? []).map((item) => item.name)

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['documents', tab, query, page, sort, docTypeFilter, overdueOnly],
    queryFn: () => {
      const qs = new URLSearchParams({ tab, q: query, page: String(page), pageSize: '25' })
      if (tab === 'current' || tab === 'incoming') {
        if (sort) qs.set('sort', sort)
        if (docTypeFilter) qs.set('docType', docTypeFilter)
        if (overdueOnly) qs.set('overdue', '1')
      }
      return api<Paginated<DocumentListItem>>(`/documents?${qs.toString()}`)
    },
  })

  function afterAction() {
    queryClient.invalidateQueries({ queryKey: ['documents'] })
    queryClient.invalidateQueries({ queryKey: ['document'] })
    queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const receiveMutation = useMutation({
    mutationFn: ({ id, remarks }: { id: number; remarks: string }) =>
      api(`/documents/${id}/receive`, { method: 'POST', body: JSON.stringify({ remarks: remarks || undefined }) }),
    onSuccess: () => { afterAction(); setConfirmReceive(null); setReceiveRemarks(''); showToast('Document received.'); navigate('/') },
  })

  const bulkReceiveMutation = useMutation({
    mutationFn: async ({ ids, remarks }: { ids: number[]; remarks: string }) => {
      const results = await Promise.allSettled(ids.map((id) => api(`/documents/${id}/receive`, { method: 'POST', body: JSON.stringify({ remarks: remarks || undefined }) })))
      const ok = results.filter((r) => r.status === 'fulfilled').length
      const fail = results.length - ok
      return { ok, fail }
    },
    onSuccess: ({ ok, fail }) => {
      afterAction()
      setSelectedIds([])
      setConfirmBulkReceive(false)
      setBulkRemarks('')
      showToast(fail ? `Received ${ok} document(s). ${fail} failed.` : `Received ${ok} document(s).`)
    },
  })

  const completeMutation = useMutation({
    mutationFn: (id: number) => api(`/documents/${id}/complete`, { method: 'POST' }),
    onSuccess: () => { afterAction(); setConfirmAction(null); showToast('Document marked as completed.') },
  })

  const archiveMutation = useMutation({
    mutationFn: (id: number) => api(`/documents/${id}/archive`, { method: 'POST' }),
    onSuccess: () => { afterAction(); setConfirmAction(null); showToast('Document archived.') },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/documents/${id}`, { method: 'DELETE' }),
    onSuccess: afterAction,
  })

  function updateParams(patch: Record<string, string | null>) {
    const nextParams = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '' || value === undefined) nextParams.delete(key)
      else nextParams.set(key, value)
    }
    setSelectedIds([])
    setParams(nextParams)
  }

  function setTab(next: DocumentTab) {
    const nextParams = new URLSearchParams()
    nextParams.set('tab', next)
    if (query) nextParams.set('q', query)
    setSelectedIds([])
    setParams(nextParams)
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    const nextParams = new URLSearchParams(params)
    const term = input.trim()
    if (term) nextParams.set('q', term)
    else nextParams.delete('q')
    nextParams.delete('page')
    setSelectedIds([])
    setParams(nextParams)
  }

  const documents = data?.items ?? []
  const total = data?.total ?? 0
  const pageSize = data?.pageSize ?? 25
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const pageIds = documents.map((d) => d.id)
  const allSelectedOnPage = tab === 'incoming' && pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))
  const someSelectedOnPage = tab === 'incoming' && pageIds.some((id) => selectedIds.includes(id))
  const tabLabel = DOCUMENT_TABS.find((entry) => entry.value === tab)?.label ?? 'Documents'
  // On the Current tab the office is obviously the logged-in one, so the
  // column is redundant.
  const showOfficeColumn = tab !== 'current'
  const columns = tab === 'current'
    ? ['Tracking no.', 'Document type', 'Subject', 'Details', 'Created by', 'Status', 'Date received/created', '']
    : [
        ...(tab === 'incoming' ? [''] : []),
        'Tracking no.',
        'Date',
        'Type',
        'Subject',
        ...(showOfficeColumn ? [tab === 'routed' ? 'Destination(s)' : 'Current office'] : []),
        'Status',
        'Value',
        '',
      ]

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <nav className="inline-flex w-full flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 shadow-sm sm:w-auto" aria-label="Document views">
          {DOCUMENT_TABS.map((entry) => {
            const Icon = entry.value === 'incoming' ? Inbox : entry.value === 'current' ? FileText : entry.value === 'routed' ? Send : Archive
            const active = tab === entry.value
            return (
              <button
                key={entry.value}
                onClick={() => setTab(entry.value)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-white text-sky-800 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                }`}
              >
                <Icon size={16} className={active ? 'text-sky-700' : 'text-slate-400'} />
                <span>{entry.label}</span>
                {tabCounts[entry.value] !== undefined && (
                  <span className={`ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${active ? 'bg-sky-100 text-sky-800' : 'bg-slate-200 text-slate-600'}`}>
                    {tabCounts[entry.value]}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <Link
          to="/documents/new"
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800"
        >
          <Plus size={16} /> New document
        </Link>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-lg font-semibold text-slate-900">{tabLabel}</h1>
              <p className="mt-1 text-sm text-slate-500">{TAB_HINTS[tab]}</p>
            </div>

            <form onSubmit={submitSearch} className="flex w-full gap-2 sm:w-auto">
              <input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Search tracking no, subject, type..."
                aria-label="Search documents"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 sm:w-72 sm:flex-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900"
              >
                <Search size={15} /> Search
              </button>
            </form>
          </div>

          {(tab === 'current' || tab === 'incoming') && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Sort</span>
                <select
                  value={sort}
                  onChange={(e) => updateParams({ sort: e.target.value === 'overdue' ? null : e.target.value, page: null })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              {tab === 'current' && (
                <label className="block">
                  <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Document type</span>
                  <select
                    value={docTypeFilter}
                    onChange={(e) => updateParams({ docType: e.target.value || null, page: null })}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                  >
                    <option value="">All document types</option>
                    {docTypeOptions.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </label>
              )}

              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={overdueOnly}
                  onChange={(e) => updateParams({ overdue: e.target.checked ? '1' : null, page: null })}
                />
                Overdue only (24h+)
              </label>

              {(sort !== 'overdue' || docTypeFilter || overdueOnly) && (
                <button
                  type="button"
                  onClick={() => updateParams({ sort: null, docType: null, overdue: null, page: null })}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>

        {isError && (
          <p className="m-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error instanceof Error ? error.message : 'Unable to load documents.'}
          </p>
        )}

        {tab === 'incoming' && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 bg-sky-50/70 px-4 py-3">
            <p className="text-sm text-sky-900">
              <span className="font-semibold">{selectedIds.length}</span> document(s) selected
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSelectedIds([])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
              <button
                onClick={() => setConfirmBulkReceive(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800"
              >
                <Inbox size={15} /> Receive selected
              </button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-separate border-spacing-0 text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                {columns.map((header, index) => (
                  <th
                    key={`${header}-${index}`}
                    className="border-b border-slate-700 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-14 text-center text-sm text-slate-500">
                    Loading documents…
                  </td>
                </tr>
              )}

              {!isLoading && documents.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-14 text-center">
                    <p className="font-medium text-slate-700">No documents found</p>
                    <p className="mt-1 text-sm text-slate-500">
                      Try another tab, search, or add a new document.
                    </p>
                  </td>
                </tr>
              )}

              {documents.map((doc, index) => {
                const selected = selectedIds.includes(doc.id)
                return (
                <tr
                  key={doc.id}
                  className={`transition-colors hover:bg-sky-50 ${selected ? 'bg-sky-50/70' : index % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}
                >
                  {tab === 'incoming' && (
                    <td className="border-b border-slate-100 px-3 py-3 align-top text-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${doc.trackingNo}`}
                        checked={selected}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setSelectedIds((prev) => checked ? [...new Set([...prev, doc.id])] : prev.filter((id) => id !== doc.id))
                        }}
                      />
                    </td>
                  )}
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <div className="flex items-center gap-1.5">
                      <Link to={`/documents/${doc.id}`} className="font-semibold text-sky-800 hover:underline">
                        {doc.trackingNo}
                      </Link>
                      <button
                        onClick={() => { void copyText(doc.trackingNo); showToast('Tracking number copied.') }}
                        title="Copy tracking number"
                        aria-label="Copy tracking number"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Copy size={13} />
                      </button>
                    </div>
                  </td>
                  {tab === 'current' ? (
                    <>
                      <td className="border-b border-slate-100 px-3 py-3 align-top">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{doc.docType || '-'}</span>
                      </td>
                      <td className="max-w-md border-b border-slate-100 px-3 py-3 align-top leading-6 text-slate-700">
                        <Link to={`/documents/${doc.id}`} className="hover:text-sky-800 hover:underline">{doc.subject}</Link>
                      </td>
                      <td className="border-b border-slate-100 px-3 py-3 align-top text-slate-600 max-w-[260px]">
                        <div className="truncate" title={doc.content || ''}>{doc.content || '-'}</div>
                      </td>
                      <td className="border-b border-slate-100 px-3 py-3 align-top text-slate-600">{doc.createdBy?.fullName || '-'}</td>
                      <td className="border-b border-slate-100 px-3 py-3 align-top">
                        <div className="flex flex-col gap-1">
                          <StatusBadge status={doc.status} />
                          <OverdueBadge arrivedAt={doc.arrivedAt} status={doc.status} pendingReceipt={doc.pendingReceipt} />
                          <SlaBadge sla={doc.sla} />
                        </div>
                      </td>
                      <td className="border-b border-slate-100 px-3 py-3 align-top text-slate-600">
                        <div>{fmtDate(doc.arrivedAt || doc.createdAt)}</div>
                        <div className="mt-1 text-[11px] text-slate-400">{doc.arrivedAt ? `Received/arrived: ${fmtDate(doc.arrivedAt)}` : `Created: ${fmtDate(doc.createdAt)}`}</div>
                        {doc.arrivedAt && <div className="mt-1 text-[11px] text-slate-400">Stayed: {fmtDuration(doc.arrivedAt)}</div>}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="border-b border-slate-100 px-3 py-3 align-top text-slate-600">
                        <div>{fmtDate(doc.docDate)}</div>
                        {doc.arrivedAt && tab !== 'completed' && (
                          <div className="mt-1 text-[11px] text-slate-400">Stayed: {fmtDuration(doc.arrivedAt)}</div>
                        )}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-3 align-top">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                          {doc.docType || '-'}
                        </span>
                      </td>
                      <td className="max-w-md border-b border-slate-100 px-3 py-3 align-top leading-6 text-slate-700">
                        <Link to={`/documents/${doc.id}`} className="hover:text-sky-800 hover:underline">
                          {doc.subject}
                        </Link>
                      </td>
                      {showOfficeColumn && (
                        <td className="border-b border-slate-100 px-3 py-3 align-top">
                          {tab === 'routed' && (doc.destinations?.length ?? 0) > 1 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {doc.destinations!.map((destination) => (
                                <Link
                                  key={destination.documentId}
                                  to={`/documents/${destination.documentId}`}
                                  title={`${destination.office?.name ?? 'Unknown office'} - ${STATUS_LABELS[destination.status]}`}
                                >
                                  <OfficeBadge office={destination.office} />
                                </Link>
                              ))}
                            </div>
                          ) : (
                            <OfficeBadge office={doc.currentOffice} />
                          )}
                        </td>
                      )}
                    </>
                  )}
                  {tab !== 'current' && (
                    <>
                      <td className="border-b border-slate-100 px-3 py-3 align-top">
                        <div className="flex flex-col gap-1">
                          <StatusBadge status={tab === 'routed' ? routeStatus(doc) : doc.status} />
                          <OverdueBadge arrivedAt={doc.arrivedAt} status={doc.status} pendingReceipt={doc.pendingReceipt} />
                          <SlaBadge sla={doc.sla} />
                        </div>
                      </td>
                      <td className="border-b border-slate-100 px-3 py-3 text-right align-top tabular-nums text-slate-700">
                        {fmtMoney(doc.value)}
                      </td>
                    </>
                  )}
                  <td className="border-b border-slate-100 px-3 py-3 align-top">
                    <div className="flex items-center justify-end gap-1">
                      {tab === 'incoming' && (
                        <button
                          onClick={() => { setConfirmReceive(doc); setReceiveRemarks('') }}
                          disabled={receiveMutation.isPending}
                          title="Receive document"
                          aria-label="Receive document"
                          className={`${ICON_BUTTON} text-sky-700 hover:bg-sky-50`}
                        >
                          <Inbox size={16} />
                        </button>
                      )}

                      {tab === 'current' && doc.status !== 'COMPLETED' && doc.status !== 'ARCHIVED' && (
                        <>
                          <button
                            onClick={() => setRouting(doc)}
                            title={actionLabel(doc)}
                            aria-label={actionLabel(doc)}
                            className={`${ICON_BUTTON} text-emerald-700 hover:bg-emerald-50`}
                          >
                            <Send size={16} />
                          </button>
                          <button
                            onClick={() => setConfirmAction({ type: 'complete', doc })}
                            title="Mark completed"
                            aria-label="Mark completed"
                            className={`${ICON_BUTTON} text-teal-700 hover:bg-teal-50`}
                          >
                            <CheckCircle2 size={16} />
                          </button>
                          <button
                            onClick={() => setConfirmAction({ type: 'archive', doc })}
                            title="Archive document"
                            aria-label="Archive document"
                            className={`${ICON_BUTTON} hover:bg-slate-200`}
                          >
                            <Archive size={16} />
                          </button>
                        </>
                      )}

                      {tab === 'completed' && (
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete ${doc.trackingNo} permanently?`)) {
                              deleteMutation.mutate(doc.id)
                            }
                          }}
                          title="Delete document"
                          aria-label="Delete document"
                          className={`${ICON_BUTTON} text-red-600 hover:bg-red-50`}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )})}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            Showing {documents.length === 0 ? 0 : (page - 1) * pageSize + 1}
            {'-'}{(page - 1) * pageSize + documents.length} of {total}{' '}
            {total === 1 ? 'document' : 'documents'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateParams({ page: String(Math.max(1, page - 1)) })}
              disabled={page <= 1}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <span className="min-w-24 text-center text-sm text-slate-600">
              Page {Math.min(page, totalPages)} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => updateParams({ page: String(Math.min(totalPages, page + 1)) })}
              disabled={page >= totalPages}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      
      
      
      {confirmBulkReceive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">Receive selected documents?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Confirm receipt of <span className="font-medium text-slate-800">{selectedIds.length}</span> selected document(s).
            </p>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Remark (optional, applied to all)
              <textarea
                value={bulkRemarks}
                onChange={(e) => setBulkRemarks(e.target.value)}
                rows={2}
                placeholder="e.g. Received bundle from messenger..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => { setConfirmBulkReceive(false); setBulkRemarks('') }}
                disabled={bulkReceiveMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={() => bulkReceiveMutation.mutate({ ids: selectedIds, remarks: bulkRemarks.trim() })}
                disabled={bulkReceiveMutation.isPending || selectedIds.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
              >
                <Inbox size={16} />
                {bulkReceiveMutation.isPending ? 'Receiving...' : 'Confirm receive'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmReceive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">Receive document?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Confirm receipt of <span className="font-medium text-slate-800">{confirmReceive.trackingNo}</span>.
            </p>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Remark (optional)
              <textarea
                value={receiveRemarks}
                onChange={(e) => setReceiveRemarks(e.target.value)}
                rows={2}
                placeholder="e.g. Received by messenger, incomplete attachment..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => { setConfirmReceive(null); setReceiveRemarks('') }}
                disabled={receiveMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={() => receiveMutation.mutate({ id: confirmReceive.id, remarks: receiveRemarks.trim() })}
                disabled={receiveMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
              >
                <Inbox size={16} />
                {receiveMutation.isPending ? 'Receiving...' : 'Confirm receive'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              {confirmAction.type === 'complete' ? 'Mark document as completed?' : 'Archive document?'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {confirmAction.type === 'complete' ? (
                <>This will mark <span className="font-medium text-slate-800">{confirmAction.doc.trackingNo}</span> as completed.</>
              ) : (
                <>This will move <span className="font-medium text-slate-800">{confirmAction.doc.trackingNo}</span> to the archived list. You can still view it later.</>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmAction(null)}
                disabled={completeMutation.isPending || archiveMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={() => confirmAction.type === 'complete' ? completeMutation.mutate(confirmAction.doc.id) : archiveMutation.mutate(confirmAction.doc.id)}
                disabled={completeMutation.isPending || archiveMutation.isPending}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${confirmAction.type === 'complete' ? 'bg-teal-700 hover:bg-teal-800' : 'bg-slate-800 hover:bg-slate-900'}`}
              >
                {confirmAction.type === 'complete' ? <CheckCircle2 size={16} /> : <Archive size={16} />}
                {confirmAction.type === 'complete'
                  ? (completeMutation.isPending ? 'Completing...' : 'Complete document')
                  : (archiveMutation.isPending ? 'Archiving...' : 'Archive document')}
              </button>
            </div>
          </div>
        </div>
      )}
      {routing && <RouteDialog doc={routing} onClose={() => setRouting(null)} />}
    </div>
  )
}
