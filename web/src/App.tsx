import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute, { PasswordGate } from './components/ProtectedRoute'
import { ToastProvider } from './components/ToastProvider'
import DashboardPage from './pages/DashboardPage'
import DocumentDetailPage from './pages/DocumentDetailPage'
import DocumentPrintPage from './pages/DocumentPrintPage'
import DocumentsPage from './pages/DocumentsPage'
import LoginPage from './pages/LoginPage'
import MonthlyReportPage from './pages/MonthlyReportPage'
import NewDocumentPage from './pages/NewDocumentPage'
import OfficeReportPage from './pages/OfficeReportPage'
import ReportsPage from './pages/ReportsPage'
import AdminPage from './pages/AdminPage'
import NotificationsPage from './pages/NotificationsPage'
import ChangePasswordPage from './pages/ChangePasswordPage'

export default function App() {
  return (
    <ToastProvider>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<PasswordGate />}>
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route element={<Layout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/reports" element={<MonthlyReportPage />} />
            <Route path="/reports/offices" element={<ReportsPage />} />
            <Route path="/reports/offices/:id" element={<OfficeReportPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/documents/new" element={<NewDocumentPage />} />
            <Route path="/documents/:id" element={<DocumentDetailPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>
          <Route path="/documents/:id/print" element={<DocumentPrintPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ToastProvider>
  )
}
