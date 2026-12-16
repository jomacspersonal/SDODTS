import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

export default function ProtectedRoute() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading…</div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  return <Outlet />
}
