import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useToast } from './ToastProvider'
import { api } from '../lib/api'
import {
  ACTION_SLIP_GROUPS,
  INSTRUCTIONS,
  OSDS_ROUTE_STATUS_OPTIONS,
  ROUTE_STATUS_OPTIONS,
  WITH_INSTRUCTION,
  type ActionSlipDestination,
} from '../lib/constants'
import { useOffices } from '../lib/hooks'
import type { DocumentListItem, Office } from '../lib/types'
import { CompanionDocsEditor, toCompanionPayload } from './CompanionDocs'
import type { CompanionDocDraft } from '../lib/constants'

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100'

function destinationLabel(office: Office): string {
  return office.kind === 'SCHOOL' ? office.name : `${office.code} — ${office.name}`
}

type Mode = 'osds' | 'submit' | 'forward' | 'return'

const LAST_ROUTE_KEY = 'dts:lastRouteTo'
function getLastRouteTo(): number | null {
  try { const v = Number(localStorage.getItem(LAST_ROUTE_KEY)); return Number.isFinite(v) && v > 0 ? v : null } catch { return null }
}
function setLastRouteTo(id: number) {
  try { localStorage.setItem(LAST_ROUTE_KEY, String(id)) } catch {}
}

export default function RouteDialog({
  doc,
  onClose,
}: {
  doc: DocumentListItem
  onClose: () => void
}) {
  const { data: offices, isLoading } = useOffices()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  // Four flows:
  //  - OSDS: pick a status. "With instruction" opens the ACTION SLIP, where
  //    several destinations share one set of instructions and each gets its
  //    own tracking copy. The other statuses go to a single destination.
  //  - School: submit only to OSDS (schools cannot route to other schools).
  //  - Forward: first move of a document created by an office.
  //  - Return: sending back a document the office received.
  const fromOsds = doc.currentOffice?.code === 'OSDS'
  const fromSchool = doc.currentOffice?.kind === 'SCHOOL'
  const hasBeenRouted = (doc._count?.events ?? 0) > 0
  const mode: Mode = fromOsds
    ? 'osds'
    : fromSchool
      ? 'submit'
      : hasBeenRouted
        ? 'return'
        : 'forward'

  const allOffices = offices ?? []
  const osdsOffice = allOffices.find((office) => office.code === 'OSDS')
  const officeByCode = new Map(allOffices.map((office) => [office.code, office]))

  const destinations = allOffices.filter(
    (office) =>
      office.id !== doc.currentOfficeId &&
      !(fromOsds && office.code === 'OSDS') &&
      office.routable !== false
  )
  const officeUnits = destinations.filter((office) => office.kind !== 'SCHOOL')
  const schoolUnits = destinations.filter((office) => office.kind === 'SCHOOL')

  const lastRouteTo = getLastRouteTo()
  const MAJOR_OFFICE_CODES = ['OSDS', 'ASDS', 'AOV', 'ACCOUNTING', 'BUDGET', 'SGOD']
  const quickPicks = (() => {
    const picks: Office[] = []
    const add = (o?: Office | null) => { if (o && !picks.some((p) => p.id === o.id) && o.id !== doc.currentOfficeId) picks.push(o) }
    for (const code of MAJOR_OFFICE_CODES) add(destinations.find((o) => o.code === code))
    add(destinations.find((o) => o.code === 'RECORDS'))
    add(destinations.find((o) => o.id === lastRouteTo))
    return picks.slice(0, 8)
  })()

  // ACTION SLIP options resolved to real offices (skip anything missing or
  // already sitting with this office). Group heads (AOV, CID Chief, SGOD
  // Chief) are selectable on their own.
  function resolveSlipDestination(option: ActionSlipDestination) {
    const office = officeByCode.get(option.officeCode)
    if (!office || office.id === doc.currentOfficeId) return null
    return { ...option, office }
  }

  const slipGroups = ACTION_SLIP_GROUPS.map((group) => ({
    label: group.label,
    head: group.head ? resolveSlipDestination(group.head) : null,
    options: group.options
      .map(resolveSlipDestination)
      .filter((option): option is ActionSlipDestination & { office: Office } => Boolean(option)),
  }))

  const [toOfficeId, setToOfficeId] = useState('')
  const [status, setStatus] = useState('FOR_SIGNATURE_APPROVAL')
  // ACTION SLIP: selected slip entries and the common instruction set. Entries
  // are keyed by label so SCHOOL HEAD and RECORDS stay distinct checkboxes
  // even though both route to the same office; copies are de-duplicated.
  const [selectedSlipKeys, setSelectedSlipKeys] = useState<string[]>([])
  const [selectedInstructions, setSelectedInstructions] = useState<string[]>([])
  const [companionRows, setCompanionRows] = useState<CompanionDocDraft[]>([])
  const [remarks, setRemarks] = useState('')
  const [error, setError] = useState('')

  const isSlip = mode === 'osds' && status === WITH_INSTRUCTION

  function slipKey(officeCode: string, label: string): string {
    return `${officeCode}::${label}`
  }

  const selectedSlipOffices = [
    ...new Set(selectedSlipKeys.map((key) => key.split('::')[0])),
  ]
    .map((code) => officeByCode.get(code))
    .filter((office): office is Office => Boolean(office))

  const mutation = useMutation({
    mutationFn: () => {
      if (mode === 'submit') {
        return api(`/documents/${doc.id}/route`, {
          method: 'POST',
          body: JSON.stringify({
            toOfficeId: osdsOffice?.id,
            status: 'IN_TRANSIT',
            companionDocs: toCompanionPayload(companionRows),
            remarks,
          }),
        })
      }

      if (isSlip) {
        return api(`/documents/${doc.id}/route`, {
          method: 'POST',
          body: JSON.stringify({
            status: WITH_INSTRUCTION,
            routes: selectedSlipOffices.map((office) => ({ toOfficeId: office.id })),
            instructions: selectedInstructions,
            companionDocs: toCompanionPayload(companionRows),
            remarks,
          }),
        })
      }

      return api(`/documents/${doc.id}/route`, {
        method: 'POST',
        body: JSON.stringify({
          toOfficeId: Number(toOfficeId),
          status,
          companionDocs: toCompanionPayload(companionRows),
          remarks,
        }),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['documents'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['document', String(doc.id)] })
      if (!isSlip && mode !== 'submit' && toOfficeId) setLastRouteTo(Number(toOfficeId))
      const message =
        mode === 'submit'
          ? 'Document submitted to OSDS successfully.'
          : isSlip
            ? 'Document routed with instruction successfully.'
            : mode === 'osds'
              ? 'Document routed successfully.'
              : 'Document forwarded successfully.'
      showToast(message)
      onClose()
      navigate('/documents?tab=current')
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Unable to route document')
    },
  })

  function toggleSlipDestination(code: string, label: string) {
    const key = slipKey(code, label)
    setSelectedSlipKeys((prev) =>
      prev.includes(key) ? prev.filter((entry) => entry !== key) : [...prev, key]
    )
  }

  function toggleInstruction(item: string) {
    setSelectedInstructions((prev) =>
      prev.includes(item) ? prev.filter((entry) => entry !== item) : [...prev, item]
    )
  }

  const title =
    mode === 'osds'
      ? isSlip
        ? 'Route with instruction'
        : 'Route document'
      : mode === 'submit'
        ? 'Submit to OSDS'
        : 'Forward document'

  const destinationLabelText =
    mode === 'osds' ? 'Route to' : 'Forward to'

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 backdrop-blur-[2px] sm:items-center">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-sky-100 bg-gradient-to-r from-sky-800 via-sky-700 to-cyan-700 px-5 py-4 text-white">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100/90">Document routing</p>
            <h2 className="mt-1 text-lg font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-sky-50/90">
              {doc.trackingNo} — {doc.subject}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-sky-100 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="space-y-4 p-5"
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            if (mode === 'submit' && !osdsOffice) {
              setError('The OSDS office is not configured')
              return
            }
            if (isSlip && selectedSlipOffices.length === 0) {
              setError('Check at least one destination on the action slip')
              return
            }
            if (!isSlip && mode !== 'submit' && !toOfficeId) {
              setError(
                mode === 'osds'
                  ? 'Choose where to route the document'
                  : 'Choose where to forward the document'
              )
              return
            }
            mutation.mutate()
          }}
        >
          {mode === 'submit' ? (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
              This will send the document to the Office of the Schools Division Superintendent
              for processing.
            </p>
          ) : (
            <>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">
                  {mode === 'osds' ? 'Status' : 'Status after forwarding'}
                </span>
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                  className={inputClass}
                >
                  {(mode === 'osds' ? OSDS_ROUTE_STATUS_OPTIONS : ROUTE_STATUS_OPTIONS).map(
                    (option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    )
                  )}
                </select>
              </label>

              {isSlip ? (
                <>
                  <section>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-800">ACTION SLIP</h3>
                      <span className="text-xs text-slate-500">
                        {selectedSlipOffices.length} destination
                        {selectedSlipOffices.length === 1 ? '' : 's'} checked
                      </span>
                    </div>
                    <div className="max-h-[45vh] space-y-3 overflow-y-auto rounded-lg border border-slate-200 p-3">
                      {slipGroups.map((group) => {
                        const head = group.head
                        const isAttentionGroup = ['SGOD','CID','AOV'].includes(head?.officeCode ?? '')
                        return (
                        <div key={group.label}>
                          {head ? (
                            <label className="mb-1 flex items-center gap-2 rounded-md px-1.5 py-1 text-xs font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-50">
                              <input
                                type="checkbox"
                                checked={selectedSlipKeys.includes(
                                  slipKey(head.officeCode, head.label)
                                )}
                                onChange={() =>
                                  toggleSlipDestination(head.officeCode, head.label)
                                }
                                className="mt-0.5"
                              />
                              {group.label}
                              <span className="font-normal normal-case tracking-normal text-slate-400">
                                {isAttentionGroup ? '(route to chief; sub-units = attention only)' : '(route to the head)'}
                              </span>
                            </label>
                          ) : (
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                              {group.label}
                            </p>
                          )}
                          <div className="grid gap-1 sm:grid-cols-2">
                            {group.options.map((option) => { const subAsAttention = isAttentionGroup; return (
                              <label
                                key={option.officeCode}
                                className="flex items-start gap-2 rounded-md px-1.5 py-1 text-sm text-slate-700 hover:bg-slate-50"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedSlipKeys.includes(
                                    slipKey(option.officeCode, option.label)
                                  )}
                                  onChange={() =>
                                    toggleSlipDestination(option.officeCode, option.label)
                                  }
                                  className="mt-0.5"
                                />
                                <span>
                                  {option.label}
                                  <span className="ml-1 text-xs text-slate-400">
                                    ({option.office.code}){subAsAttention ? ' · attention' : ''}
                                  </span>
                                </span>
                              </label>
                            )})}
                          </div>
                        </div>
                        )
                      })}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">SGOD/CID/AOV:</span> the document is routed to the <span className="font-medium">Chief only</span>. Checked sub-units are saved as internal <span className="font-medium">For/Attention</span> notes (nested under the chief in tracking history), not separate DTS destinations. Other checked offices receive their own tracking copy.
                    </p>
                  </section>

                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold text-slate-800">
                      Instructions{' '}
                      <span className="font-normal text-slate-500">
                        (applied to every checked destination)
                      </span>
                    </legend>
                    <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
                      {INSTRUCTIONS.map((item) => (
                        <label key={item} className="flex items-start gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={selectedInstructions.includes(item)}
                            onChange={() => toggleInstruction(item)}
                            className="mt-0.5"
                          />
                          {item}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </>
              ) : (
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">
                    {destinationLabelText}
                  </span>
                  {quickPicks.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      <span className="mr-1 self-center text-xs text-slate-500">Quick pick:</span>
                      {quickPicks.map((office) => (
                        <button
                          key={office.id}
                          type="button"
                          onClick={() => setToOfficeId(String(office.id))}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${String(office.id) === toOfficeId ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
                        >
                          {office.code}
                        </button>
                      ))}
                    </div>
                  )}
                  <select
                    value={toOfficeId}
                    onChange={(event) => setToOfficeId(event.target.value)}
                    className={inputClass}
                  >
                    <option value="">Select office or school…</option>
                    {officeUnits.length > 0 && (
                      <optgroup label="Division offices">
                        {officeUnits.map((office) => (
                          <option key={office.id} value={office.id}>
                            {destinationLabel(office)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {schoolUnits.length > 0 && (
                      <optgroup label="Schools">
                        {schoolUnits.map((office) => (
                          <option key={office.id} value={office.id}>
                            {destinationLabel(office)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
              )}
            </>
          )}

          {mode === 'return' && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
              Instructions are only available at the Office of the Schools Division
              Superintendent. Just record the outcome and where the document is forwarded.
            </p>
          )}

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Remarks</span>
            <textarea
              value={remarks}
              onChange={(event) => setRemarks(event.target.value)}
              rows={3}
              className={inputClass}
              placeholder="Optional notes for the receiving office"
            />
          </label>

          <CompanionDocsEditor
            rows={companionRows}
            onChange={setCompanionRows}
            officeCode={doc.currentOffice?.code}
          />

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending || isLoading}
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
            >
              {mutation.isPending ? 'Saving…' : title}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
