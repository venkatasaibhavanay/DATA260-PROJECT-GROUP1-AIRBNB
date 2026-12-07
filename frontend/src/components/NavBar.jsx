import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export default function NavBar() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const items = user?.role === 'host'
    ? [['/properties/host','My listings'],['/bookings?view=host','Reservations'],['/messaging-reviews','Messages'],['/analytics','Analytics']]
    : [['/properties','Explore'],...(user ? [...(user.role === 'guest' ? [['/properties/saved','Wishlist'],['/bookings?view=trips','My trips']] : [['/bookings','Bookings']]),['/messaging-reviews','Messages'],['/ai','AI concierge'],['/analytics','Analytics']] : [['/bookings','Bookings']])]
  const close = () => setOpen(false)
  return (
    <header className="navbar sj-navbar">
      <Link to="/" className="brand sj-brand" onClick={close}><span className="sj-brand-mark">⌂</span>Stay<span>Nest</span></Link>
      <button className="sj-mobile-toggle" type="button" aria-expanded={open} aria-label="Toggle navigation" onClick={()=>setOpen(v=>!v)}>{open ? '✕' : '☰'}</button>
      <nav className={`sj-navigation ${open ? 'sj-open' : ''}`} aria-label="Main navigation">
        {items.map(([path,label])=><NavLink key={path} to={path} onClick={close} className={({isActive})=>isActive && path.indexOf('?')===-1 ? 'active' : ''}>{label}</NavLink>)}
      </nav>
      <div className={`nav-user sj-account ${open ? 'sj-open' : ''}`}>
        {user ? <><Link to="/users" className="sj-profile" onClick={close}><span className="sj-avatar">{String(user.name||user.email||'U').charAt(0).toUpperCase()}</span><span>{user.name||'My account'}</span></Link><button type="button" className="btn btn-small" onClick={async()=>{await signOut();close();navigate('/')}}>Sign out</button></>
          : <><Link to="/login" className="sj-login" onClick={close}>Log in</Link><Link to="/signup" className="sj-signup" onClick={close}>Sign up <span>↗</span></Link></>}
      </div>
    </header>
  )
}
