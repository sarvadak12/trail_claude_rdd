import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/AuthContext'

const Spinner = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" />
  </div>
)

/**
 * Pages behind sign-in. "Signed in" means the backend accepted the session token on /api/auth/me, and the
 * backend only creates a session after the emailed sign-in code is verified — so typing a protected URL
 * cannot skip the code. (The API checks the token on every request as well; this only guards the page.)
 */
export default function ProtectedRoute({ unauthenticatedElement = null }) {
  const { isAuthenticated, isLoadingAuth } = useAuth()
  const location = useLocation()

  if (isLoadingAuth) return <Spinner />
  if (!isAuthenticated) {
    return unauthenticatedElement ?? (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    )
  }

  return <Outlet />
}
