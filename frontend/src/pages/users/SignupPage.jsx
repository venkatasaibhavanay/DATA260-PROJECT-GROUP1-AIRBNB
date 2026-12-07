import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import FormField, { ErrorBanner } from '../../components/FormField.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { getSignupError, guestApi, hostApi } from '../../services/users.js'
import PreferencesFields, { emptyPrefs, prefsToApi } from './PreferencesFields.jsx'

const blank = { first_name: '', last_name: '', name: '', email: '', phone: '', location: '', bio: ''}

export default function SignupPage() {
  const { user, setSession } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const demoSetup = import.meta.env.DEV && params.get('setup') === 'local-demo' &&
    ['127.0.0.1', 'localhost'].includes(window.location.hostname)
  const nextHostPage = '/properties/host/new?local-demo=1'
  const [role, setRole] = useState(demoSetup ? 'host' : 'guest')
  const [form, setForm] = useState(blank)
  const [prefs, setPrefs] = useState(emptyPrefs)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={demoSetup && user.role === 'host' ? nextHostPage : '/users'} replace />

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  const fe = (k) => error?.fields?.[k]

  async function submit(e) {
    e.preventDefault()
    const passwordInput = e.currentTarget.elements.namedItem('password')
    const password = passwordInput.value
    passwordInput.value = ''
    setBusy(true)
    setError(null)
    const phone = form.phone.trim() || undefined
    try {
      if (role === 'guest') {
        const preferences = prefsToApi(prefs)
        const res = await guestApi.create({
          first_name: form.first_name, last_name: form.last_name, email: form.email, password,
          phone, location: form.location, bio: form.bio, ...(Object.keys(preferences).length ? { preferences } : {}),
        })
        const g = res.data.guest
        setSession(res.data.access_token, { id: g.guest_id, role: 'guest', name: `${g.first_name} ${g.last_name}`, email: g.email })
      } else {
        const res = await hostApi.create({ name: form.name, email: form.email, password, phone })
        const h = res.data.host
        setSession(res.data.access_token, { id: h.host_id, role: 'host', name: h.name, email: form.email.trim().toLowerCase() })
      }
      navigate(demoSetup && role === 'host' ? nextHostPage : '/users', { replace: true })
    } catch (err) {
      setError(await getSignupError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card narrow sj-auth-panel">
      <h1>Create an account</h1>
      <form onSubmit={submit} className="form" noValidate>
        <div className="segmented" role="radiogroup" aria-label="Account type">
          {[['guest', 'I want to travel'], ['host', 'I want to host']].map(([r, text]) => (
            <button type="button" key={r} role="radio" aria-checked={role === r}
              className={role === r ? 'on' : ''} onClick={() => { setRole(r); setError(null) }}>{text}</button>
          ))}
        </div>

        {role === 'guest' ? (
          <div className="row">
            <FormField label="First name" name="first_name" maxLength={60} required autoComplete="given-name"
              value={form.first_name} onChange={set} error={fe('first_name')} />
            <FormField label="Last name" name="last_name" maxLength={60} required autoComplete="family-name"
              value={form.last_name} onChange={set} error={fe('last_name')} />
          </div>
        ) : (
          <FormField label="Name" name="name" maxLength={120} required autoComplete="name"
            value={form.name} onChange={set} error={fe('name')} />
        )}
        <FormField label="Email" name="email" type="email" required autoComplete="email"
          value={form.email} onChange={set} error={fe('email')} />
        <FormField label="Password" name="password" type="password" required autoComplete="new-password"
          hint="At least 8 characters with a letter and a digit" error={fe('password')} />
        <FormField label="Phone (optional)" name="phone" type="tel" placeholder="+14085550101" autoComplete="tel"
          hint="International format, starting with +" value={form.phone} onChange={set} error={fe('phone')} />
        {role === 'guest' && (
          <>
            <FormField label="Location" name="location" required placeholder="San Jose, CA" maxLength={120}
              value={form.location} onChange={set} error={fe('location')} />
            <FormField label="Bio (optional)" error={fe('bio')}>
              <textarea name="bio" rows={3} maxLength={500} value={form.bio} onChange={set} />
            </FormField>
            <PreferencesFields value={prefs} onChange={setPrefs} errors={error?.fields || {}} />
          </>
        )}
        <ErrorBanner info={error} />
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="muted">Already have an account? <Link to="/login">Sign in</Link></p>
    </section>
  )
}
