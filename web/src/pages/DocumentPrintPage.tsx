import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Printer } from 'lucide-react'
import { PrintCompanionDocs, companionDocHeading, companionDocsForEvent } from '../components/CompanionDocs'
import { api } from '../lib/api'
import { fmtDateTime, fmtDuration, fmtMoney } from '../lib/format'
import type { DocumentDetail } from '../lib/types'

function label(action: string) {
  return action.replace(/_/g, ' ')
}

export default function DocumentPrintPage() {
  const { id } = useParams<{ id: string }>()
  const { data: doc, isLoading, isError } = useQuery({
    queryKey: ['document', id],
    queryFn: async () => (await api<{ document: DocumentDetail }>(`/documents/${id}`)).document,
    enabled: Boolean(id),
  })

  useEffect(() => {
    if (doc) document.title = `DTS Slip - ${doc.trackingNo}`
    return () => { document.title = 'SDO SAGAY DTS' }
  }, [doc])

  if (isLoading) return <div className="p-8 text-sm text-slate-600">Loading document...</div>
  if (isError || !doc) {
    return (
      <div className="p-8">
        <p className="text-sm text-red-700">Document not found.</p>
        <Link to="/" className="mt-2 inline-block text-sm text-sky-700 underline">Back</Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
          <Link to={`/documents/${doc.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-sky-700 hover:underline">
            <ArrowLeft size={16} /> Back to document
          </Link>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            <Printer size={16} /> Print slip
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <div className="border-b border-slate-300 pb-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img src="/sagay-logo.png" alt="SDO Sagay logo" className="h-14 w-14 object-contain" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">Schools Division of Sagay</p>
                  <h1 className="text-xl font-bold text-slate-900">Document Tracking Slip</h1>
                  <p className="text-sm text-slate-600">SDO SAGAY DTS</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Tracking No.</p>
                <p className="text-lg font-bold text-sky-800">{doc.trackingNo}</p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Subject</p><p className="mt-0.5 text-sm font-semibold text-slate-900">{doc.subject}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Document type</p><p className="mt-0.5 text-sm text-slate-800">{doc.docType || '-'}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Current office</p><p className="mt-0.5 text-sm text-slate-800">{doc.currentOffice ? `${doc.currentOffice.code} - ${doc.currentOffice.name}` : '-'}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Status</p><p className="mt-0.5 text-sm text-slate-800">{doc.status.replace(/_/g, ' ')}{doc.pendingReceipt ? ' (Awaiting receipt)' : ''}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Date / time</p><p className="mt-0.5 text-sm text-slate-800">{fmtDateTime(doc.docDate)}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Amount</p><p className="mt-0.5 text-sm text-slate-800">{fmtMoney(doc.value)}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Recorded by</p><p className="mt-0.5 text-sm text-slate-800">{doc.createdBy.fullName}</p></div>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Recorded on</p><p className="mt-0.5 text-sm text-slate-800">{fmtDateTime(doc.createdAt)}</p></div>
            {doc.arrivedAt && doc.status !== 'COMPLETED' && doc.status !== 'ARCHIVED' && (
              <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Time in current office</p><p className="mt-0.5 text-sm text-slate-800">{fmtDuration(doc.arrivedAt)}</p></div>
            )}
            {doc.completedAt && (
              <div><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed on</p><p className="mt-0.5 text-sm text-slate-800">{fmtDateTime(doc.completedAt)}</p></div>
            )}
          </div>

          {doc.content && (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Content / notes</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{doc.content}</p>
            </div>
          )}

          {(doc.companionDocs?.length ?? 0) > 0 && (
            <div className="mt-6 border-t border-slate-300 pt-4">
              <h2 className="text-sm font-semibold text-slate-900">Companion documents / requirements</h2>
              <table className="mt-3 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-slate-600">
                    <th className="py-2 pr-3 font-semibold">Document</th>
                    <th className="py-2 pr-3 font-semibold">Reference no.</th>
                    <th className="py-2 pr-3 font-semibold">Amount</th>
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 font-semibold">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.companionDocs ?? []).map((c) => (
                    <tr key={c.id} className="border-b border-slate-200 align-top text-slate-700">
                      <td className="py-2 pr-3 font-medium text-emerald-800">{companionDocHeading(c)}</td>
                      <td className="py-2 pr-3">{c.referenceNo || '-'}</td>
                      <td className="py-2 pr-3">{c.amount == null ? '-' : fmtMoney(c.amount)}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{c.docDate ? fmtDateTime(c.docDate) : '-'}</td>
                      <td className="py-2">{c.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-6 border-t border-slate-300 pt-4">
            <h2 className="text-sm font-semibold text-slate-900">Routing / Action History</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-slate-600">
                    <th className="py-2 pr-3 font-semibold">Date / time</th>
                    <th className="py-2 pr-3 font-semibold">Action</th>
                    <th className="py-2 pr-3 font-semibold">From</th>
                    <th className="py-2 pr-3 font-semibold">To</th>
                    <th className="py-2 pr-3 font-semibold">Status / Instructions</th>
                    <th className="py-2 pr-3 font-semibold">Remarks</th>
                    <th className="py-2 font-semibold">By</th>
                  </tr>
                </thead>
                <tbody>
                  {[...(doc.events ?? [])].reverse().map((ev) => (
                    <tr key={ev.id} className="border-b border-slate-200 align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-slate-700">{fmtDateTime(ev.createdAt)}</td>
                      <td className="py-2 pr-3 text-slate-800">{label(ev.action)}</td>
                      <td className="py-2 pr-3 text-slate-700">{ev.fromOffice?.code || '-'}</td>
                      <td className="py-2 pr-3 text-slate-700">{(ev.toOffices && ev.toOffices.length > 0 ? ev.toOffices.map((o) => o.code).join(', ') : ev.toOffice?.code) || '-'}</td>
                      <td className="py-2 pr-3 text-slate-700">
                        {ev.status ? ev.status.replace(/_/g, ' ') : '-'}
                        {Array.isArray(ev.attentionTo) && ev.attentionTo.length > 0 && (
                          <div className="mt-1 text-[11px] text-sky-700">For/Attention: {ev.attentionTo.join(', ')}</div>
                        )}
                        {Array.isArray(ev.instructions) && ev.instructions.length > 0 && (
                          <div className="mt-1 text-[11px] text-slate-500">Instructions: {ev.instructions.join(', ')}</div>
                        )}
                        <PrintCompanionDocs docs={companionDocsForEvent(doc.companionDocs, ev)} />
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{ev.remarks || '-'}</td>
                      <td className="py-2 text-slate-700">{ev.actedBy?.fullName || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-8 border-t border-slate-200 pt-6 text-xs text-slate-600 print:mt-10">
            <div>
              <p>Printed: {fmtDateTime(new Date().toISOString())}</p>
            </div>
            <div className="text-right">
              <p className="border-t border-slate-400 pt-1">Received by / Signature / Date</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
