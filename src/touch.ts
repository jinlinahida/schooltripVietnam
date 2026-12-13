// The origin stays fixed for the lifetime of a contact. Movement is diagnostic only.
export type Zone = 'answer' | 'outside' | 'ready'
export interface Contact {
  id: number
  kind: string
  zone: Zone
  playerId: number
  optionId: string
  questionId: string
  x: number
  y: number
}
export function contact(event: PointerEvent): Contact {
  const el = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-zone]') : null
  return {
    id: event.pointerId,
    kind: event.pointerType,
    zone: (el?.dataset.zone as Zone) ?? 'outside',
    playerId: Number(el?.dataset.playerId ?? -1),
    optionId: el?.dataset.optionId ?? '',
    questionId: el?.dataset.questionId ?? '',
    x: Math.round(event.clientX),
    y: Math.round(event.clientY),
  }
}
export class TouchGate {
  readonly active = new Map<number, Contact>()
  held(playerId: number, optionId?: string) {
    return Array.from(this.active.values()).some(
      (p) =>
        p.zone !== 'outside' &&
        p.playerId === playerId &&
        (optionId === undefined || p.optionId === optionId),
    )
  }
  // Keep even early or rejected contacts until their own up/cancel. Other consoles stay independent.
  begin(p: Contact) {
    if (this.active.has(p.id)) return false
    const eligible = p.zone !== 'outside' && !this.held(p.playerId)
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
