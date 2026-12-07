import { listingTitle } from '../../services/listingTitle.js'
import { hostApi } from '../../services/users.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import FormField, { ErrorBanner } from '../../components/FormField.jsx'
import StaySelect from '../../components/StaySelect.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { api, getErrorInfo, newIdempotencyKey } from '../../services/api.js'
import { propertyApi } from '../../services/properties.js'
import './messaging.css'

const post = async (path, body, options) =>
  (await api.messaging.post('/api/v1/' + path, body, options)).data
const timestamp = value => value ? new Date(value).toLocaleString() : ''

function Conversation({ id, user, onSent }) {
  const [history, setHistory] = useState(null)
  const [older, setOlder] = useState([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState(null)
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const attempt = useRef(null)

  const refresh = useCallback(async signal => {
    try {
      const newest = await post('messages/list', { thread_id: id }, { signal })
      if (!signal?.aborted) setHistory(newest)
    } catch (failure) {
      if (!signal?.aborted) setError(getErrorInfo(failure))
    }
  }, [id])

  useEffect(() => {
    const controller = new AbortController()
    const update = () => { if (!document.hidden) void refresh(controller.signal) }
    update()
    const timer = window.setInterval(update, 5000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [refresh])

  async function loadOlder() {
    setLoadingOlder(true)
    setError(null)
    try {
      const data = await post('messages/list', { thread_id: id, before: (older.at(-1) || history).next_before })
      setOlder(previous => [...previous, data])
    } catch (failure) {
      setError(getErrorInfo(failure))
    } finally {
      setLoadingOlder(false)
    }
  }

  async function send(event) {
    event.preventDefault()
    const message = draft.trim()
    if (!message || sending) return
    if (attempt.current?.message !== message) attempt.current = { message, key: newIdempotencyKey() }
    setSending(true)
    setError(null)
    try {
      await post('messages/send', { thread_id: id, message_text: message }, { idempotencyKey: attempt.current.key })
      attempt.current = null
      setDraft('')
      await refresh()
      onSent()
    } catch (failure) {
      setError(getErrorInfo(failure))
    } finally {
      setSending(false)
    }
  }

  const messages = [...new Map([...(history?.items ?? []), ...older.flatMap(page => page.items)]
    .map(message => [message.message_id, message])).values()].reverse()

  return <>
    <ErrorBanner info={error} />
    {!history && !error && <p role="status">Loading messages…</p>}
    {history && !messages.length && <p className="muted">No messages yet. Say hello when you’re ready.</p>}
    {(older.at(-1) || history)?.has_more && <button type="button" className="btn" disabled={loadingOlder}
      onClick={loadOlder}>{loadingOlder ? 'Loading…' : 'Load earlier messages'}</button>}
    <ol className="stay-message-history" aria-label="Message history">
      {messages.map(message => {
        const own = message.sender_id === `${user.role}:${user.id}`
        return <li key={message.message_id} className={own ? 'own' : ''}>
          <small>{own ? 'You' : user.role === 'guest' ? 'Host' : 'Guest'} · {timestamp(message.timestamp)}</small>
          <p>{message.message_text}</p>
        </li>
      })}
    </ol>
    {history && <form className="form" onSubmit={send}>
      <FormField label="Your message"><textarea value={draft} rows={3} maxLength={2000} disabled={sending}
        onChange={event => setDraft(event.target.value)} required /></FormField>
      <div className="actions"><button className="btn btn-primary" disabled={sending || !draft.trim()}>
        {sending ? 'Sending…' : 'Send message'}
      </button></div>
    </form>}
  </>
}

function Reviews({ user, reservation }) {
  const [lookup, setLookup] = useState('')
  const [rating, setRating] = useState('5')
  const [review, setReview] = useState(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [published, setPublished] = useState(false)
  const [error, setError] = useState(null)
  async function submit(event, create) {
    event.preventDefault()
    const body = new FormData(event.currentTarget)
    setBusy(true)
    setError(null)
    setStatus('')
    setReview(null)
    try {
      const result = await post(create ? 'reviews/create' : 'reviews/get', create ? {
        reservation_id: reservation, rating: Number(rating), review_text: body.get('review').trim(),
      } : { review_id: body.get('review_id').trim() })
      setReview(result)
      if (create) {
        setLookup(result.review_id)
        setPublished(true)
        setStatus('Your review was published.')
      }
    } catch (failure) {
      setError(getErrorInfo(failure))
    } finally {
      setBusy(false)
    }
  }
  return <section className="card stack">
    <h2>Reviews</h2>
    {user.role === 'guest' && reservation && !published && <form className="form" onSubmit={event => submit(event, true)}>
      <FormField label="Rating"><StaySelect aria-label="Rating" value={rating} onChange={event => setRating(event.target.value)}>
        {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} / 5</option>)}
      </StaySelect></FormField>
      <FormField label="Your review"><textarea name="review" required minLength={10} maxLength={2000} rows={3} /></FormField>
      <div className="actions"><button className="btn btn-primary" disabled={busy}>Publish review</button></div>
    </form>}
    {user.role === 'guest' && !reservation && <p className="muted">To review a completed stay, open its reservation in <Link to="/bookings?view=trips">My trips</Link>.</p>}
    <details><summary>Look up an existing review</summary><form className="form" onSubmit={event => submit(event, false)}>
      <FormField label="Find a review by reference" name="review_id" value={lookup}
        pattern="[0-9a-fA-F]{24}" onChange={event => setLookup(event.target.value)} required />
      <div className="actions"><button className="btn" disabled={busy}>Find review</button></div>
    </form></details>
    {status && <p role="status" className="alert alert-ok">{status}</p>}
    <ErrorBanner info={error} />
    {review && <article className="stay-review">
      <strong>{review.rating} / 5 {review.guest_name && '· ' + review.guest_name}</strong>
      <p>{review.review_text}</p>
      {review.response_text && <p><strong>Host response:</strong> {review.response_text}</p>}
      <small className="muted">{timestamp(review.created_datetime)} · Reference {review.review_id}</small>
    </article>}
  </section>
}

function Inbox({ user }) {
  const [params] = useSearchParams()
  const [selected, setSelected] = useState('')
  const [title, setTitle] = useState(null)
  const [threads, setThreads] = useState(null)
  const [number, setNumber] = useState(1)
  const [hostNames, setHostNames] = useState({})
  const requestedHosts = useRef(new Set())
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState(null)
  const property = Number(params.get('property'))
  const reservation = params.get('reservation')
  const guest = Number(params.get('guest'))
  const canOpen = property > 0 && (user.role === 'guest' || (guest > 0 && reservation))
  const refresh = useCallback(async signal => {
    try {
      const result = await post('threads/byUser', { page: number, page_size: 20 }, { signal })
      if (!signal?.aborted) setThreads(result)
    } catch (failure) {
      if (!signal?.aborted) setError(getErrorInfo(failure))
    }
  }, [number])
  useEffect(() => {
    const controller = new AbortController()
    const update = () => { if (!document.hidden) void refresh(controller.signal) }
    update()
    const timer = window.setInterval(update, 5000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [refresh])

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    post('threads/get', { thread_id: selected }, { signal: controller.signal })
      .then(async thread => thread.property.title || (await propertyApi.get(thread.property.property_id)).data.title)
      .then(name => { if (!controller.signal.aborted) setTitle({ id: selected, name }) })
      .catch(() => { /* Thread names are optional. Message history reports its own request errors. */ })
    return () => controller.abort()
  }, [selected])

  useEffect(() => {
    if (user.role !== 'guest') return
    for (const thread of threads?.items || []) {
      const actor = thread.other_party
      const id = Number(actor.actor_id?.split(':')[1])
      if (actor.name || !id || requestedHosts.current.has(id)) continue
      requestedHosts.current.add(id)
      hostApi.get(id).then(({ data }) => {
        if (data.name) setHostNames(previous => ({ ...previous, [actor.actor_id]: data.name }))
      }).catch(() => { requestedHosts.current.delete(id) })
    }
  }, [threads, user.role])

  async function open() {
    setOpening(true)
    setError(null)
    try {
      const result = await post('threads/open', {
        property_id: property, ...(user.role === 'host' && { guest_id: guest, reservation_id: reservation }),
      })
      setSelected(result.thread_id)
      await refresh()
    } catch (failure) {
      setError(getErrorInfo(failure))
    } finally {
      setOpening(false)
    }
  }

  const active = threads?.items.find(thread => thread.thread_id === selected)
  return <div className="stack sj-journey-workspace stay-inbox">
    <header><h1>Messages &amp; reviews</h1><p className="muted">Keep your conversations and stay feedback in one place.</p></header>
    <ErrorBanner info={error} />
    <div className="stay-inbox-grid">
      <section className="card stack">
        <h2>Conversations</h2>
        {canOpen && <button className="btn btn-primary" type="button" disabled={opening} onClick={open}>
          {opening ? 'Opening…' : user.role === 'host' ? 'Open guest conversation' : 'Open host conversation'}
        </button>}
        {!threads && !error && <p role="status">Loading conversations…</p>}
        {threads?.items.length === 0 && <p className="muted">Your inbox is empty. {user.role === 'guest'
          ? <>Open a listing to contact its host, or <Link to="/properties">explore stays</Link>.</>
          : <>Open an eligible reservation from <Link to="/bookings?view=host">Host reservations</Link> to contact a guest.</>}</p>}
        {threads?.items.map(thread => <button type="button" className="btn stay-thread"
          aria-pressed={thread.thread_id === selected} key={thread.thread_id} onClick={() => setSelected(thread.thread_id)}>
          <strong>{thread.other_party.name || hostNames[thread.other_party.actor_id] || (user.role === 'guest' ? 'Host' : 'Guest')}</strong>
          <span>{listingTitle(thread.property_title || (title?.id === thread.thread_id ? title.name : 'Property conversation'))}</span>
          {thread.last_message_preview && <small>{thread.last_message_preview}</small>}
        </button>)}
        {threads?.total_pages > 1 && <div className="actions">
          <button className="btn" type="button" disabled={number <= 1} onClick={() => setNumber(number - 1)}>Previous</button>
          <button className="btn" type="button" disabled={number >= threads.total_pages} onClick={() => setNumber(number + 1)}>Next</button>
        </div>}
      </section>
      <section className="card stack">
        <h2>{listingTitle(active?.property_title || (title?.id === selected ? title.name : 'Message history'))}</h2>
        {selected ? <Conversation key={selected} id={selected} user={user} onSent={refresh} />
          : <p className="muted">Select a conversation to read or reply.</p>}
      </section>
    </div>
    <Reviews key={params.get('review') || ''} user={user} reservation={params.get('review')} />
  </div>
}

export default function MessagingReviewsPage() {
  const { user, loading } = useAuth()
  if (loading) return <p role="status">Checking your session…</p>
  if (!user || !['guest', 'host'].includes(user.role)) return <section className="card sj-journey-panel">
    <h1>Messages &amp; reviews</h1><p>Sign in as a guest or host to view conversations and reviews.</p>
    {!user && <Link className="btn btn-primary" to="/login" state={{ from: '/messaging-reviews' }}>Sign in</Link>}
  </section>
  return <Inbox key={user.role + ':' + user.id} user={user} />
}
