import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

export default function ProtectedRoute() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading...</div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  return <Outlet />
}

export function PasswordGate() {
  const { user } = useAuth()
  const location = useLocation()
  if (user?.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }
  if (!user?.mustChangePassword && location.pathname === '/change-password') {
    return <Navigate to="/" replace />
  }
  return <Outlet />
}
