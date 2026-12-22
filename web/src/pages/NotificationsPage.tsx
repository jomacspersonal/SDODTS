import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Bell, CheckCheck, Clock, X } from 'lucide-react'
import { api } from '../lib/api'
import { alertKey, clearAlert, clearAlerts, getClearedAlerts, resetClearedAlerts } from '../lib/alerts'
import { fmtDateTime } from '../lib/format'
import type { OverdueResponse } from '../lib/types'
import OfficeBadge from '../components/OfficeBadge'
import StatusBadge from '../components/StatusBadge'

function ageLabel(hours: number): string {
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  const rem = hours % 24
  return rem === 0 ? `${days}d` : `${days}d ${rem}h`
}

export default function NotificationsPage() {
  const [cleared, setCleared] = useState<Record<string, number>>(() => getClearedAlerts())
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['overdue'],
    queryFn: () => api<OverdueResponse>('/dashboard/overdue'),
    refetchInterval: 60_000,
  })

  const allItems = data?.items ?? []
  const items = allItems.filter((doc) => !cleared[alertKey(doc)])
  const counts = data?.counts

  function dismissOne(key: string) {
    clearAlert(key)
    setCleared(getClearedAlerts())
  }
  function dismissAll() {
    clearAlerts(items.map((d) => alertKey(d)))
    setCleared(getClearedAlerts())
  }
  function restore() {
    resetClearedAlerts()
    setCleared({})
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Overdue documents</h1>
          <p className="mt-1 text-sm text-slate-500">
            Documents that have been sitting in an office for 24 hours or more.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {counts && (
            <>
              <span className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 ring-1 ring-amber-200">24h+: {counts.warning}</span>
              <span className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-200">72h+: {counts.overdue}</span>
              <span className="rounded-lg bg-orange-50 px-3 py-2 text-sm font-medium text-orange-800 ring-1 ring-orange-200">Not received 24h+: {counts.incoming}</span>
            </>
          )}
          {items.length > 0 && (
            <button onClick={dismissAll} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
              <CheckCheck size={15} /> Clear alerts
            </button>
          )}
          {allItems.length > 0 && items.length === 0 && (
            <button onClick={restore} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
              Show cleared
            </button>
          )}
        </div>
      </div>

      {isLoading && <p className="text-sm text-slate-500">Loading alerts...</p>}
      {isError && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error instanceof Error ? error.message : 'Unable to load alerts.'}
        </p>
      )}

      {!isLoading && !isError && items.length === 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-sm text-emerald-800">
          <div className="flex items-center gap-2 font-medium"><Bell size={16} /> No overdue documents or unreceived incoming documents right now.</div>
          {allItems.length > 0 && <p className="mt-2 text-emerald-700">Cleared alerts are hidden on this device. <button onClick={restore} className="font-medium underline">Show cleared</button></p>}
        </div>
      )}

      {items.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[980px] border-separate border-spacing-0 text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                {['Alert', 'Time at office', 'Tracking no.', 'Subject', 'Current office', 'Status', 'Arrived at', ''].map((h) => (
                  <th key={h} className="border-b border-slate-700 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((doc, index) => {
                const key = alertKey(doc)
                return (
                <tr key={key} className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                  <td className="border-b border-slate-100 px-3 py-3">
                    <div className="flex flex-col gap-1">
                      {doc.level === 'overdue' ? (
                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                          <AlertTriangle size={13} /> {doc.pendingReceipt ? 'Not received 72h+' : 'Overdue 72h+'}
                        </span>
                      ) : (
                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          <Clock size={13} /> {doc.pendingReceipt ? 'Not received 24h+' : '24h+ in office'}
                        </span>
                      )}
                      {doc.pendingReceipt && <span className="text-[11px] text-slate-500">Incoming - not received</span>}
                    </div>
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3 font-semibold text-slate-800">{ageLabel(doc.hoursAtOffice)}</td>
                  <td className="border-b border-slate-100 px-3 py-3">
                    <Link to={`/documents/${doc.id}`} className="font-semibold text-sky-800 hover:underline">{doc.trackingNo}</Link>
                  </td>
                  <td className="max-w-md border-b border-slate-100 px-3 py-3 text-slate-700">
                    <Link to={`/documents/${doc.id}`} className="hover:text-sky-800 hover:underline">{doc.subject}</Link>
                  </td>
                  <td className="border-b border-slate-100 px-3 py-3"><OfficeBadge office={doc.currentOffice} /></td>
                  <td className="border-b border-slate-100 px-3 py-3"><StatusBadge status={doc.status} /></td>
                  <td className="border-b border-slate-100 px-3 py-3 text-slate-600">{fmtDateTime(doc.arrivedAt)}</td>
                  <td className="border-b border-slate-100 px-3 py-3 text-right">
                    <button
                      onClick={() => dismissOne(key)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Clear this alert"
                      aria-label="Clear this alert"
                    >
                      <X size={15} />
                    </button>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
