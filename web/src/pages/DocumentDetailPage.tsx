import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArrowLeft, CheckCircle2, Copy, Inbox, Printer, Send } from 'lucide-react'
import OfficeBadge from '../components/OfficeBadge'
import RouteDialog from '../components/RouteDialog'
import StatusBadge from '../components/StatusBadge'
import SlaBadge from '../components/SlaBadge'
import { CompanionDocBadge, CompanionDocsPanel, companionDocsForEvent } from '../components/CompanionDocs'
import { useToast } from '../components/ToastProvider'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../lib/api'
import { ACTION_LABELS } from '../lib/constants'
import { fmtDate, fmtDateTime, fmtDuration, fmtMoney } from '../lib/format'
import type { DocumentDetail, DocumentListItem } from '../lib/types'

export default function DocumentDetailPage() {
  const navigate = useNavigate()
  const { id } = useParams()
  const { user } = useAuth()
  const [routing, setRouting] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [confirmComplete, setConfirmComplete] = useState(false)
  const [confirmReceive, setConfirmReceive] = useState(false)
  const [receiveRemarks, setReceiveRemarks] = useState('')
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const copyText = async (text: string) => { try { await navigator.clipboard.writeText(text); } catch {} }

  const { data: document, isLoading, isError } = useQuery({
    queryKey: ['document', id],
    queryFn: async () => (await api<{ document: DocumentDetail }>(`/documents/${id}`)).document,
    enabled: Boolean(id),
  })

  function afterAction() {
    queryClient.invalidateQueries({ queryKey: ['document', id] })
    queryClient.invalidateQueries({ queryKey: ['documents'] })
    queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const receiveMutation = useMutation({
    mutationFn: (remarks: string) => api(`/documents/${id}/receive`, { method: 'POST', body: JSON.stringify({ remarks: remarks || undefined }) }),
    onSuccess: () => {
      afterAction()
      setConfirmReceive(false)
      setReceiveRemarks('')
      showToast('Document received.')
    },
  })

  const completeMutation = useMutation({
    mutationFn: () => api(`/documents/${id}/complete`, { method: 'POST' }),
    onSuccess: () => {
      afterAction()
      setConfirmComplete(false)
      showToast('Document marked as completed.')
    },
  })

  const archiveMutation = useMutation({
    mutationFn: () => api(`/documents/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      afterAction()
      setConfirmArchive(false)
      showToast('Document archived successfully.')
    },
  })

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading document…</p>
  }

  if (isError || !document) {
    return (
      <div>
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-sky-700">
          <ArrowLeft size={16} /> Back to dashboard
        </Link>
        <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          Document not found.
        </p>
      </div>
    )
  }

  const isTerminal = document.status === 'COMPLETED' || document.status === 'ARCHIVED'
  const isMine =
    document.currentOfficeId !== null && document.currentOfficeId === (user?.officeId ?? -1)
  const canReceive = isMine && document.pendingReceipt && !isTerminal
  const canAct = isMine && !document.pendingReceipt && !isTerminal
  const canAddCompanion =
    !isTerminal &&
    (canAct ||
      document.currentOffice?.code === 'OSDS' ||
      user?.role === 'ADMIN' ||
      user?.role === 'SUPER_ADMIN')
  const actionLabel =
    document.currentOffice?.kind === 'SCHOOL'
      ? 'Submit to OSDS'
      : document.currentOffice?.code === 'OSDS'
        ? 'Route'
        : 'Forward'
  const routingDoc: DocumentListItem = document

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm font-medium text-sky-700 hover:underline"
        >
          <ArrowLeft size={16} /> Back to dashboard
        </Link>
        <Link
          to={`/documents/${document.id}/print`}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer size={16} /> Print slip
        </Link>
      </div>

      <div className="mt-4 flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-sky-800">{document.trackingNo}</p>
            <button
              onClick={() => { void copyText(document.trackingNo); showToast('Tracking number copied.') }}
              title="Copy tracking number"
              aria-label="Copy tracking number"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Copy size={14} />
            </button>
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-900">{document.subject}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={document.status} />
            <SlaBadge sla={document.sla} />
            {(!document.relatedCopies || document.relatedCopies.length <= 1) && document.pendingReceipt && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                Awaiting receipt
              </span>
            )}
            {(() => {
              if (!document.arrivedAt || document.status === 'COMPLETED' || document.status === 'ARCHIVED') return null
              const hours = Math.floor((Date.now() - new Date(document.arrivedAt).getTime()) / 36e5)
              if (hours >= 72) return <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">Overdue {Math.floor(hours / 24)}d in office</span>
              if (hours >= 24) return <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">24h+ in office</span>
              return null
            })()}
            {document.relatedCopies && document.relatedCopies.length > 1 ? (
              <>
                <span className="text-sm text-slate-500">Currently at</span>
                {document.relatedCopies.map((copy) => (
                  <span key={copy.id} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1 ring-1 ring-slate-200">
                    <OfficeBadge office={copy.currentOffice} />
                    <span className={`text-[11px] font-medium ${copy.pendingReceipt ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {copy.pendingReceipt ? 'Awaiting receipt' : 'Received'}
                    </span>
                  </span>
                ))}
              </>
            ) : (
              <>
                <span className="text-sm text-slate-500">Currently at</span>
                <OfficeBadge office={document.currentOffice} />
              </>
            )}
            {document.arrivedAt && document.status !== 'COMPLETED' && document.status !== 'ARCHIVED' && (
              <span className="text-xs text-slate-500">Stayed: <span className="font-medium text-slate-700">{fmtDuration(document.arrivedAt)}</span></span>
            )}
          </div>
        </div>

        {canReceive && (
          <div className="flex shrink-0 gap-2">
            <button
              onClick={() => setConfirmReceive(true)}
              disabled={receiveMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              <Inbox size={16} /> Receive
            </button>
          </div>
        )}

        {canAct && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              onClick={() => setRouting(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800"
            >
              <Send size={16} /> {actionLabel}
            </button>
            <button
              onClick={() => setConfirmComplete(true)}
              disabled={completeMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg border border-teal-300 px-4 py-2.5 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-50 disabled:opacity-60"
            >
              <CheckCircle2 size={16} /> Complete
            </button>
            <button
              onClick={() => setConfirmArchive(true)}
              disabled={archiveMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
            >
              <Archive size={16} /> Archive
            </button>
          </div>
        )}
      </div>

      <div className="mt-4">
        <CompanionDocsPanel
          documentId={document.id}
          docs={document.companionDocs ?? []}
          canAdd={canAddCompanion}
          officeCode={document.currentOffice?.code}
          currentUserId={user?.id ?? -1}
          isAdmin={user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN'}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Tracking history</h2>
          <p className="mt-1 text-sm text-slate-500">
            Every routing and status change is recorded here.
          </p>

          <ol className="mt-6 space-y-6 border-l border-slate-200 pl-6">
            {[...document.events].reverse().map((event) => (
              <li key={event.id} className="relative">
                <span className="absolute -left-[1.9rem] top-1 h-3 w-3 rounded-full border-2 border-white bg-sky-600" />

                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-800">
                    {ACTION_LABELS[event.action]}
                  </p>
                  {event.status && <StatusBadge status={event.status} />}
                </div>

                <p className="mt-1 text-xs text-slate-500">
                  {fmtDateTime(event.createdAt)} · {event.actedBy.fullName}
                </p>

                {(event.fromOffice || event.toOffice || (event.toOffices && event.toOffices.length > 0)) && (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                    {event.fromOffice && <OfficeBadge office={event.fromOffice} />}
                    {event.fromOffice && (event.toOffice || (event.toOffices && event.toOffices.length > 0)) && (
                      <span className="text-slate-400">→</span>
                    )}
                    {(event.toOffices && event.toOffices.length > 0 ? event.toOffices : event.toOffice ? [event.toOffice] : []).map((office) => (
                      <OfficeBadge key={office.id} office={office} />
                    ))}
                  </p>
                )}

                {event.attentionTo && event.attentionTo.length > 0 && (
                  <div className="mt-2 rounded-lg border border-sky-100 bg-sky-50/60 px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">For / attention</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {event.attentionTo.map((name) => (
                        <span key={name} className="rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 ring-1 ring-sky-100">{name}</span>
                      ))}
                    </div>
                  </div>
                )}

                {event.instructions && event.instructions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {event.instructions.map((instruction) => (
                      <span
                        key={instruction}
                        className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800"
                      >
                        {instruction}
                      </span>
                    ))}
                  </div>
                )}

                {event.remarks && <p className="mt-2 text-sm text-slate-600">{event.remarks}</p>}

                {companionDocsForEvent(document.companionDocs, event).length > 0 && (
                  <div className="mt-2 space-y-1.5 border-l-2 border-emerald-200 pl-2.5">
                    {companionDocsForEvent(document.companionDocs, event).map((doc) => (
                      <CompanionDocBadge key={doc.id} doc={doc} />
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {document.events.length === 0 && (
            <p className="mt-4 text-sm text-slate-500">No history recorded yet.</p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Details</h2>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Document type</dt>
              <dd className="text-right font-medium text-slate-800">{document.docType || '—'}</dd>
            </div>
            {document.sla?.dueAt && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">ARTA / SLA due</dt>
                <dd className="text-right font-medium text-slate-800">{fmtDateTime(document.sla.dueAt)}{document.sla.slaDays ? ` (${document.sla.slaDays}d)` : ''}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Date / time</dt>
                <dd className="text-right font-medium text-slate-800">{fmtDateTime(document.docDate)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Amount</dt>
              <dd className="text-right font-medium tabular-nums text-slate-800">
                {fmtMoney(document.value)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Recorded by</dt>
              <dd className="text-right font-medium text-slate-800">{document.createdBy.fullName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Recorded on</dt>
              <dd className="text-right font-medium text-slate-800">
                {fmtDateTime(document.createdAt)}
              </dd>
            </div>
            {document.completedAt && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Completed on</dt>
                <dd className="text-right font-medium text-slate-800">
                  {fmtDateTime(document.completedAt)}
                </dd>
              </div>
            )}
            {document.archivedAt && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Archived on</dt>
                <dd className="text-right font-medium text-slate-800">
                  {fmtDateTime(document.archivedAt)}
                </dd>
              </div>
            )}
          </dl>

          {document.content && (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Content</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{document.content}</p>
            </div>
          )}
        </section>
      </div>

      {routing && <RouteDialog doc={routingDoc} onClose={() => setRouting(false)} />}

      
      
      {confirmReceive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">Receive document?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Confirm receipt of <span className="font-medium text-slate-800">{document.trackingNo}</span>.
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
                onClick={() => { setConfirmReceive(false); setReceiveRemarks('') }}
                disabled={receiveMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={() => receiveMutation.mutate(receiveRemarks.trim())}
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
      {confirmComplete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">Mark document as completed?</h2>
            <p className="mt-2 text-sm text-slate-600">
              This will mark <span className="font-medium text-slate-800">{document.trackingNo}</span> as completed.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmComplete(false)}
                disabled={completeMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={() => completeMutation.mutate()}
                disabled={completeMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                <CheckCircle2 size={16} />
                {completeMutation.isPending ? 'Completing...' : 'Complete document'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmArchive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">Archive document?</h2>
            <p className="mt-2 text-sm text-slate-600">
              This will move <span className="font-medium text-slate-800">{document.trackingNo}</span> to the
              archived list. You can still view it later.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmArchive(false)}
                disabled={archiveMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={() => archiveMutation.mutate()}
                disabled={archiveMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-900 disabled:opacity-60"
              >
                <Archive size={16} />
                {archiveMutation.isPending ? 'Archiving…' : 'Archive document'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
