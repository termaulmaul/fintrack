import { useState } from 'react'
import { supabase } from './lib/supabaseClient'

export default function Login({ onSuccess }) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [remember, setRemember] = useState(true)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!user.trim() || !pass) {
      setErr('Username dan password wajib diisi.')
      return
    }
    setErr('')
    setLoading(true)
    const { data: username, error } = await supabase.rpc('app_login', {
      p_username: user.trim(),
      p_password: pass,
    })
    if (username) {
      try {
        localStorage.setItem('fintrack_admin_auth', '1')
        localStorage.setItem('fintrack_user', username)
      } catch { /* ignore storage errors */ }
      onSuccess()
      return
    }
    setErr(error ? 'Tidak bisa terhubung ke server. Coba lagi.' : 'Kredensial salah. Coba lagi.')
    setLoading(false)
  }

  const highlights = [
    { glyph: '↥', label: 'E-statement diproses', value: 'Mandiri · BCA · GoPay' },
    { glyph: '◈', label: 'Merchant QRIS dikenali', value: 'Auto-Enrichment' },
    { glyph: '⏱', label: 'Proyeksi FIRE aktif', value: '4% SWR + Yield' }
  ]

  return (
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr)',
      placeItems: 'center',
      padding: 'clamp(16px, 4vw, 48px)',
      position: 'relative',
      overflow: 'hidden',
      background: '#05070d',
      fontFamily: "'Inter', system-ui, sans-serif"
    }}>
      {/* Ambient background glows */}
      <div aria-hidden="true" style={{
        position: 'absolute', top: '-22%', left: '-12%', width: 560, height: 560, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(99,102,241,.26), transparent 62%)',
        filter: 'blur(50px)', pointerEvents: 'none', animation: 'dcDrift 18s ease-in-out infinite'
      }} />
      <div aria-hidden="true" style={{
        position: 'absolute', bottom: '-28%', right: '-16%', width: 620, height: 620, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(168,85,247,.2), transparent 62%)',
        filter: 'blur(60px)', pointerEvents: 'none', animation: 'dcDrift 24s ease-in-out infinite reverse'
      }} />
      <div aria-hidden="true" style={{
        position: 'absolute', top: '42%', right: '18%', width: 300, height: 300, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(56,189,248,.16), transparent 62%)',
        filter: 'blur(46px)', pointerEvents: 'none'
      }} />

      <div style={{
        position: 'relative',
        width: '100%',
        maxWidth: 1000,
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: 'clamp(18px, 3vw, 34px)',
        alignItems: 'center'
      }}>
        {/* Left branding & highlight list */}
        <div style={{ display: 'grid', gap: 22, animation: 'dcFade .4s ease' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 11,
              background: 'linear-gradient(135deg, #6366f1, #a855f7)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 17, fontWeight: 700, boxShadow: '0 0 26px rgba(99,102,241,.6)'
            }}>
              ₣
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: '#f1f5f9' }}>FinTrack</span>
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10.5, fontWeight: 700, color: '#a5b4fc',
                background: 'rgba(99,102,241,.14)', border: '1px solid rgba(99,102,241,.32)',
                borderRadius: 6, padding: '2px 6px'
              }}>/ID</span>
            </div>
          </div>

          <h1 style={{
            margin: 0, fontSize: 'clamp(28px, 4.4vw, 42px)', fontWeight: 700,
            letterSpacing: '-0.035em', lineHeight: 1.15, color: '#f8fafc'
          }}>
            Parser mutasi, budget hidup, dan mesin FIRE dalam satu dasbor.
          </h1>
          <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.7, color: '#94a3b8', maxWidth: 420 }}>
            Impor e-statement Mandiri, BCA, GoPay, dan ShopeePay sekaligus. FinTrack membersihkan header bank, mengenali merchant QRIS, lalu memproyeksikan tanggal kebebasan finansial Anda.
          </p>

          <div style={{ display: 'grid', gap: 9, maxWidth: 420 }}>
            {highlights.map((h, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 11, padding: '11px 13px',
                borderRadius: 12, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)'
              }}>
                <span aria-hidden="true" style={{
                  width: 26, height: 26, borderRadius: 8,
                  background: 'rgba(99,102,241,.14)', border: '1px solid rgba(99,102,241,.26)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#a5b4fc'
                }}>{h.glyph}</span>
                <span style={{ flex: 1, fontSize: 12.5, color: '#cbd5e1' }}>{h.label}</span>
                <span style={{
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5,
                  color: '#86efac', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap'
                }}>{h.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right card form */}
        <div style={{
          position: 'relative', borderRadius: 22, overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(99,102,241,.08), rgba(11,15,25,.94) 40%), #0b0f19',
          border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 40px 100px -40px rgba(99,102,241,.6)',
          backdropFilter: 'blur(20px)', animation: 'dcFade .45s ease'
        }}>
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: 1,
            background: 'linear-gradient(90deg, transparent, #6366f1, transparent)', opacity: 0.7
          }} />

          <div style={{
            padding: '16px 22px', borderBottom: '1px solid rgba(255,255,255,0.07)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap'
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>
              <span style={{
                width: 6, height: 6, borderRadius: '50%', background: '#22c55e',
                boxShadow: '0 0 8px #22c55e', animation: 'dcPulse 2.4s ease-in-out infinite'
              }} />
              Supabase Terhubung
            </span>
            <span style={{
              fontFamily: "'JetBrains Mono', monospace", fontSize: 10.5, letterSpacing: '.1em',
              textTransform: 'uppercase', color: '#94a3b8', background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.09)', borderRadius: 99, padding: '4px 10px'
            }}>v2026 · Secure</span>
          </div>

          <form onSubmit={submit} style={{ padding: 'clamp(20px, 3vw, 28px)', display: 'grid', gap: 17 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 'clamp(20px, 2.6vw, 25px)', fontWeight: 700, letterSpacing: '-0.025em', color: '#f8fafc' }}>
                Masuk ke dasbor Anda
              </h2>
              <p style={{ margin: '7px 0 0', fontSize: 13, color: '#94a3b8', lineHeight: 1.6 }}>
                Akses dashboard keuangan, import PDF, dan analitik FIRE.
              </p>
            </div>

            <div>
              <label htmlFor="loginUser" style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#64748b' }}>
                Username
              </label>
              <input
                id="loginUser"
                type="text"
                autoComplete="username"
                placeholder="nama pengguna"
                value={user}
                onChange={e => { setUser(e.target.value); setErr(''); }}
                style={{
                  marginTop: 8, width: '100%', padding: '13px 14px', borderRadius: 11,
                  border: '1px solid rgba(255,255,255,0.1)', background: '#05070d',
                  color: '#f1f5f9', fontSize: 14, outline: 'none', transition: 'all .18s',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div>
              <label htmlFor="loginPass" style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#64748b' }}>
                Password
              </label>
              <div style={{ marginTop: 8, position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  id="loginPass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={pass}
                  onChange={e => { setPass(e.target.value); setErr(''); }}
                  style={{
                    width: '100%', padding: '13px 76px 13px 14px', borderRadius: 11,
                    border: '1px solid rgba(255,255,255,0.1)', background: '#05070d',
                    color: '#f1f5f9', fontSize: 14, outline: 'none', transition: 'all .18s',
                    boxSizing: 'border-box'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  style={{
                    position: 'absolute', right: 8, padding: '7px 11px', borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.09)', background: 'rgba(255,255,255,0.04)',
                    color: '#94a3b8', fontSize: 11, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap'
                  }}
                >
                  {showPass ? 'Sembunyi' : 'Lihat'}
                </button>
              </div>
            </div>

            {err && (
              <div role="alert" style={{
                padding: '11px 13px', borderRadius: 11, border: '1px solid rgba(244,63,94,.35)',
                background: 'rgba(244,63,94,.09)', color: '#fda4af', fontSize: 12.5, animation: 'dcFade .18s ease'
              }}>
                {err}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#94a3b8', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={e => setRemember(e.target.checked)}
                  style={{ width: 15, height: 15, accentColor: '#6366f1', cursor: 'pointer' }}
                />
                <span>Ingat perangkat ini</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 2, padding: '14px 18px', borderRadius: 12,
                border: '1px solid rgba(99,102,241,.5)',
                background: 'linear-gradient(135deg, #6366f1, #7c3aed)',
                color: '#fff', fontSize: 14, fontWeight: 600, letterSpacing: '.01em',
                cursor: loading ? 'wait' : 'pointer', minHeight: 48, transition: 'all .18s',
                boxShadow: '0 14px 34px -14px rgba(99,102,241,.95)', opacity: loading ? 0.8 : 1
              }}
            >
              {loading ? 'Memverifikasi…' : 'Launch Dashboard →'}
            </button>

            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: '#475569', lineHeight: 1.6, textAlign: 'center' }}>
              Sesi dilindungi RLS Supabase per pengguna. Data mutasi tidak pernah keluar dari akun Anda.
            </p>
          </form>
        </div>
      </div>
    </div>
  )
}
