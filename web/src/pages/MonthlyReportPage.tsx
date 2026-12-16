import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { api } from '../lib/api'
import type { MonthlyMatrix, MonthlyReport, Office } from '../lib/types'

const MONTH_LABELS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
]

const selectClass =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100'

function MatrixTable({
  title,
  description,
  labelHeader,
  matrix,
}: {
  title: string
  description: string
  labelHeader: string
  matrix: MonthlyMatrix
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 p-4 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>

      {matrix.rows.length === 0 ? (
        <p className="m-4 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-500">
          No documents recorded for this year and filter.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-separate border-spacing-0 text-xs">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="sticky left-0 z-10 min-w-44 border-b border-slate-700 bg-slate-800 px-3 py-2.5 text-left font-semibold uppercase tracking-wider">
                  {labelHeader}
                </th>
                {MONTH_LABELS.map((month) => (
                  <th
                    key={month}
                    className="border-b border-slate-700 px-2 py-2.5 text-right font-semibold"
                  >
                    {month}
                  </th>
                ))}
                <th className="border-b border-slate-700 bg-slate-900 px-3 py-2.5 text-right font-semibold">
                  TOTAL
                </th>
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.key}>
                  <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-3 py-2.5">
                    <p className="font-medium text-slate-700">{row.label}</p>
                    {row.detail && <p className="mt-0.5 text-[11px] text-slate-400">{row.detail}</p>}
                  </td>
                  {row.months.map((value, index) => (
                    <td
                      key={index}
                      className={`border-b border-slate-100 px-2 py-2.5 text-right tabular-nums ${
                        value === 0 ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      {value.toLocaleString()}
                    </td>
                  ))}
                  <td className="border-b border-slate-100 px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                    {row.total.toLocaleString()}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100">
                <td className="sticky left-0 z-10 border-b border-slate-200 bg-slate-100 px-3 py-2.5 text-left font-bold uppercase tracking-wide text-slate-700">
                  TOTAL
                </td>
                {matrix.totals.map((value, index) => (
                  <td
                    key={index}
                    className="border-b border-slate-200 px-2 py-2.5 text-right font-semibold tabular-nums text-slate-900"
                  >
                    {value.toLocaleString()}
                  </td>
                ))}
                <td className="border-b border-slate-200 px-3 py-2.5 text-right font-bold tabular-nums text-slate-900">
                  {matrix.grandTotal.toLocaleString()}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function MonthlyReportPage() {
  const [year, setYear] = useState<number | null>(null)
  const [officeId, setOfficeId] = useState<number | null>(null)

  const params = new URLSearchParams()
  if (year !== null) params.set('year', String(year))
  if (officeId !== null) params.set('officeId', String(officeId))
  const queryString = params.toString()

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['reports', 'monthly', year, officeId],
    queryFn: () =>
      api<MonthlyReport>(`/reports/monthly${queryString ? `?${queryString}` : ''}`),
  })

  const { data: officeData } = useQuery({
    queryKey: ['offices'],
    queryFn: () => api<{ offices: Office[] }>('/offices'),
  })

  const offices = officeData?.offices ?? []
  const divisionOffices = offices
    .filter((office) => office.kind === 'DIVISION_OFFICE')
    .sort((a, b) => a.code.localeCompare(b.code))
  const schools = offices
    .filter((office) => office.kind === 'SCHOOL')
    .sort((a, b) => a.code.localeCompare(b.code))

  const effectiveOfficeId = officeId ?? data?.officeId ?? null
  const selectedOffice = offices.find((office) => office.id === effectiveOfficeId)
  const activeYear = year ?? data?.year ?? ''
  const years = data?.years ?? []

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm">
            <Link to="/reports/offices" className="inline-flex items-center gap-1 text-sky-700 hover:underline">
              <ArrowLeft size={14} /> Per-office summary
            </Link>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Monthly summary</h1>
          <p className="mt-1 text-sm text-slate-500">
            Documents received, routed per office, and routed status — by month.
            {data && (
              <>
                {' '}Showing{' '}
                <span className="font-medium text-slate-700">
                  {selectedOffice ? selectedOffice.name : 'all offices'}
                </span>{' '}
                for {data.year}.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
            Year
            <select
              value={activeYear}
              onChange={(event) => setYear(Number(event.target.value))}
              className={selectClass}
            >
              {years.length === 0 && activeYear !== '' && (
                <option value={activeYear}>{activeYear}</option>
              )}
              {years.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          {data?.seesAll && (
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Office / school
              <select
                value={effectiveOfficeId ?? ''}
                onChange={(event) =>
                  setOfficeId(event.target.value ? Number(event.target.value) : null)
                }
                className={`${selectClass} max-w-64`}
              >
                <option value="">All offices and schools</option>
                <optgroup label="Division offices">
                  {divisionOffices.map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.code} — {office.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Schools">
                  {schools.map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.code} — {office.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          )}
        </div>
      </div>

      {isLoading && <p className="text-sm text-slate-500">Loading monthly summary…</p>}

      {isError && (
        <p className="mb-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error instanceof Error ? error.message : 'Unable to load the monthly summary.'}
        </p>
      )}

      {data && (
        <div className="space-y-6">
          <MatrixTable
            title="Summary of documents received"
            description="Documents accepted by month, grouped by document type."
            labelHeader="Document type"
            matrix={data.received}
          />
          <MatrixTable
            title="Summary of documents routed per office"
            description="Documents sent out per office, by month."
            labelHeader="Office"
            matrix={data.routedPerOffice}
          />
          <MatrixTable
            title="Summary of routed status"
            description="Routed documents per outcome, by month."
            labelHeader="Status"
            matrix={data.routedStatus}
          />
        </div>
      )}
    </div>
  )
}
