import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarDays } from 'lucide-react'
import OfficeBadge from '../components/OfficeBadge'
import { api } from '../lib/api'
import type { OfficeSummaryResponse } from '../lib/types'
import { OfficeReport, StatCards } from './OfficeReportPage'

const KIND_OPTIONS = [
  { value: 'DIVISION_OFFICE', label: 'Division offices' },
  { value: 'SCHOOL', label: 'Schools' },
  { value: 'ALL', label: 'All' },
] as const
type KindFilter = (typeof KIND_OPTIONS)[number]['value']

export default function ReportsPage() {
  const [kind, setKind] = useState<KindFilter>('DIVISION_OFFICE')
  const navigate = useNavigate()

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reports', 'offices', kind],
    queryFn: () => api<OfficeSummaryResponse>(`/reports/offices?kind=${kind}`),
  })

  const offices = data?.offices ?? []
  const totals = data?.totals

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

  // A regular office or school only ever gets its own summary back.
  if (offices.length === 1) {
    return <OfficeReport summary={offices[0]} />
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Office summary</h1>
          <p className="mt-1 text-sm text-slate-500">
            How many documents each office has received, routed out, completed, and archived.
            Click an office to see the documents behind the numbers.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Summary scope">
          {KIND_OPTIONS.map((option) => (
            <button
              key={option.value}
              onClick={() => setKind(option.value)}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                kind === option.value
                  ? 'bg-slate-800 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-sky-50 hover:text-sky-800'
              }`}
            >
              {option.label}
            </button>
          ))}
          <Link
            to="/reports"
            className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900"
          >
            <CalendarDays size={16} /> Monthly summary
          </Link>
        </nav>
      </div>

      {totals && (
        <div className="mb-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Totals for {kind === 'ALL' ? 'all offices and schools' : kind === 'SCHOOL' ? 'schools' : 'division offices'}
          </p>
          <StatCards summary={totals} />
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-slate-900">Per-office breakdown</h2>
          <p className="mt-1 text-sm text-slate-500">
            Received = documents the office has accepted. Routed out = documents it has sent on.
          </p>
        </div>

        {offices.length === 0 ? (
          <p className="m-4 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-500">
            No offices to show for this scope.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-separate border-spacing-0 text-sm">
              <thead className="bg-slate-800 text-white">
                <tr>
                  {[
                    'Office / school',
                    'Received',
                    'Routed out',
                    'On hand now',
                    'Awaiting receipt',
                    'Completed',
                    'Archived',
                    '',
                  ].map((header, index) => (
                    <th
                      key={`${header}-${index}`}
                      className={`border-b border-slate-700 px-3 py-3 text-xs font-semibold uppercase tracking-wider ${
                        index === 0 || index === 7 ? 'text-left' : 'text-right'
                      }`}
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {offices.map((office, index) => (
                  <tr
                    key={office.id}
                    onClick={() => navigate(`/reports/offices/${office.id}`)}
                    className={`cursor-pointer transition-colors hover:bg-sky-50 ${
                      index % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                    }`}
                  >
                    <td className="border-b border-slate-100 px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <OfficeBadge office={office} />
                        <div>
                          <Link
                            to={`/reports/offices/${office.id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="font-medium text-slate-800 hover:text-sky-800 hover:underline"
                          >
                            {office.name}
                          </Link>
                          <p className="text-xs text-slate-400">{office.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums font-medium text-slate-700">
                      {office.received.toLocaleString()}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">
                      {office.routed.toLocaleString()}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">
                      {office.onHand.toLocaleString()}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">
                      {office.awaiting.toLocaleString()}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">
                      {office.completed.toLocaleString()}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right tabular-nums text-slate-700">
                      {office.archived.toLocaleString()}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-700">
                        View <ArrowRight size={13} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
