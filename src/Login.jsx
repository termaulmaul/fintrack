import { useState } from 'react'

const ADMIN_USER = 'admin'
const ADMIN_PASS = 'admin'

export default function Login({ onSuccess }) {
  const isMobile = typeof window !== 'undefined' ? window.innerWidth < 480 : false
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = (e) => {
    e.preventDefault()
    setErr('')
    setLoading(true)
    setTimeout(() => {
      if (user.trim() === ADMIN_USER && pass === ADMIN_PASS) {
        try { localStorage.setItem('fintrack_admin_auth', '1') } catch { /* ignore storage errors */ }
        onSuccess()
      } else {
        setErr('Kredensial salah. Gunakan admin / admin.')
        setLoading(false)
      }
    }, 180)
  }

  return (
    <div style={wrap}>
      <div style={orbA} />
      <div style={orbB} />
      <div style={orbC} />

      <div style={{ ...shell, width: isMobile ? '100%' : shell.width }} className="glass glow-ring">
        <div style={{ ...hdr, flexWrap: isMobile ? 'wrap' : 'nowrap', gap: isMobile ? 8 : 0 }}>
          <div style={brand}>
            <span style={diamond}>◈</span>
            <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>
              FinTrack
            </span>
            <span className="neon-text" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.14em' }}>
              /ID
            </span>
          </div>
          <div style={badge}>v2026 · Secure</div>
        </div>

        <div style={{ padding: isMobile ? '20px 16px 16px' : '26px 28px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <h1 style={{ fontSize: isMobile ? 22 : 26, margin: 0, lineHeight: 1.2 }}>
              Welcome back, <span className="neon-text">Commander</span>
            </h1>
            <p style={{ marginTop: 6, color: 'var(--text-dim)', fontSize: 13.5 }}>
              Masuk untuk akses dashboard keuangan, import PDF, dan analitik Supabase.
            </p>
          </div>

          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Field
              label="Username"
              type="text"
              autoComplete="username"
              value={user}
              onChange={setUser}
              placeholder="admin"
            />
            <Field
              label="Password"
              type="password"
              autoComplete="current-password"
              value={pass}
              onChange={setPass}
              placeholder="••••••••"
            />

            {err && (
              <div style={errBox}>{err}</div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{ ...btn, opacity: loading ? 0.75 : 1, cursor: loading ? 'wait' : 'pointer' }}
              onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-1px)')}
              onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}
            >
              {loading ? 'Authenticating…' : 'Launch Dashboard →'}
            </button>

            <div style={foot}>
              <span style={{ color: 'var(--text-mute)' }}>Dev hint:</span>{' '}
              <code style={code}>admin</code>
              <span style={{ color: 'var(--text-mute)' }}> / </span>
              <code style={code}>admin</code>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

function Field({ label, type, value, onChange, placeholder, autoComplete }) {
  const [focus, setFocus] = useState(false)
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 11.5, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-mute)' }}>
        {label}
      </span>
      <input
        type={type}
        value={value}
        autoComplete={autoComplete}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{
          width: '100%',
          padding: '12px 14px',
          borderRadius: 10,
          border: `1px solid ${focus ? 'rgba(124,156,255,0.55)' : 'var(--border)'}`,
          background: focus ? 'rgba(124,156,255,0.06)' : 'rgba(255,255,255,0.03)',
          color: 'var(--text)',
          fontSize: 14,
          outline: 'none',
          transition: 'border-color .15s ease, background .15s ease, box-shadow .15s ease',
          boxShadow: focus ? '0 0 0 3px rgba(124,156,255,0.15)' : 'none',
        }}
      />
    </label>
  )
}

const wrap = {
  minHeight: '100vh',
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 48px)',
  position: 'relative',
  overflow: 'hidden',
}

const orbA = {
  position: 'absolute', top: '-20%', left: '-10%',
  width: 520, height: 520, borderRadius: '50%',
  background: 'radial-gradient(circle, rgba(124,156,255,0.28), transparent 60%)',
  filter: 'blur(40px)', pointerEvents: 'none',
}
const orbB = {
  position: 'absolute', bottom: '-25%', right: '-15%',
  width: 600, height: 600, borderRadius: '50%',
  background: 'radial-gradient(circle, rgba(168,85,247,0.22), transparent 60%)',
  filter: 'blur(50px)', pointerEvents: 'none',
}
const orbC = {
  position: 'absolute', top: '40%', right: '20%',
  width: 300, height: 300, borderRadius: '50%',
  background: 'radial-gradient(circle, rgba(34,211,238,0.18), transparent 60%)',
  filter: 'blur(40px)', pointerEvents: 'none',
}

const shell = {
  width: 'min(440px, 100%)',
  position: 'relative',
  overflow: 'hidden',
  animation: 'fadeUp .35s ease',
}

const hdr = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  padding: '14px 20px',
  borderBottom: '1px solid var(--border)',
  background: 'linear-gradient(180deg, rgba(124,156,255,0.06) 0%, transparent 100%)',
}

const brand = { display: 'flex', alignItems: 'center', gap: 8 }
const diamond = {
  fontSize: 18, color: '#7c9cff',
  textShadow: '0 0 12px rgba(124,156,255,0.65)',
}
const badge = {
  fontSize: 11, padding: '4px 10px', borderRadius: 99,
  border: '1px solid var(--border-strong)',
  background: 'rgba(148,163,184,0.08)', color: 'var(--text-dim)',
  letterSpacing: '0.08em',
}

const btn = {
  marginTop: 4,
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid rgba(124,156,255,0.45)',
  background: 'linear-gradient(135deg, rgba(124,156,255,0.18), rgba(168,85,247,0.18))',
  color: '#eef2ff',
  fontSize: 14,
  fontWeight: 600,
  letterSpacing: '0.02em',
  cursor: 'pointer',
  transition: 'transform .15s ease, box-shadow .15s ease, background .15s ease',
  boxShadow: '0 10px 30px -12px rgba(124,156,255,0.55)',
}

const foot = {
  marginTop: 6,
  fontSize: 12,
  color: 'var(--text-dim)',
  textAlign: 'center',
}

const code = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  background: 'rgba(148,163,184,0.12)',
  padding: '2px 6px',
  borderRadius: 6,
  color: 'var(--text)',
  fontSize: 11.5,
}

const errBox = {
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid rgba(239,68,68,0.35)',
  background: 'rgba(239,68,68,0.08)',
  color: '#fecaca',
  fontSize: 13,
}
