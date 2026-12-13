// The origin stays fixed for the lifetime of a contact. Movement is diagnostic only.
export type Zone = 'pad' | 'option' | 'outside' | 'ready'
export interface Contact {
  id: number
  kind: string
  zone: Zone
  index: number
  x: number
  y: number
}
export function contact(event: PointerEvent): Contact {
  const el = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-zone]') : null
  return {
    id: event.pointerId,
    kind: event.pointerType,
    zone: (el?.dataset.zone as Zone) ?? 'outside',
    index: Number(el?.dataset.slot ?? -1),
    x: Math.round(event.clientX),
    y: Math.round(event.clientY),
  }
}
export class TouchGate {
  readonly active = new Map<number, Contact>()
  held(player: number) {
    return Array.from(this.active.values()).some(
      (p) => (p.zone === 'pad' || p.zone === 'ready') && p.index === player,
    )
  }
  private optionHeld() {
    return Array.from(this.active.values()).some((p) => p.zone === 'option')
  }
  canAnswer(player: number) {
    return !this.held(player) && !this.optionHeld()
  }
  // Called in capture phase, before any React render. Never use isPrimary as a filter.
  begin(p: Contact, player: number | null) {
    if (this.active.has(p.id)) return false
    const eligible =
      p.zone === 'pad'
        ? !this.held(p.index)
        : p.zone === 'option'
          ? player !== null && this.canAnswer(player)
          : p.zone === 'ready'
    this.active.set(p.id, p)
    return eligible
  }
  move(id: number, x: number, y: number) {
    const p = this.active.get(id)
    if (p) {
      p.x = Math.round(x)
      p.y = Math.round(y)
    }
  }
  end(id: number) {
    const p = this.active.get(id)
    this.active.delete(id)
    return p
  }
  clear() {
    this.active.clear()
  }
}
export function capture(event: PointerEvent) {
  const target = event.target
  const el = target instanceof Element ? (target.closest('[data-zone]') ?? target) : null
  if (el?.setPointerCapture) {
    try {
      el.setPointerCapture(event.pointerId)
    } catch {
      /* Synthetic events or an already-cancelled contact. */
    }
  }
  if (event.cancelable) event.preventDefault()
}
