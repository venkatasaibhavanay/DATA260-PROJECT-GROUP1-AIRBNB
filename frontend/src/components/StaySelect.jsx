import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

export default function StaySelect({ children, value, onChange, name, disabled, required, 'aria-label': label }) {
  const id = useId()
  const trigger = useRef(null)
  const popup = useRef(null)
  const search = useRef({ text: '', time: 0 })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [invalid, setInvalid] = useState(false)
  const options = Children.toArray(children).filter(isValidElement).map(({ props }) => ({
    label: props.children,
    value: String(props.value ?? props.children),
    disabled: props.disabled,
  }))
  const selected = options.findIndex(option => option.value === String(value))
  const enabled = options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0)

  useLayoutEffect(() => {
    if (!open) return
    const menu = popup.current
    const button = trigger.current
    function place() {
      const rect = button.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 16)
      const below = window.innerHeight - rect.bottom - 14
      const above = rect.top - 14
      const flip = below < 224 && above > below
      menu.style.width = width + 'px'
      menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px'
      menu.style.maxHeight = Math.max(0, Math.min(280, flip ? above : below)) + 'px'
      menu.style.top = flip ? 'auto' : rect.bottom + 6 + 'px'
      menu.style.bottom = flip ? window.innerHeight - rect.top + 6 + 'px' : 'auto'
    }
    place()
    menu.showPopover()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      menu.hidePopover()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!popup.current.contains(event.target) && !trigger.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const menu = popup.current
    const option = menu.children[active]
    if (!option) return
    const bounds = menu.getBoundingClientRect()
    const item = option.getBoundingClientRect()
    if (item.top < bounds.top) menu.scrollTop -= bounds.top - item.top
    if (item.bottom > bounds.bottom) menu.scrollTop += item.bottom - bounds.bottom
  }, [open, active])

  function choose(index) {
    const option = options[index]
    if (!option || option.disabled) return
    setInvalid(false)
    setOpen(false)
    if (option.value !== String(value)) {
      onChange({ target: { name, value: option.value } })
    }
  }

  function show(index = selected) {
    setActive(enabled.includes(index) ? index : enabled[0] ?? -1)
    setOpen(true)
  }

  function handleKey(event) {
    const { key } = event
    if (key === 'Tab') {
      setOpen(false)
      return
    }
    if (key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault()
      const position = enabled.indexOf(active)
      const step = key === 'ArrowDown' ? 1 : -1
      const next = key === 'Home' ? enabled[0] : key === 'End' ? enabled.at(-1)
        : open ? enabled[Math.max(0, Math.min(enabled.length - 1, position + step))]
          : selected < 0 && step < 0 ? enabled.at(-1) : selected
      show(next)
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (open) choose(active)
      else show()
      return
    }
    if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const now = Date.now()
      const character = key.toLocaleLowerCase()
      const previous = now - search.current.time < 550 ? search.current.text : ''
      const phrase = previous === character ? character : previous + character
      search.current = { time: now, text: phrase }
      const start = phrase.length === 1 ? enabled.indexOf(open ? active : selected) + 1 : 0
      const rotated = [...enabled.slice(start), ...enabled.slice(0, start)]
      const match = rotated.find(index => String(options[index].label).toLocaleLowerCase().startsWith(phrase))
      if (match !== undefined) show(match)
    }
  }

  return (
    <span className="stay-select">
      {required && <select className="stay-select-validation" tabIndex={-1} aria-hidden="true"
        name={name} required disabled={disabled} value={value} onChange={onChange} onInvalid={event => {
          event.preventDefault()
          setInvalid(true)
          trigger.current.focus()
        }}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>}
      {!required && name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      <button ref={trigger} type="button" className="stay-select-trigger" role="combobox"
        disabled={disabled} aria-label={label} aria-expanded={open} aria-controls={id}
        aria-required={required} aria-invalid={invalid || undefined}
        aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
        onClick={() => open ? setOpen(false) : show()} onKeyDown={handleKey} onBlur={() => setOpen(false)}>
        <span>{options[selected]?.label ?? 'Select an option'}</span>
      </button>
      <span ref={popup} id={id} className="stay-select-menu" role="listbox" aria-label={label} popover="manual"
        onPointerDown={event => event.preventDefault()}>
        {open && options.map((option, index) => (
          <span key={option.value} id={id + '-' + index} role="option" aria-selected={index === selected}
            aria-disabled={option.disabled || undefined} data-active={index === active}
            onClick={() => choose(index)}>{option.label}</span>
        ))}
      </span>
    </span>
  )
}
