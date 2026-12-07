import { useState } from 'react'
import { Link } from 'react-router-dom'
import ServiceStatus from '../../components/ServiceStatus.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import GuestProfile from './GuestProfile.jsx'
import GuestSearch from './GuestSearch.jsx'
import HostProfile from './HostProfile.jsx'

function AdminHostLookup() {
  const [input, setInput] = useState('')
  const [hostId, setHostId] = useState(null)
  return (
    <div className="stack">
      <form className="search" onSubmit={(e) => { e.preventDefault(); setHostId(Number(input) || null) }}>
        <input placeholder="Host ID, e.g. 501" aria-label="Host ID" inputMode="numeric" value={input}
          onChange={(e) => setInput(e.target.value)} />
        <button className="btn btn-primary">Open host</button>
      </form>
      {hostId && <HostProfile key={hostId} hostId={hostId} asAdmin />}
    </div>
  )
}

export default function UsersPage() {
  const { user, loading } = useAuth()

  if (loading) return <p className="muted">Loading…</p>

  if (!user) {
    return (
      <section className="card sj-journey-panel">
        <h1>Your account</h1>
        <ServiceStatus serviceKey="users" />
        <p>Sign in to see your profile, or create a guest or host account.</p>
        <div className="actions">
          <Link className="btn btn-primary" to="/login">Sign in</Link>
          <Link className="btn" to="/signup">Create an account</Link>
        </div>
      </section>
    )
  }

  return (
    <section className="stack sj-journey-workspace">
      <header className="stay-profile-heading">
        <h1>{user.role === 'admin' ? 'Admin' : 'Your profile'}</h1>
        {user.role === 'guest' && <div className="actions"><Link className="btn" to="/bookings?view=trips">My trips</Link>
          <Link className="btn" to="/properties/saved">Wishlist</Link></div>}
        {user.role === 'host' && <div className="actions"><Link className="btn" to="/properties/host">My listings</Link>
          <Link className="btn" to="/bookings?view=host">Reservations</Link></div>}
        {user.role === 'admin' && <p className="muted">Signed in as {user.email}.</p>}
      </header>
      {user.role === 'guest' && <GuestProfile guestId={user.id} />}
      {user.role === 'host' && <HostProfile hostId={user.id} />}
      {(user.role === 'host' || user.role === 'admin') && (
        <div className="card">
          <h2>Find guests</h2>
          <GuestSearch />
        </div>
      )}
      {user.role === 'admin' && (
        <div className="card">
          <h2>Manage a host</h2>
          <AdminHostLookup />
        </div>
      )}
    </section>
  )
}
