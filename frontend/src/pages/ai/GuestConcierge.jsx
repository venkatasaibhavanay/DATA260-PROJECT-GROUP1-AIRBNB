import { listingTitle } from '../../services/listingTitle.js'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import FormField, { ErrorBanner } from '../../components/FormField.jsx'
import { api, getErrorInfo } from '../../services/api.js'
import { mediaUrl, propertyApi } from '../../services/properties.js'
import { addDays, displayMoney, todayKey } from '../bookings/bookingDomain.js'

const PATH = '/api/v1/ai/requests'
const stopped = new Set(['failed', 'timed_out', 'needs_clarification', 'no_match', 'approved', 'rejected'])
const labels = {
  queued: 'Looking for stays that fit your preferences…',
  pending_review: 'This earlier request is awaiting review. Start a new search for an automatic result.',
  approved: 'Your recommendation is ready.',
  rejected: 'The suggested stay was not approved.',
  no_match: 'No stays matched this search. Try a different budget or location.',
  needs_clarification: 'Please add a city, guest count, and nightly budget to your request.',
  timed_out: 'This search took too long. Try again.',
  failed: 'We couldn’t finish this search. Try again or explore stays directly.',
}

function ResultCard({ id, preview }) {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    let active = true
    propertyApi.get(Number(id))
      .then(({ data }) => { if (active) setState({ data }) })
      .catch(() => { if (active) setState({ error: true }) })
    return () => { active = false }
  }, [id])
  if (state.loading) return <p role="status">Loading listing…</p>
  if (state.error) return <p className="muted">The suggested listing is currently unavailable.</p>
  const property = state.data
  const content = <>
    {property.photos?.[0] && <img src={mediaUrl(property.photos[0].url)} alt="" />}
    <div>
      {preview && <p className="muted">Proposed listing · Awaiting approval</p>}
      <strong>{listingTitle(property.title)}</strong>
      <p>{property.address.city}, {property.address.state}</p>
      <p>{displayMoney(property.nightly_price)} per night</p>
    </div>
  </>
  if (preview) return <div className="card tile stay-ai-result">{content}</div>
  return <Link className="card tile stay-ai-result" to={'/properties/' + property.property_id}>
    {content}
  </Link>
}

export default function GuestConcierge() {
  const [params, setParams] = useSearchParams()
  const taskId = params.get('request') || ''
  const [task, setTask] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [windowUsed, setWindowUsed] = useState(null)
  const [pollFailed, setPollFailed] = useState(false)
  const [approving, setApproving] = useState(false)
  const [submittedApprovalFor, setSubmittedApprovalFor] = useState(null)

  useEffect(() => {
    if (!taskId) return
    const controller = new AbortController()
    setPollFailed(false)
    let timer
    async function update() {
      try {
        const { data } = await api.ai.get(PATH + '/' + encodeURIComponent(taskId), { signal: controller.signal })
        if (controller.signal.aborted) return
        setTask(data)
        setError(null)
        if (!stopped.has(data.status)) timer = window.setTimeout(update, 2200)
      } catch (failure) {
        if (controller.signal.aborted) return
        setError(getErrorInfo(failure))
        if (!failure.response || failure.response.status >= 500) timer = window.setTimeout(update, 6500)
        else setPollFailed(true)
      }
    }
    update()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [taskId])

  async function search(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const text = fields.get('text').trim()
    const start = fields.get('check_in')
    const end = fields.get('check_out')
    setError(null)
    if (!text || Boolean(start) !== Boolean(end)) {
      setError({ message: 'Describe your stay and enter both dates in order, or leave both dates blank.' })
      return
    }
    if (start && (start < todayKey() || end <= start)) {
      setError({ message: 'Choose a check-in date today or later and a check-out date after check-in.' })
      return
    }
    const dates = { check_in: start || addDays(todayKey(), 7), check_out: end || addDays(todayKey(), 9) }
    setParams({}, { replace: true })
    setTask(null)
    setPollFailed(false)
    setWindowUsed(null)
    setBusy(true)
    try {
      const { data } = await api.ai.post(PATH, { text, ...dates })
      setWindowUsed(dates)
      setParams({ request: data.task_id }, { replace: true })
      setTask(data)
    } catch (failure) {
      setError(getErrorInfo(failure))
    } finally {
      setBusy(false)
    }
  }

  const searching = busy || (task?.status === 'queued' && !pollFailed)
  const unauthorizedResult = task?.status === 'approved' && task.authorized !== true
  const retry = pollFailed || unauthorizedResult || ['failed', 'timed_out', 'rejected'].includes(task?.status)
  const proposal = task?.proposal?.payload
  const preview = task?.task_id === taskId && task.status === 'pending_review' && task.can_self_approve === true
  const approved = task?.task_id === taskId && task.status === 'approved' && task.authorized === true
  const suggestedId = approved
    ? task.decision?.edited_property_id || proposal?.recommended_property
    : preview ? proposal?.recommended_property : null
  const listing = /^[1-9]\d*$/.test(String(suggestedId)) ? suggestedId : null
  const approvalSubmitted = submittedApprovalFor === taskId || Boolean(task?.decision)
  const canApprove = preview && listing && task.proposal?.event_id && !approvalSubmitted

  async function approveRecommendation() {
    if (!canApprove || approving) return
    setApproving(true)
    setError(null)
    try {
      await api.ai.post(PATH + '/' + encodeURIComponent(taskId) + '/decision', {
        proposal_event_id: task.proposal.event_id,
        decision: 'approved',
        reason: 'Guest accepted the proposed listing.',
      })
      setSubmittedApprovalFor(taskId)
    } catch (failure) {
      setError(getErrorInfo(failure))
    } finally {
      setApproving(false)
    }
  }

  const statusMessage = pollFailed || unauthorizedResult
    ? 'This search could not be retrieved.'
    : preview ? 'Review your proposed stay.'
      : labels[task?.status] || 'Checking your search…'

  return <section className="card sj-journey-panel">
    <h1>Find your perfect stay</h1>
    <p className="muted">Tell us where you’re going, who’s coming, and what matters most.</p>
    <form className="form" noValidate onSubmit={search}>
      <FormField label="Describe your ideal stay" hint="Include a city, number of guests, a nightly budget, and any must-have amenities.">
        <textarea name="text" rows={4} placeholder="A stay in San Jose for two people, under $250 per night, with parking."
          required maxLength={2000} />
      </FormField>
      <div className="row">
        <FormField label="Check-in (optional)" name="check_in" type="date" min={todayKey()} />
        <FormField label="Check-out (optional)" name="check_out" type="date" min={todayKey()} />
      </div>
      <p className="field-hint">Leave both dates blank to search for a two-night stay starting one week from today.</p>
      <div className="actions"><button className="btn btn-primary" disabled={searching || approving}>
        {searching ? 'Finding stays…' : retry ? 'Try again' : 'Find my stay'}
      </button></div>
    </form>
    <ErrorBanner info={error && { message: error.message }} />
    {taskId && <section className="stack stay-ai-results">
      <h2>Recommendations</h2>
      <p role="status">{statusMessage}</p>
      {windowUsed && <p className="muted">Search dates: {windowUsed.check_in} to {windowUsed.check_out}</p>}
      {listing && <ResultCard key={listing} id={listing} preview={preview} />}
      {canApprove && (
        <button type="button" className="btn btn-primary"
          disabled={approving} onClick={approveRecommendation}>
          {approving ? 'Submitting approval…' : 'Approve this recommendation'}
        </button>
      )}
      {preview && approvalSubmitted && (
        <p role="status">Approval submitted. Waiting for confirmation…</p>
      )}
      {proposal?.explanation && (listing || ['no_match', 'needs_clarification'].includes(task.status)) && <p>{proposal.explanation}</p>}
      {suggestedId && !listing && <p className="muted">The result couldn’t be linked to a live listing.</p>}
      {!listing && stopped.has(task?.status) && <Link to="/properties">Explore stays</Link>}
      <details><summary>Technical details</summary><p>Request ID: <code>{taskId}</code></p>
        {task?.trace_id && <p>Trace: <code>{task.trace_id}</code></p>}</details>
    </section>}
  </section>
}
