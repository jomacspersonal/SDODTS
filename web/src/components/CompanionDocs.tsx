import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Paperclip, Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import {
  COMPANION_DOC_KINDS,
  companionDocLabel,
  suggestedCompanionKind,
  type CompanionDocDraft,
  type CompanionDocKind,
} from '../lib/constants'
import type { CompanionDoc, DocumentEvent } from '../lib/types'
import { useToast } from './ToastProvider'

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100'

export function emptyCompanionDraft(officeCode?: string | null): CompanionDocDraft {
  return {
    kind: suggestedCompanionKind(officeCode),
    customLabel: '',
    referenceNo: '',
    amount: '',
    docDate: '',
    notes: '',
  }
}

export function toCompanionPayload(rows: CompanionDocDraft[]) {
  return rows
    .filter((row) => row.kind === 'OTHER' ? row.customLabel.trim() : true)
    .map((row) => ({
      kind: row.kind,
      customLabel: row.kind === 'OTHER' ? row.customLabel.trim() : null,
      referenceNo: row.referenceNo.trim() || null,
      amount: row.amount.trim() || null,
      docDate: row.docDate || null,
      notes: row.notes.trim() || null,
    }))
}

export function companionDocsForEvent(
  docs: CompanionDoc[] | undefined,
  event: DocumentEvent
): CompanionDoc[] {
  return (docs ?? []).filter((doc) => doc.eventId === event.id)
}

export function companionDocHeading(doc: CompanionDoc): string {
  return companionDocLabel(doc.kind, doc.customLabel)
}

function formatAmount(amount: string | null): string | null {
  if (amount == null || amount === '') return null
  const n = Number(amount)
  if (!Number.isFinite(n)) return null
  return `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDate(date: string | null): string | null {
  if (!date) return null
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
}

/** Reusable editor used inside the Route/Forward dialog. */
export function CompanionDocsEditor({
  rows,
  onChange,
  officeCode,
}: {
  rows: CompanionDocDraft[]
  onChange: (rows: CompanionDocDraft[]) => void
  officeCode?: string | null
}) {
  function update(index: number, patch: Partial<CompanionDocDraft>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
            <Paperclip size={13} /> Companion documents / requirements (optional)
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Record OBR, Voucher, IRS, Procurement docs, Payroll, etc. attached along the route.
            These stay under this tracking number and appear in Tracking History.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange([...rows, emptyCompanionDraft(officeCode)])}
          className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50"
        >
          <Plus size={13} /> Add document
        </button>
      </div>

      {rows.length > 0 && (
        <div className="mt-3 space-y-2.5">
          {rows.map((row, index) => (
            <div key={index} className="rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Type</label>
                  <select
                    className={inputClass}
                    value={row.kind}
                    onChange={(event) => update(index, { kind: event.target.value as CompanionDocKind })}
                  >
                    {COMPANION_DOC_KINDS.map((kind) => (
                      <option key={kind.value} value={kind.value}>{kind.label}</option>
                    ))}
                  </select>
                </div>
                {row.kind === 'OTHER' && (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">Label</label>
                    <input
                      className={inputClass}
                      placeholder="e.g. Inspection Report"
                      value={row.customLabel}
                      onChange={(event) => update(index, { customLabel: event.target.value })}
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Reference no.</label>
                  <input
                    className={inputClass}
                    placeholder="OBR / DV / IRS no."
                    value={row.referenceNo}
                    onChange={(event) => update(index, { referenceNo: event.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Amount (₱)</label>
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Optional"
                    value={row.amount}
                    onChange={(event) => update(index, { amount: event.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Document date</label>
                  <input
                    className={inputClass}
                    type="date"
                    value={row.docDate}
                    onChange={(event) => update(index, { docDate: event.target.value })}
                  />
                </div>
                <div className={row.kind === 'OTHER' ? 'sm:col-span-2 lg:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Notes</label>
                  <input
                    className={inputClass}
                    placeholder="Optional note"
                    value={row.notes}
                    onChange={(event) => update(index, { notes: event.target.value })}
                  />
                </div>
              </div>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => onChange(rows.filter((_, i) => i !== index))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700"
                >
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Compact inline display of a companion doc entry (used in history & summary). */
export function CompanionDocBadge({ doc }: { doc: CompanionDoc }) {
  const amount = formatAmount(doc.amount)
  const date = formatDate(doc.docDate)
  return (
    <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-2.5 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
          {companionDocHeading(doc)}
        </span>
        {doc.referenceNo && <span className="font-medium text-slate-700">No. {doc.referenceNo}</span>}
        {amount && <span className="font-semibold text-slate-800">{amount}</span>}
        {date && <span className="text-slate-500">· {date}</span>}
      </div>
      {doc.notes && <p className="mt-1 text-[11px] text-slate-600">{doc.notes}</p>}
    </div>
  )
}

/** Full companion-document ledger on the document detail page. */
export function CompanionDocsPanel({
  documentId,
  docs,
  canAdd,
  officeCode,
  currentUserId,
  isAdmin,
}: {
  documentId: number
  docs: CompanionDoc[]
  canAdd: boolean
  officeCode?: string | null
  currentUserId: number
  isAdmin: boolean
}) {
  const qc = useQueryClient()
  const { showToast } = useToast()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<CompanionDocDraft[]>([emptyCompanionDraft(officeCode)])

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['document', String(documentId)] })
    qc.invalidateQueries({ queryKey: ['documents'] })
  }

  const add = useMutation({
    mutationFn: () =>
      api(`/documents/${documentId}/companion-docs`, {
        method: 'POST',
        body: JSON.stringify(toCompanionPayload(draft)[0]),
      }),
    onSuccess: () => {
      setDraft([emptyCompanionDraft(officeCode)])
      setAdding(false)
      invalidate()
      showToast('Companion document recorded.')
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Unable to record companion document'),
  })

  const remove = useMutation({
    mutationFn: (id: number) =>
      api(`/documents/${documentId}/companion-docs/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate()
      showToast('Companion document removed.')
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Unable to remove entry'),
  })

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Paperclip size={15} className="text-emerald-600" /> Companion documents / requirements
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            OBR, Voucher, IRS, Procurement docs, Payroll — recorded under this tracking number.
          </p>
        </div>
        {canAdd && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
          >
            <Plus size={13} /> Record document
          </button>
        )}
      </div>

      {adding && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <CompanionDocsEditor rows={draft} onChange={setDraft} officeCode={officeCode} />
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setAdding(false); setDraft([emptyCompanionDraft(officeCode)]) }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={add.isPending || toCompanionPayload(draft).length === 0}
              onClick={() => add.mutate()}
              className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
            >
              {add.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}

      {docs.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">No companion documents recorded yet.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {docs.map((doc) => (
            <div key={doc.id} className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <CompanionDocBadge doc={doc} />
                <p className="mt-0.5 pl-1 text-[10px] text-slate-400">
                  Recorded by {doc.createdBy.fullName}
                  {doc.eventId ? ' on routing' : ' on hand'}
                </p>
              </div>
              {(isAdmin || doc.createdById === currentUserId) && (
                <button
                  type="button"
                  onClick={() => remove.mutate(doc.id)}
                  title="Remove entry"
                  className="mt-1 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Printable companion-document rows nested under a history event. */
export function PrintCompanionDocs({ docs }: { docs: CompanionDoc[] }) {
  if (docs.length === 0) return null
  return (
    <div className="mt-1.5 space-y-1">
      {docs.map((doc) => {
        const amount = formatAmount(doc.amount)
        return (
          <div key={doc.id} className="text-[11px] text-emerald-800">
            Attached: <span className="font-semibold">{companionDocHeading(doc)}</span>
            {doc.referenceNo ? ` (No. ${doc.referenceNo})` : ''}
            {amount ? ` · ${amount}` : ''}
            {doc.docDate ? ` · ${formatDate(doc.docDate)}` : ''}
            {doc.notes ? ` — ${doc.notes}` : ''}
          </div>
        )
      })}
    </div>
  )
}
