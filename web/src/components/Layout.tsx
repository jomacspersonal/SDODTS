import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, BarChart3, Bell, CheckCheck, Clock, LayoutDashboard, LogOut, Settings, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../lib/api'
import { alertKey, clearAlert, clearAlerts, getClearedAlerts } from '../lib/alerts'
import { fmtDateTime } from '../lib/format'
import type { OverdueResponse } from '../lib/types'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
    isActive
      ? 'bg-sky-800 text-white shadow-sm'
      : 'text-slate-600 hover:bg-sky-50 hover:text-sky-800'
  }`

function ageLabel(hours: number): string {
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  const rem = hours % 24
  return rem === 0 ? `${days}d` : `${days}d ${rem}h`
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [cleared, setCleared] = useState<Record<string, number>>(() => getClearedAlerts())
  const panelRef = useRef<HTMLDivElement | null>(null)

  const { data: overdue } = useQuery({
    queryKey: ['overdue'],
    queryFn: () => api<OverdueResponse>('/dashboard/overdue'),
    refetchInterval: 60_000,
  })
  const items = (overdue?.items ?? []).filter((doc) => !cleared[alertKey(doc)])
  const overdueCount = items.length

  useEffect(() => {
    setOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  function dismissOne(key: string) {
    clearAlert(key)
    setCleared(getClearedAlerts())
  }

  function dismissAll() {
    clearAlerts(items.map((d) => alertKey(d)))
    setCleared(getClearedAlerts())
  }

  async function handleLogout() {
    await logout()
    queryClient.clear()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen text-slate-800">
      <div className="h-1 bg-gradient-to-r from-sky-800 via-sky-600 to-cyan-500" />
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="mr-3 flex items-center gap-3">
            <img src="/sagay-logo.png" alt="SDO Sagay logo" className="h-20 w-20 object-contain" />
            <span className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-900">SDO SAGAY <span className="text-sky-700">DTS</span></span>
              <span className="hidden text-[11px] font-medium tracking-wide text-slate-500 sm:block">Document Tracking System</span>
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={linkClass}>
              <LayoutDashboard size={16} /> Dashboard
            </NavLink>
            <NavLink to="/reports" className={linkClass}>
              <BarChart3 size={16} /> Summary
            </NavLink>
            {(user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || user?.officeCode === 'AOV') && (
              <NavLink to="/admin" className={linkClass}>
                <Settings size={16} /> Admin
              </NavLink>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-3 text-sm">
            <div className="relative" ref={panelRef}>
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                  open
                    ? 'border-sky-200 bg-sky-50 text-sky-700'
                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
                aria-label="Open notifications"
                aria-expanded={open}
              >
                <Bell size={20} />
                {overdueCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 py-0.5 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                    {overdueCount > 99 ? '99+' : overdueCount}
                  </span>
                )}
              </button>

              {open && (
                <div className="absolute right-0 top-full z-30 mt-2 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-300/40">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Notifications</h2>
                      <p className="text-xs text-slate-500">Overdue & unreceived documents</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {overdueCount > 0 && (
                        <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                          {overdueCount}
                        </span>
                      )}
                      {overdueCount > 0 && (
                        <button
                          type="button"
                          onClick={dismissAll}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                          title="Clear all alerts"
                        >
                          <CheckCheck size={14} /> Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-[420px] overflow-y-auto">
                    {items.length === 0 ? (
                      <div className="px-4 py-10 text-center">
                        <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                          <Bell size={22} />
                        </div>
                        <p className="text-sm font-medium text-slate-800">You're all caught up</p>
                        <p className="mt-1 text-xs text-slate-500">No overdue or unreceived documents.</p>
                      </div>
                    ) : (
                      items.slice(0, 8).map((doc) => {
                        const isOverdue = doc.level === 'overdue'
                        const label = doc.pendingReceipt
                          ? (isOverdue ? 'Not received 72h+' : 'Not received 24h+')
                          : (isOverdue ? 'Overdue 72h+' : '24h+ in office')
                        const key = alertKey(doc)
                        return (
                          <div key={key} className="flex items-start gap-2 px-4 py-3 transition-colors hover:bg-slate-50">
                            <button
                              type="button"
                              onClick={() => { setOpen(false); navigate(`/documents/${doc.id}`) }}
                              className="flex min-w-0 flex-1 items-start gap-3 text-left"
                            >
                              <div className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                                isOverdue ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-700'
                              }`}>
                                {isOverdue ? <AlertTriangle size={18} /> : <Clock size={18} />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm text-slate-800">
                                  <span className="font-semibold">{doc.trackingNo}</span>
                                  <span className="text-slate-600"> - {label}</span>
                                </p>
                                <p className="mt-0.5 truncate text-sm text-slate-600">{doc.subject}</p>
                                <p className="mt-1 text-xs font-medium text-sky-700">
                                  {doc.currentOffice?.code ?? 'Office'} ? {ageLabel(doc.hoursAtOffice)} ? {fmtDateTime(doc.arrivedAt)}
                                </p>
                              </div>
                              <span className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${isOverdue ? 'bg-red-500' : 'bg-amber-500'}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => dismissOne(key)}
                              className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Clear this alert"
                              aria-label="Clear this alert"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        )
                      })
                    )}
                  </div>

                  <div className="border-t border-slate-100 bg-slate-50 p-2">
                    <Link
                      to="/notifications"
                      onClick={() => setOpen(false)}
                      className="block rounded-lg px-3 py-2 text-center text-sm font-semibold text-sky-700 hover:bg-sky-50"
                    >
                      See all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <span className="hidden text-slate-500 sm:inline">{user?.fullName}</span>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
            >
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
