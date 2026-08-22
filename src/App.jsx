import { lazy, Suspense, useState } from 'react'
import Login from './Login.jsx'

const FinanceDashboard = lazy(() => import('../finance-dashboard.jsx'))

export default function App() {
  const [auth, setAuth] = useState(() => {
    try { return localStorage.getItem('fintrack_admin_auth') === '1' } catch { return false }
  })

  const logout = () => {
    try {
      localStorage.removeItem('fintrack_admin_auth')
      localStorage.removeItem('fintrack_user')
    } catch { /* ignore storage errors */ }
    setAuth(false)
  }

  if (!auth) return <Login onSuccess={() => setAuth(true)} />

  return (
    <Suspense fallback={<BootScreen />}>
      <FinanceDashboard onLogout={logout} />
    </Suspense>
  )
}

function BootScreen() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      color: 'var(--text-dim)',
      fontSize: 13,
      letterSpacing: '0.14em',
      textTransform: 'uppercase',
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
        <div style={{
          width: 28, height: 28, borderRadius: '50%',
          border: '2px solid rgba(124,156,255,0.3)',
          borderTopColor: '#7c9cff',
          animation: 'spin .8s linear infinite',
        }} />
        <div>Booting dashboard…</div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
