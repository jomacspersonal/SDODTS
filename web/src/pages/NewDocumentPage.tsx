import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarClock, Building2, FilePlus2 } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../components/ToastProvider'
import { api } from '../lib/api'
import { DOCUMENT_TYPES } from '../lib/constants'
import { fmtDateTime } from '../lib/format'
import { useOffices } from '../lib/hooks'
import type { DocumentDetail } from '../lib/types'

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100'

export default function NewDocumentPage() {
  const { user } = useAuth()
  const { data: offices } = useOffices()
  const { data: docTypeData } = useQuery({
    queryKey: ['document-types'],
    queryFn: () => api<{ items: Array<{ id: number; name: string }> }>('/document-types'),
  })
  const documentTypes = (docTypeData?.items ?? []).map((item) => item.name)
  const typeOptions = documentTypes.length > 0 ? documentTypes : DOCUMENT_TYPES
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [docType, setDocType] = useState('')
  const [subject, setSubject] = useState('')
  const [content, setContent] = useState('')
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [capturedAt] = useState(() => new Date().toISOString())

  const myOffice = offices?.find((office) => office.id === user?.officeId) ?? null

  const createMutation = useMutation({
    mutationFn: () =>
      api<{ document: DocumentDetail }>('/documents', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          subject,
          content,
          value: value.trim() === '' ? null : value,
        }),
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['documents'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      showToast(`Document ${result.document.trackingNo} was created successfully.`)
      navigate(`/documents/${result.document.id}`)
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Unable to save document')
    },
  })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!subject.trim()) {
      setError('Subject is required')
      return
    }
    createMutation.mutate()
  }

  return (
    <div>
      <Link
        to="/documents"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:underline"
      >
        <ArrowLeft size={16} /> Back to documents
      </Link>

      <div className="mx-auto mt-4 max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-sky-100 bg-gradient-to-r from-sky-800 via-sky-700 to-cyan-700 px-6 py-6 text-white sm:px-8">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-white/15 p-3 ring-1 ring-white/20">
              <FilePlus2 size={24} />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-100/90">Document entry</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">New document</h1>
              <p className="mt-2 text-sm text-sky-50/90">
                Record a new document. Tracking number, date/time, and office are captured automatically.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-4 sm:grid-cols-2 sm:px-8">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="mt-0.5 rounded-lg bg-sky-50 p-2 text-sky-700">
              <CalendarClock size={18} />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Date & time stamp</p>
              <p className="mt-1 text-sm font-semibold text-slate-800">{fmtDateTime(capturedAt)}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="mt-0.5 rounded-lg bg-sky-50 p-2 text-sky-700">
              <Building2 size={18} />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Office</p>
              <p className="mt-1 text-sm font-semibold text-slate-800">
                {myOffice ? `${myOffice.code} — ${myOffice.name}` : '—'}
              </p>
            </div>
          </div>
        </div>

        <form className="space-y-5 px-6 py-6 sm:px-8" onSubmit={handleSubmit}>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Document type</span>
            <select
              value={docType}
              onChange={(event) => setDocType(event.target.value)}
              className={inputClass}
            >
              <option value="">Select document type...</option>
              {typeOptions.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Subject <span className="text-red-500">*</span></span>
            <input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              required
              autoFocus
              placeholder="Short description of the document"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Content / particulars</span>
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              rows={5}
              placeholder="Details, particulars, or summary of the document"
              className={inputClass}
            />
          </label>

          <label className="block max-w-xs">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Amount (optional)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="0.00"
              className={inputClass}
            />
          </label>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-5">
            <Link
              to="/documents"
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              {createMutation.isPending ? 'Saving...' : 'Save document'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
